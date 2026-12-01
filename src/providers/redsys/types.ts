import type { RedirectForm, RedirectInputParams } from "redsys-easy";

export type RedsysOptions = {
  /** Merchant code (FUC) from the Redsys portal. */
  merchantCode: string;
  /** Terminal number. Defaults to "1". */
  terminal?: string;
  /** SHA-256 secret key of the terminal, base64 as shown in the Redsys portal. */
  secretKey: string;
  /** "production" uses the live gateway; anything else the Redsys test gateway. */
  environment?: "test" | "production";
  /** Public URL of the Medusa backend. Redsys posts its notification to `<backendUrl>/hooks/redsys`. */
  backendUrl: string;
  /** Storefront origin. The `return_url` a storefront sends must be on it. */
  storefrontUrl: string;
};

/** What the provider stores in the payment session's `data`. */
export type RedsysSessionData = {
  session_id: string;
  /** Where Redsys sends the shopper back, with `redsys=ok` or `redsys=ko`. */
  return_url: string;
  /** The signed parameters sent to Redsys. */
  request: RedirectInputParams;
  /** The form the storefront posts to Redsys: `url` and hidden fields in `body`. */
  form: RedirectForm;
  /** The signed notification of a successful payment, saved by POST /hooks/redsys. */
  notification: Record<string, string> | null;
};
