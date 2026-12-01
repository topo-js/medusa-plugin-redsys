import { Modules } from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import type {
  RedsysNotification,
  VerifiedRedsysPayment,
} from "./verify-redsys-notification";

export type SaveRedsysNotificationStepInput = {
  payment: VerifiedRedsysPayment;
  notification: RedsysNotification;
};

export const saveRedsysNotificationStepId = "save-redsys-notification";

/** Saves the signed notification in the payment session, where the provider authorizes it from. */
export const saveRedsysNotificationStep = createStep(
  saveRedsysNotificationStepId,
  async (
    { payment, notification }: SaveRedsysNotificationStepInput,
    { container },
  ) => {
    const paymentModule = container.resolve(Modules.PAYMENT);

    await paymentModule.updatePaymentSession({
      id: payment.id,
      amount: payment.amount,
      currency_code: payment.currency_code,
      data: { ...payment.data, notification },
    });

    return new StepResponse(undefined, payment);
  },
  async (payment, { container }) => {
    if (!payment) {
      return;
    }

    await container.resolve(Modules.PAYMENT).updatePaymentSession({
      id: payment.id,
      amount: payment.amount,
      currency_code: payment.currency_code,
      data: payment.data,
    });
  },
);
