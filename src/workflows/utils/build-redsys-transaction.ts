import { MathBN } from "@medusajs/framework/utils";
import {
  isResponseCodeOk,
  REV_CURRENCIES,
  type CurrencyNum,
} from "redsys-easy";

/** The parameters Redsys signed, decoded from Ds_MerchantParameters (base64 JSON). */
export const decodeRedsysParameters = (
  merchantParameters: string,
): Record<string, string> => {
  try {
    const params = JSON.parse(
      Buffer.from(merchantParameters, "base64").toString(),
    ) as unknown;

    return params && typeof params === "object"
      ? (params as Record<string, string>)
      : {};
  } catch {
    return {};
  }
};

export type RedsysTransactionData = {
  order_number: string;
  payment_session_id: string;
  status: "authorized" | "failed";
  response_code: string;
  authorisation_code: string | null;
  amount: number;
  currency_code: string;
  response: Record<string, string>;
};

/** The redsys_transaction fields a notification's parameters carry. */
export const buildRedsysTransaction = (
  params: Record<string, string>,
): RedsysTransactionData => {
  const currency = REV_CURRENCIES[params.Ds_Currency as CurrencyNum];
  const responseCode = params.Ds_Response ?? "";
  const amount = currency
    ? MathBN.div(params.Ds_Amount ?? 0, 10 ** currency.decimals)
    : MathBN.convert(params.Ds_Amount ?? 0);

  return {
    order_number: params.Ds_Order,
    payment_session_id: decodeURIComponent(params.Ds_MerchantData ?? ""),
    status:
      responseCode && isResponseCodeOk(responseCode) ? "authorized" : "failed",
    response_code: responseCode,
    authorisation_code: params.Ds_AuthorisationCode?.trim() || null,
    amount: amount.toNumber(),
    currency_code: (currency?.code ?? params.Ds_Currency ?? "").toLowerCase(),
    response: params,
  };
};
