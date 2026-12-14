import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  BigNumberInput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  Logger,
  ProviderWebhookPayload,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types";
import {
  AbstractPaymentProvider,
  BigNumber,
  MathBN,
  MedusaError,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils";
import {
  createRedsysAPI,
  CURRENCIES,
  isResponseCodeOk,
  PRODUCTION_URLS,
  randomTransactionId,
  REV_CURRENCIES,
  SANDBOX_URLS,
  TRANSACTION_TYPES,
  type Currency,
  type CurrencyNum,
  type RedirectInputParams,
  type RedsysAPI,
  type ResponseJSONSuccess,
} from "redsys-easy";
import type { RedsysOptions, RedsysSessionData } from "./types";

type InjectedDependencies = {
  logger: Logger;
};

/**
 * Redsys redirect payments (card, Bizum... whatever the terminal offers on its payment page).
 * The `redsys-card`, `redsys-bizum` and `redsys-xpay` providers (`./services`) extend it to
 * open the payment page on a single method, through DS_MERCHANT_PAYMETHODS.
 *
 * Creating a session signs a redirect form, stored in the session data, that the storefront
 * posts to Redsys. Redsys posts the signed result to POST /hooks/redsys, which saves it in the
 * session and completes the cart. Authorization trusts only that notification, after checking
 * its signature, the session it was made for and its amount.
 */
class RedsysProviderService extends AbstractPaymentProvider<RedsysOptions> {
  static identifier = "redsys";
  /**
   * DS_MERCHANT_PAYMETHODS: the only method the Redsys page offers. Unset, it offers every
   * method the terminal has. Redsys rejects the payment if the terminal lacks the method.
   */
  static paymethods: string | undefined = undefined;

  protected logger_: Logger;
  protected options_: RedsysOptions;
  protected redsys_: RedsysAPI;

  static validateOptions(options: Record<string, unknown>) {
    for (const key of [
      "merchantCode",
      "secretKey",
      "backendUrl",
      "storefrontUrl",
    ]) {
      if (!options[key]) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Redsys: the "${key}" option is required`,
        );
      }
    }
  }

  constructor(container: InjectedDependencies, options: RedsysOptions) {
    super(container, options);

    this.logger_ = container.logger;
    this.options_ = options;
    this.redsys_ = createRedsysAPI({
      secretKey: options.secretKey,
      urls:
        options.environment === "production" ? PRODUCTION_URLS : SANDBOX_URLS,
    });
  }

  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<InitiatePaymentOutput> {
    const sessionId = (input.context?.idempotency_key ??
      input.data?.session_id) as string;

    const data: RedsysSessionData = {
      session_id: sessionId,
      return_url: this.returnUrl(input.data?.return_url),
      ...this.signForm(
        sessionId,
        input.amount,
        input.currency_code,
        input.data?.return_url,
      ),
      // The payment module merges the storefront's data into the session: never keep a notification from it.
      notification: null,
    };

    return { id: sessionId, data };
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const data = input.data as RedsysSessionData;

    // A paid session keeps its form; anything else gets a new one, since Redsys rejects a reused order number.
    if (data.notification || !data.request) {
      return { data };
    }

    return {
      data: {
        ...data,
        ...this.signForm(
          data.session_id,
          input.amount,
          input.currency_code,
          data.return_url,
        ),
      },
    };
  }

  async authorizePayment(
    input: AuthorizePaymentInput,
  ): Promise<AuthorizePaymentOutput> {
    // The payment module sets the idempotency key to the session id.
    const status = this.statusOf(input.data, input.context?.idempotency_key);

    return { status, data: input.data };
  }

  async getPaymentStatus(
    input: GetPaymentStatusInput,
  ): Promise<GetPaymentStatusOutput> {
    return {
      status: this.statusOf(input.data, input.data?.session_id),
      data: input.data,
    };
  }

  async capturePayment(
    input: CapturePaymentInput,
  ): Promise<CapturePaymentOutput> {
    // Transaction type 0 charges the card at once: the payment is captured when it is authorized.
    return { data: input.data };
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: input.data };
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: input.data };
  }

  async retrievePayment(
    input: RetrievePaymentInput,
  ): Promise<RetrievePaymentOutput> {
    return { data: input.data };
  }

  async refundPayment(): Promise<RefundPaymentOutput> {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Redsys refunds must be issued from the Redsys portal",
    );
  }

  /**
   * Verifies a Redsys notification. POST /hooks/redsys calls it through the payment module;
   * the generic /hooks/payment route can't be used, since it does not save the notification.
   */
  async getWebhookActionAndData(
    payload: ProviderWebhookPayload["payload"],
  ): Promise<WebhookActionResult> {
    // Throws if the signature does not match the secret key.
    const params = this.redsys_.processRedirectNotification(
      payload.data as unknown as ResponseJSONSuccess,
    );

    const currency = REV_CURRENCIES[params.Ds_Currency as CurrencyNum];

    if (!currency) {
      return { action: PaymentActions.NOT_SUPPORTED };
    }

    return {
      action: isResponseCodeOk(params.Ds_Response)
        ? PaymentActions.AUTHORIZED
        : PaymentActions.FAILED,
      data: {
        session_id: params.Ds_MerchantData as string,
        amount: MathBN.div(params.Ds_Amount, 10 ** currency.decimals),
      },
    };
  }

  /** Signs a new redirect form for the session, with a new order number. */
  protected signForm(
    sessionId: string,
    amount: BigNumberInput,
    currencyCode: string,
    returnUrlInput: unknown,
  ): Pick<RedsysSessionData, "request" | "form"> {
    const currency = this.currencyOf(currencyCode);
    const returnUrl = this.returnUrl(returnUrlInput);

    const result = (outcome: "ok" | "ko") => {
      const url = new URL(returnUrl);
      url.searchParams.set("redsys", outcome);

      return url.href;
    };

    const request: RedirectInputParams = {
      DS_MERCHANT_MERCHANTCODE: this.options_.merchantCode,
      DS_MERCHANT_TERMINAL: this.options_.terminal ?? "1",
      DS_MERCHANT_TRANSACTIONTYPE: TRANSACTION_TYPES.AUTHORIZATION,
      DS_MERCHANT_ORDER: randomTransactionId(),
      DS_MERCHANT_AMOUNT: String(
        Math.round(new BigNumber(amount).numeric * 10 ** currency.decimals),
      ),
      DS_MERCHANT_CURRENCY: currency.num,
      DS_MERCHANT_MERCHANTDATA: sessionId,
      DS_MERCHANT_MERCHANTURL: new URL(
        "/hooks/redsys",
        this.options_.backendUrl,
      ).href,
      DS_MERCHANT_URLOK: result("ok"),
      DS_MERCHANT_URLKO: result("ko"),
    };

    const { paymethods } = this.constructor as typeof RedsysProviderService;

    if (paymethods) {
      request.DS_MERCHANT_PAYMETHODS = paymethods;
    }

    return { request, form: this.redsys_.createRedirectForm(request) };
  }

  /** The storefront's return URL, which must be on the configured storefront. */
  protected returnUrl(value: unknown): string {
    const storefront = new URL(this.options_.storefrontUrl).origin;
    const url =
      typeof value === "string" && URL.canParse(value) && new URL(value);

    if (!url || url.origin !== storefront) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Redsys: data.return_url must be a URL on ${storefront}`,
      );
    }

    return url.href;
  }

  protected currencyOf(currencyCode: string): {
    num: CurrencyNum;
    decimals: number;
  } {
    const currency = CURRENCIES[currencyCode.toUpperCase() as Currency];

    if (!currency) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Redsys does not support currency ${currencyCode}`,
      );
    }

    return currency;
  }

  protected statusOf(
    data: Record<string, unknown> | undefined,
    sessionId: unknown,
  ): PaymentSessionStatus {
    const { notification, request } = (data ??
      {}) as Partial<RedsysSessionData>;

    if (!notification) {
      return PaymentSessionStatus.PENDING;
    }

    // Throws if the signature does not match the secret key.
    const params = this.redsys_.processRedirectNotification(
      notification as unknown as ResponseJSONSuccess,
    );

    if (
      !isResponseCodeOk(params.Ds_Response) ||
      params.Ds_MerchantData !== sessionId
    ) {
      return PaymentSessionStatus.ERROR;
    }

    // The cart may have changed after the redirect: never accept a different amount.
    if (params.Ds_Amount !== request?.DS_MERCHANT_AMOUNT) {
      this.logger_.error(
        `Redsys order ${params.Ds_Order} was paid for ${params.Ds_Amount} but payment session ` +
          `${String(sessionId)} expects ${request?.DS_MERCHANT_AMOUNT}; refund it from the Redsys portal`,
      );

      return PaymentSessionStatus.ERROR;
    }

    return PaymentSessionStatus.CAPTURED;
  }
}

export default RedsysProviderService;
