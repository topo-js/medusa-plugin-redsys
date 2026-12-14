import type { BigNumberInput } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MathBN,
  MedusaError,
  Modules,
  PaymentActions,
} from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";

export type RedsysNotification = {
  Ds_SignatureVersion: string;
  Ds_MerchantParameters: string;
  Ds_Signature: string;
};

export type VerifiedRedsysPayment = {
  id: string;
  amount: BigNumberInput;
  currency_code: string;
  data: Record<string, unknown>;
};

const REDSYS_PROVIDER_ID = /^pp_redsys(-[a-z]+)?_/;

export const verifyRedsysNotificationStepId = "verify-redsys-notification";

/**
 * Checks a Redsys notification's signature with the Redsys provider of its payment session.
 * Returns the session when the payment went through for the session's amount, or null.
 */
export const verifyRedsysNotificationStep = createStep(
  verifyRedsysNotificationStepId,
  async (notification: RedsysNotification, { container }) => {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
    const paymentModule = container.resolve(Modules.PAYMENT);

    // Read before the signature is checked, only to find the provider that checks it.
    let sessionId: string | undefined;

    try {
      const params = JSON.parse(
        Buffer.from(notification.Ds_MerchantParameters, "base64").toString(),
      ) as Record<string, string>;

      sessionId = decodeURIComponent(params.Ds_MerchantData ?? "");
    } catch {
      sessionId = undefined;
    }

    const [session] = sessionId
      ? await paymentModule.listPaymentSessions({ id: sessionId })
      : [];

    // Every Redsys provider id is pp_redsys_<id> or pp_redsys-<method>_<id>, whatever id the project registers it with.
    if (!session || !REDSYS_PROVIDER_ID.test(session.provider_id)) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "No Redsys payment session for this notification",
      );
    }

    let result: Awaited<
      ReturnType<typeof paymentModule.getWebhookActionAndData>
    >;

    try {
      result = await paymentModule.getWebhookActionAndData({
        provider: session.provider_id,
        payload: { data: notification, rawData: "", headers: {} },
      });
    } catch (e) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Invalid Redsys notification: ${(e as Error).message}`,
      );
    }

    if (result.action !== PaymentActions.AUTHORIZED) {
      logger.info(`Redsys payment for session ${session.id} was not completed`);

      return new StepResponse(null);
    }

    // The cart may have changed after the redirect: never complete it for a different amount.
    if (!MathBN.eq(result.data!.amount, session.amount)) {
      logger.error(
        `Redsys was paid ${String(result.data!.amount)} for payment session ${session.id}, ` +
          `which is now ${String(session.amount)}; refund it from the Redsys portal`,
      );

      return new StepResponse(null);
    }

    const payment: VerifiedRedsysPayment = {
      id: session.id,
      amount: session.amount,
      currency_code: session.currency_code,
      data: session.data,
    };

    return new StepResponse(payment);
  },
);
