import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type { GetAdminRedsysTransactionsSchemaType } from "./validators";

export const GET = async (
  req: AuthenticatedMedusaRequest<
    unknown,
    GetAdminRedsysTransactionsSchemaType
  >,
  res: MedusaResponse,
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const {
    has_order: hasOrder,
    order_id: orderId,
    ...filters
  } = req.filterableFields as Record<string, unknown>;

  if (hasOrder !== undefined) {
    filters.order_id = hasOrder ? { $ne: null } : null;
  }

  if (orderId) {
    // Failed attempts never get the order: find them by the order's cart.
    const { data: carts } = await query.graph({
      entity: "order_cart",
      fields: ["cart_id"],
      filters: { order_id: orderId as string },
    });

    const cartIds = carts.map((cart) => cart.cart_id as string);

    filters.$or = [
      { order_id: orderId },
      ...(cartIds.length ? [{ cart_id: cartIds }] : []),
    ];
  }

  const { data: redsys_transactions, metadata } = await query.graph({
    entity: "redsys_transaction",
    fields: req.queryConfig.fields,
    filters,
    pagination: req.queryConfig.pagination,
  });

  res.json({
    redsys_transactions,
    count: metadata?.count ?? redsys_transactions.length,
    offset: metadata?.skip ?? 0,
    limit: metadata?.take ?? redsys_transactions.length,
  });
};
