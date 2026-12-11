import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { REDSYS_MODULE } from "../../modules/redsys";
import type RedsysModuleService from "../../modules/redsys/service";

export type SetRedsysTransactionOrderStepInput = {
  redsys_transaction: {
    id: string;
    cart_id: string | null;
    order_id: string | null;
    error: string | null;
    order_number: string;
  };
};

export const setRedsysTransactionOrderStepId = "set-redsys-transaction-order";

/**
 * Sets the order a paid cart became on its redsys_transaction. When the cart
 * could not be completed (Medusa's processPaymentWorkflow carries on past that
 * failure), records why instead, so the admin lists it as paid without order.
 */
export const setRedsysTransactionOrderStep = createStep(
  setRedsysTransactionOrderStepId,
  async (
    { redsys_transaction: transaction }: SetRedsysTransactionOrderStepInput,
    { container },
  ) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
    const service = container.resolve<RedsysModuleService>(REDSYS_MODULE);

    const { data } = transaction.cart_id
      ? await query.graph({
          entity: "order_cart",
          fields: ["order_id"],
          filters: { cart_id: transaction.cart_id },
        })
      : { data: [] };

    const orderId = (data[0]?.order_id as string | undefined) ?? null;

    if (!orderId) {
      logger.error(
        `Redsys order ${transaction.order_number} was paid but cart ${String(transaction.cart_id)} ` +
          "could not be completed: complete it or refund the payment from the Redsys portal",
      );
    }

    const updated = await service.updateRedsysTransactions({
      id: transaction.id,
      order_id: orderId,
      error: orderId
        ? null
        : (transaction.error ??
          "The cart was paid but could not be completed; see the server logs"),
    });

    return new StepResponse(updated, transaction);
  },
  async (previous, { container }) => {
    if (!previous) {
      return;
    }

    await container
      .resolve<RedsysModuleService>(REDSYS_MODULE)
      .updateRedsysTransactions({
        id: previous.id,
        order_id: previous.order_id,
        error: previous.error,
      });
  },
);
