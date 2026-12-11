import type { RedsysTransaction, RedsysTransactionOutcome } from "./types";

export const getRedsysTransactionOutcome = (
  transaction: RedsysTransaction,
): RedsysTransactionOutcome => {
  if (transaction.status === "failed") {
    return "failed";
  }

  return transaction.order_id ? "placed" : "paid_without_order";
};

// The Ds_Response codes the admin explains; 0000-0099 is always "authorized".
const KNOWN_RESPONSE_CODES = new Set([
  "0101",
  "0102",
  "0104",
  "0106",
  "0116",
  "0118",
  "0125",
  "0129",
  "0180",
  "0184",
  "0190",
  "0191",
  "0195",
  "0202",
  "0904",
  "0909",
  "0912",
  "0913",
  "0944",
  "9064",
  "9078",
  "9093",
  "9218",
  "9253",
  "9673",
  "9912",
  "9915",
  "9997",
  "9998",
  "9999",
]);

/** The i18n key that explains a Ds_Response code. */
export const getResponseCodeKey = (code: string) => {
  const padded = code.padStart(4, "0");

  if (/^00\d\d$/.test(padded)) {
    return "topojsRedsys.responseCodes.authorized";
  }

  return KNOWN_RESPONSE_CODES.has(padded)
    ? `topojsRedsys.responseCodes.${padded}`
    : "topojsRedsys.responseCodes.unknown";
};

export const formatAmount = (
  amount: number | null | undefined,
  currencyCode: string | undefined,
  locale?: string,
) => {
  if (amount === null || amount === undefined || !currencyCode) {
    return "-";
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode.toUpperCase(),
  }).format(Number(amount));
};

export const formatDate = (
  value: string | null | undefined,
  locale?: string,
) =>
  value
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "-";
