import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { REDSYS_MODULE } from "../../modules/redsys";
import type RedsysModuleService from "../../modules/redsys/service";
import {
  buildRedsysTransaction,
  decodeRedsysParameters,
} from "../utils/build-redsys-transaction";
import type {
  RedsysNotification,
  VerifiedRedsysPayment,
} from "./verify-redsys-notification";

export type RecordRedsysTransactionStepInput = {
  notification: RedsysNotification;
  /** What verifyRedsysNotificationStep returned: the session when it was paid for its amount. */
  payment: VerifiedRedsysPayment | null;
};

export const recordRedsysTransactionStepId = "record-redsys-transaction";

/**
 * Records a verified Redsys notification in its redsys_transaction, one per
 * order number: a repeated notification (Redsys' own and the one the
 * storefront forwards) updates the same row.
 *
 * Runs after verifyRedsysNotificationStep, which rejects a bad signature. It
 * has no compensation on purpose: the record must survive a failure later in
 * the workflow, since a paid attempt without an order is what it is for.
 */
export const recordRedsysTransactionStep = createStep(
  recordRedsysTransactionStepId,
  async (
    { notification, payment }: RecordRedsysTransactionStepInput,
    { container },
  ) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const service = container.resolve<RedsysModuleService>(REDSYS_MODULE);
    const data = buildRedsysTransaction(
      decodeRedsysParameters(notification.Ds_MerchantParameters),
    );

    if (!data.order_number) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Invalid Redsys notification: no Ds_Order",
      );
    }

    const [session] = await container
      .resolve(Modules.PAYMENT)
      .listPaymentSessions(
        { id: data.payment_session_id },
        { select: ["id", "payment_collection_id"] },
      );

    const { data: carts } = session
      ? await query.graph({
          entity: "cart_payment_collection",
          fields: ["cart_id"],
          filters: { payment_collection_id: session.payment_collection_id },
        })
      : { data: [] };

    const record = {
      ...data,
      cart_id: (carts[0]?.cart_id as string | undefined) ?? null,
      // Paid, but verifyRedsysNotificationStep did not accept it: the amount changed.
      error:
        data.status === "authorized" && !payment
          ? "Redsys was paid an amount other than the payment session's; refund it from the Redsys portal"
          : null,
    };

    const findExisting = async () =>
      (
        await service.listRedsysTransactions({
          order_number: data.order_number,
        })
      )[0];

    let existing = await findExisting();

    if (!existing) {
      try {
        const created = await service.createRedsysTransactions(record);

        return new StepResponse(created);
      } catch (error) {
        // The same notification, arriving twice at once, created it first.
        existing = await findExisting();

        if (!existing) {
          throw error;
        }
      }
    }

    // A late failed notification never overrides a paid one.
    if (existing.status === "authorized" && record.status === "failed") {
      return new StepResponse(existing);
    }

    const updated = await service.updateRedsysTransactions({
      id: existing.id,
      ...record,
      error: existing.order_id ? null : record.error,
    });

    return new StepResponse(updated);
  },
);
