import path from "path";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  createRegionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { processRedsysNotificationWorkflow } from "@topo-js/medusa-plugin-redsys/workflows/process-redsys-notification";
import { createAdminHeaders, createStoreHeaders } from "../helpers/auth";
import {
  REDSYS_SECRET_KEY,
  signRedsysNotification,
} from "../helpers/redsys";

jest.setTimeout(120 * 1000);

// What the redsysTransactionRecorded hook received, registered on the build the app loads.
const recordedTransactions: Record<string, unknown>[] = [];

processRedsysNotificationWorkflow.hooks.redsysTransactionRecorded(
  ({ redsys_transaction }) => {
    recordedTransactions.push(redsys_transaction);
  },
);

const RETURN_URL = "http://localhost:8000/api/payment-return?cart_id=";

medusaIntegrationTestRunner({
  cwd: path.join(__dirname, "../app"),
  env: {},
  testSuite: ({ api, getContainer }) => {
    let container: MedusaContainer;
    let storeHeaders: { headers: Record<string, string> };

    // A cart of 12.34 EUR with nothing to ship and a Redsys payment session.
    const createRedsysSession = async () => {
      const {
        result: [region],
      } = await createRegionsWorkflow(container).run({
        input: {
          regions: [
            {
              name: "Spain",
              currency_code: "eur",
              countries: ["es"],
              payment_providers: ["pp_redsys_redsys"],
            },
          ],
        },
      });

      const { result: cart } = await createCartWorkflow(container).run({
        input: {
          region_id: region.id,
          email: "shopper@test.com",
          items: [
            {
              title: "Gift card",
              unit_price: 12.34,
              quantity: 1,
              requires_shipping: false,
            },
          ],
        },
      });

      await createPaymentCollectionForCartWorkflow(container).run({
        input: { cart_id: cart.id },
      });

      const query = container.resolve(ContainerRegistrationKeys.QUERY);
      const {
        data: [{ payment_collection }],
      } = await query.graph({
        entity: "cart",
        fields: ["payment_collection.id"],
        filters: { id: cart.id },
      });

      const response = await api.post(
        `/store/payment-collections/${payment_collection!.id}/payment-sessions`,
        {
          provider_id: "pp_redsys_redsys",
          data: { return_url: `${RETURN_URL}${cart.id}` },
        },
        storeHeaders,
      );

      const session =
        response.data.payment_collection.payment_sessions[0];

      return { cart, session };
    };

    // What Redsys posts back for the session's form.
    const notificationFor = (
      session: { id: string; data: Record<string, any> },
      overrides: Record<string, string> = {},
      secret = REDSYS_SECRET_KEY,
    ) =>
      signRedsysNotification(
        {
          Ds_Date: "01/12/2026",
          Ds_Hour: "10:00",
          Ds_Order: session.data.request.DS_MERCHANT_ORDER,
          Ds_MerchantCode: "999008881",
          Ds_Terminal: "1",
          Ds_TransactionType: "0",
          Ds_Amount: session.data.request.DS_MERCHANT_AMOUNT,
          Ds_Currency: "978",
          Ds_Response: "0000",
          Ds_MerchantData: session.id,
          ...overrides,
        },
        secret,
      );

    // Redsys posts its notification form-urlencoded.
    const notify = (body: Record<string, string>) =>
      api.post("/hooks/redsys", new URLSearchParams(body).toString(), {
        headers: { "content-type": "application/x-www-form-urlencoded" },
        validateStatus: () => true,
      });

    const orderOf = async (cartId: string) => {
      const query = container.resolve(ContainerRegistrationKeys.QUERY);
      const { data } = await query.graph({
        entity: "order_cart",
        fields: ["order_id"],
        filters: { cart_id: cartId },
      });

      return data[0]?.order_id as string | undefined;
    };

    beforeEach(async () => {
      container = getContainer();
      storeHeaders = await createStoreHeaders(container);
    });

    describe("POST /store/payment-collections/:id/payment-sessions", () => {
      it("signs the form the storefront posts to Redsys", async () => {
        const { cart, session } = await createRedsysSession();

        expect(session.data.form.url).toBe(
          "https://sis-t.redsys.es:25443/sis/realizarPago",
        );
        expect(session.data.request).toMatchObject({
          DS_MERCHANT_AMOUNT: "1234",
          DS_MERCHANT_CURRENCY: "978",
          DS_MERCHANT_MERCHANTDATA: session.id,
          DS_MERCHANT_MERCHANTURL: "http://localhost:9000/hooks/redsys",
          DS_MERCHANT_URLOK: `${RETURN_URL}${cart.id}&redsys=ok`,
        });
      });

      it("rejects a return URL outside the storefront", async () => {
        const { session } = await createRedsysSession();
        const response = await api
          .post(
            `/store/payment-collections/${session.payment_collection_id}/payment-sessions`,
            {
              provider_id: "pp_redsys_redsys",
              data: { return_url: "https://evil.test/" },
            },
            storeHeaders,
          )
          .catch((e) => e.response);

        expect(response.status).toBe(400);
      });
    });

    describe("POST /hooks/redsys", () => {
      it("completes the cart when the payment went through", async () => {
        const { cart, session } = await createRedsysSession();

        const response = await notify(notificationFor(session));

        expect(response.status).toBe(200);

        const orderId = await orderOf(cart.id);

        expect(orderId).toBeDefined();

        const payments = await container
          .resolve(Modules.PAYMENT)
          .listPayments(
            { payment_session_id: session.id },
            { relations: ["captures"] },
          );

        expect(payments).toHaveLength(1);
        expect(payments[0].captures).toHaveLength(1);

        // The storefront forwarding the same result afterwards changes nothing.
        expect((await notify(notificationFor(session))).status).toBe(200);
        expect(await orderOf(cart.id)).toBe(orderId);
      });

      it("leaves the cart open when the payment was declined", async () => {
        const { cart, session } = await createRedsysSession();

        const response = await notify(
          notificationFor(session, { Ds_Response: "0190" }),
        );

        expect(response.status).toBe(200);
        expect(await orderOf(cart.id)).toBeUndefined();
      });

      it("leaves the cart open when Redsys was paid another amount", async () => {
        const { cart, session } = await createRedsysSession();

        const response = await notify(
          notificationFor(session, { Ds_Amount: "999" }),
        );

        expect(response.status).toBe(200);
        expect(await orderOf(cart.id)).toBeUndefined();
      });

      it("rejects a notification signed with another key", async () => {
        const { cart, session } = await createRedsysSession();

        const response = await notify(
          notificationFor(session, {}, Buffer.alloc(24, 1).toString("base64")),
        );

        expect(response.status).toBe(400);
        expect(await orderOf(cart.id)).toBeUndefined();
      });

      it("rejects a notification for an unknown session", async () => {
        const response = await notify(
          notificationFor({
            id: "payses_unknown",
            data: {
              request: {
                DS_MERCHANT_ORDER: "123456789012",
                DS_MERCHANT_AMOUNT: "1234",
              },
            },
          }),
        );

        expect(response.status).toBe(404);
      });

      it("rejects a body without the signed fields", async () => {
        const response = await notify({ Ds_Signature: "x" });

        expect(response.status).toBe(400);
      });
    });

    describe("Redsys transactions", () => {
      let adminHeaders: { headers: Record<string, string> };

      beforeEach(async () => {
        adminHeaders = await createAdminHeaders(container);
      });

      const listTransactions = async (query: Record<string, string> = {}) =>
        (
          await api.get(
            `/admin/redsys-transactions?${new URLSearchParams(query).toString()}`,
            adminHeaders,
          )
        ).data;

      it("records a paid attempt with its order", async () => {
        const { cart, session } = await createRedsysSession();

        await notify(notificationFor(session));
        // The storefront forwarding the same result updates the same row.
        await notify(notificationFor(session));

        const orderId = await orderOf(cart.id);
        const { redsys_transactions, count } = await listTransactions({
          cart_id: cart.id,
        });

        expect(count).toBe(1);
        expect(redsys_transactions[0]).toMatchObject({
          order_number: session.data.request.DS_MERCHANT_ORDER,
          payment_session_id: session.id,
          cart_id: cart.id,
          order_id: orderId,
          status: "authorized",
          response_code: "0000",
          amount: 12.34,
          currency_code: "eur",
          error: null,
          cart: { email: "shopper@test.com" },
        });

        const { redsys_transaction } = (
          await api.get(
            `/admin/redsys-transactions/${redsys_transactions[0].id}`,
            adminHeaders,
          )
        ).data;

        expect(redsys_transaction.response.Ds_Response).toBe("0000");
      });

      it("records a cancelled attempt, which an order's page lists", async () => {
        const { cart, session } = await createRedsysSession();

        await notify(notificationFor(session, { Ds_Response: "9915" }));

        const { redsys_transactions } = await listTransactions({
          cart_id: cart.id,
        });

        expect(redsys_transactions).toEqual([
          expect.objectContaining({
            status: "failed",
            response_code: "9915",
            order_id: null,
          }),
        ]);

        // Paying again from the same cart, with a new order number.
        const retry = notificationFor(session, {
          Ds_Order: "999999999999",
        });

        await notify(retry);

        const orderId = await orderOf(cart.id);
        const forOrder = await listTransactions({ order_id: orderId! });

        expect(forOrder.count).toBe(2);
        expect(
          (await listTransactions({ status: "failed", cart_id: cart.id }))
            .count,
        ).toBe(1);
      });

      it("records a paid attempt without order when the amount changed", async () => {
        const { cart, session } = await createRedsysSession();

        await notify(notificationFor(session, { Ds_Amount: "999" }));

        const { redsys_transactions } = await listTransactions({
          cart_id: cart.id,
          has_order: "false",
        });

        expect(redsys_transactions).toEqual([
          expect.objectContaining({
            status: "authorized",
            order_id: null,
            amount: 9.99,
            error: expect.stringContaining("refund it"),
          }),
        ]);
      });

      it("runs the redsysTransactionRecorded hook", async () => {
        const { session } = await createRedsysSession();

        await notify(notificationFor(session, { Ds_Response: "0190" }));

        expect(recordedTransactions).toContainEqual(
          expect.objectContaining({
            order_number: session.data.request.DS_MERCHANT_ORDER,
            status: "failed",
            response_code: "0190",
          }),
        );
      });
    });
  },
});
