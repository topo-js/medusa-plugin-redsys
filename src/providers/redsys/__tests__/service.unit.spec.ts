import crypto from "crypto";
import { PaymentActions } from "@medusajs/framework/utils";
import RedsysProviderService from "../service";
import {
  RedsysBizumProviderService,
  RedsysCardProviderService,
  RedsysXpayProviderService,
} from "../services";
import type { RedsysOptions, RedsysSessionData } from "../types";

// Redsys' public test terminal key.
const SECRET_KEY = "sq7HjrUOBfKmC576ILgskD5srU870gJ7";

const options: RedsysOptions = {
  merchantCode: "999008881",
  terminal: "1",
  secretKey: SECRET_KEY,
  backendUrl: "https://api.shop.test",
  storefrontUrl: "https://shop.test",
};

// Signs a notification the way Redsys does: 3DES the order with the merchant key, then HMAC the params.
const signNotification = (
  params: Record<string, string>,
  secret = SECRET_KEY,
) => {
  const merchantParameters = Buffer.from(JSON.stringify(params)).toString(
    "base64",
  );
  const cipher = crypto.createCipheriv(
    "des-ede3-cbc",
    Buffer.from(secret, "base64"),
    Buffer.alloc(8),
  );

  cipher.setAutoPadding(false);
  const order = Buffer.alloc(Math.ceil(params.Ds_Order.length / 8) * 8);

  order.write(params.Ds_Order);
  const key = Buffer.concat([cipher.update(order), cipher.final()]);

  return {
    Ds_SignatureVersion: "HMAC_SHA256_V1",
    Ds_MerchantParameters: merchantParameters,
    Ds_Signature: crypto
      .createHmac("sha256", key)
      .update(merchantParameters)
      .digest("base64url"),
  };
};

const params = (overrides: Record<string, string> = {}) => ({
  Ds_Date: "12/11/2026",
  Ds_Hour: "10:00",
  Ds_Order: "123456789012",
  Ds_MerchantCode: "999008881",
  Ds_Terminal: "1",
  Ds_TransactionType: "0",
  Ds_Amount: "1234",
  Ds_Currency: "978",
  Ds_Response: "0000",
  Ds_MerchantData: "payses_1",
  ...overrides,
});

const logger = { error: jest.fn(), info: jest.fn() };
const provider = new RedsysProviderService({ logger } as never, options);

const initiate = (data: Record<string, unknown> = {}) =>
  provider.initiatePayment({
    amount: 12.34,
    currency_code: "eur",
    data: {
      session_id: "payses_1",
      return_url: "https://shop.test/api/payment-return?cart_id=cart_1",
      ...data,
    },
    context: { idempotency_key: "payses_1" },
  });

describe("RedsysProviderService.validateOptions", () => {
  it("requires the merchant, key and URLs", () => {
    expect(() => RedsysProviderService.validateOptions({})).toThrow(
      'Redsys: the "merchantCode" option is required',
    );
    expect(() =>
      RedsysProviderService.validateOptions(options as never),
    ).not.toThrow();
  });
});

describe("RedsysProviderService.initiatePayment", () => {
  it("signs a redirect form for the session", async () => {
    const { id, data } = await initiate();
    const session = data as RedsysSessionData;

    expect(id).toBe("payses_1");
    expect(session.request).toMatchObject({
      DS_MERCHANT_MERCHANTCODE: "999008881",
      DS_MERCHANT_TERMINAL: "1",
      DS_MERCHANT_TRANSACTIONTYPE: "0",
      DS_MERCHANT_AMOUNT: "1234",
      DS_MERCHANT_CURRENCY: "978",
      DS_MERCHANT_MERCHANTDATA: "payses_1",
      DS_MERCHANT_MERCHANTURL: "https://api.shop.test/hooks/redsys",
      DS_MERCHANT_URLOK:
        "https://shop.test/api/payment-return?cart_id=cart_1&redsys=ok",
      DS_MERCHANT_URLKO:
        "https://shop.test/api/payment-return?cart_id=cart_1&redsys=ko",
    });
    expect(session.form.url).toBe(
      "https://sis-t.redsys.es:25443/sis/realizarPago",
    );
    expect(session.form.body).toEqual({
      Ds_SignatureVersion: expect.any(String),
      Ds_MerchantParameters: expect.any(String),
      Ds_Signature: expect.any(String),
    });
    expect(session.notification).toBeNull();
  });

  it("offers every method of the terminal", async () => {
    const { data } = await initiate();

    expect(
      (data as RedsysSessionData).request.DS_MERCHANT_PAYMETHODS,
    ).toBeUndefined();
  });

  it.each([
    [RedsysCardProviderService, "redsys-card", "C"],
    [RedsysBizumProviderService, "redsys-bizum", "z"],
    [RedsysXpayProviderService, "redsys-xpay", "xpay"],
  ])(
    "%p opens the Redsys page on one method",
    async (Service, identifier, paymethods) => {
      const methodProvider = new Service({ logger } as never, options);
      const { data } = await methodProvider.initiatePayment({
        amount: 12.34,
        currency_code: "eur",
        data: { return_url: "https://shop.test/r" },
        context: { idempotency_key: "payses_1" },
      });
      const { data: updated } = await methodProvider.updatePayment({
        data: data!,
        amount: 20,
        currency_code: "eur",
      });

      expect(Service.identifier).toBe(identifier);
      expect((data as RedsysSessionData).request.DS_MERCHANT_PAYMETHODS).toBe(
        paymethods,
      );
      expect(
        (updated as RedsysSessionData).request.DS_MERCHANT_PAYMETHODS,
      ).toBe(paymethods);
    },
  );

  it("drops a notification sent by the storefront", async () => {
    const { data } = await initiate({
      notification: signNotification(params()),
    });

    expect(data?.notification).toBeNull();
  });

  it("rejects a return URL outside the storefront", async () => {
    await expect(
      initiate({ return_url: "https://evil.test/return" }),
    ).rejects.toThrow("data.return_url must be a URL on https://shop.test");
    await expect(initiate({ return_url: undefined })).rejects.toThrow();
  });

  it("rejects a currency Redsys does not know", async () => {
    await expect(
      provider.initiatePayment({
        amount: 10,
        currency_code: "xxx",
        data: { return_url: "https://shop.test/r" },
        context: { idempotency_key: "payses_1" },
      }),
    ).rejects.toThrow("Redsys does not support currency xxx");
  });
});

describe("RedsysProviderService.updatePayment", () => {
  it("signs a new form with a new order number for the new amount", async () => {
    const { data } = await initiate();
    const before = data as RedsysSessionData;
    const { data: after } = await provider.updatePayment({
      data: before,
      amount: 20,
      currency_code: "eur",
    });
    const request = (after as RedsysSessionData).request;

    expect(request.DS_MERCHANT_AMOUNT).toBe("2000");
    expect(request.DS_MERCHANT_ORDER).not.toBe(
      before.request.DS_MERCHANT_ORDER,
    );
  });

  it("keeps a paid session as it is", async () => {
    const { data } = await initiate();
    const paid = { ...data, notification: signNotification(params()) };
    const { data: after } = await provider.updatePayment({
      data: paid,
      amount: 20,
      currency_code: "eur",
    });

    expect(after).toEqual(paid);
  });
});

describe("RedsysProviderService.authorizePayment", () => {
  const authorize = async (notification?: unknown, sessionId = "payses_1") => {
    const { data } = await initiate();

    return provider.authorizePayment({
      data: { ...data, notification },
      context: { idempotency_key: sessionId },
    });
  };

  it("is pending until a notification arrives", async () => {
    expect((await authorize()).status).toBe("pending");
  });

  it("captures a paid notification for this session", async () => {
    expect((await authorize(signNotification(params()))).status).toBe(
      "captured",
    );
  });

  it("errors on a declined payment", async () => {
    expect(
      (await authorize(signNotification(params({ Ds_Response: "0190" }))))
        .status,
    ).toBe("error");
  });

  it("errors on a notification for another session", async () => {
    expect(
      (await authorize(signNotification(params()), "payses_2")).status,
    ).toBe("error");
  });

  it("errors on a payment for another amount", async () => {
    expect(
      (await authorize(signNotification(params({ Ds_Amount: "999" })))).status,
    ).toBe("error");
    expect(logger.error).toHaveBeenCalled();
  });

  it("rejects a notification signed with another key", async () => {
    const forged = signNotification(
      params(),
      Buffer.alloc(24, 1).toString("base64"),
    );

    await expect(authorize(forged)).rejects.toThrow();
  });
});

describe("RedsysProviderService.getWebhookActionAndData", () => {
  const webhook = (notification: Record<string, string>) =>
    provider.getWebhookActionAndData({
      data: notification,
      rawData: "",
      headers: {},
    });

  it("authorizes a paid notification, in the currency's units", async () => {
    const result = await webhook(signNotification(params()));

    expect(result.action).toBe(PaymentActions.AUTHORIZED);
    expect(result.data?.session_id).toBe("payses_1");
    expect(Number(result.data?.amount)).toBe(12.34);
  });

  it("fails a declined notification", async () => {
    const result = await webhook(
      signNotification(params({ Ds_Response: "0190" })),
    );

    expect(result.action).toBe(PaymentActions.FAILED);
  });

  it("throws on a forged signature", async () => {
    await expect(
      webhook(
        signNotification(params(), Buffer.alloc(24, 1).toString("base64")),
      ),
    ).rejects.toThrow();
  });
});
