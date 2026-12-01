import crypto from "crypto";

// Redsys' public test terminal key, also in integration-tests/app/medusa-config.ts.
export const REDSYS_SECRET_KEY = "sq7HjrUOBfKmC576ILgskD5srU870gJ7";

// Signs a notification the way Redsys does: 3DES the order with the merchant key, then HMAC the params.
export const signRedsysNotification = (
  params: Record<string, string>,
  secret = REDSYS_SECRET_KEY,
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
