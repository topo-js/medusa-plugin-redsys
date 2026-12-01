import path from "path";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  createRegionsWorkflow,
} from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { createStoreHeaders } from "../helpers/auth";
import {
  REDSYS_SECRET_KEY,
  signRedsysNotification,
} from "../helpers/redsys";

jest.setTimeout(120 * 1000);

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
  },
});
