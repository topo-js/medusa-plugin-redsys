import { BigNumber, PaymentActions } from "@medusajs/framework/utils";
import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows";
import { saveRedsysNotificationStep } from "./steps/save-redsys-notification";
import {
  verifyRedsysNotificationStep,
  type RedsysNotification,
} from "./steps/verify-redsys-notification";

export const processRedsysNotificationWorkflowId =
  "process-redsys-notification";

/**
 * Handles a Redsys notification: verifies it and, when the payment went through, saves it in
 * the payment session and completes the cart, which authorizes (and captures) the session.
 * Returns the paid payment session, or null. A no-op once the cart is an order.
 */
export const processRedsysNotificationWorkflow = createWorkflow(
  processRedsysNotificationWorkflowId,
  (input: RedsysNotification) => {
    const payment = verifyRedsysNotificationStep(input);

    when({ payment }, ({ payment }) => !!payment).then(() => {
      saveRedsysNotificationStep({
        payment: transform({ payment }, ({ payment }) => payment!),
        notification: input,
      });

      const paymentInput = transform({ payment }, ({ payment }) => ({
        action: PaymentActions.AUTHORIZED,
        data: {
          session_id: payment!.id,
          amount: new BigNumber(payment!.amount).numeric,
        },
      }));

      processPaymentWorkflow.runAsStep({ input: paymentInput });
    });

    return new WorkflowResponse(payment);
  },
);
