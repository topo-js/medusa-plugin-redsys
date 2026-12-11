import { BigNumber, PaymentActions } from "@medusajs/framework/utils";
import {
  createHook,
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows";
import { recordRedsysTransactionStep } from "./steps/record-redsys-transaction";
import { saveRedsysNotificationStep } from "./steps/save-redsys-notification";
import { setRedsysTransactionOrderStep } from "./steps/set-redsys-transaction-order";
import {
  verifyRedsysNotificationStep,
  type RedsysNotification,
} from "./steps/verify-redsys-notification";

export const processRedsysNotificationWorkflowId =
  "process-redsys-notification";

/**
 * Handles a Redsys notification: verifies it and records it in its
 * redsys_transaction. When the payment went through, saves it in the payment
 * session and completes the cart, which authorizes (and captures) the session,
 * then sets the order on the transaction. Returns the paid payment session, or
 * null. A no-op once the cart is an order.
 *
 * Hook `redsysTransactionRecorded` receives `{ redsys_transaction }` once the
 * notification is recorded (and the order set, when it was paid).
 */
export const processRedsysNotificationWorkflow = createWorkflow(
  processRedsysNotificationWorkflowId,
  (input: RedsysNotification) => {
    const payment = verifyRedsysNotificationStep(input);
    const recorded = recordRedsysTransactionStep({
      notification: input,
      payment,
    });

    const placed = when({ payment }, ({ payment }) => !!payment).then(() => {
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

      return setRedsysTransactionOrderStep({ redsys_transaction: recorded });
    });

    const redsysTransaction = transform(
      { recorded, placed },
      ({ recorded, placed }) => placed ?? recorded,
    );

    const redsysTransactionRecorded = createHook("redsysTransactionRecorded", {
      redsys_transaction: redsysTransaction,
    });

    return new WorkflowResponse(payment, {
      hooks: [redsysTransactionRecorded],
    });
  },
);
