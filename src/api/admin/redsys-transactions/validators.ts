import { z } from "@medusajs/framework/zod";
import {
  createFindParams,
  createSelectParams,
} from "@medusajs/medusa/api/utils/validators";

const stringOrArray = z.union([z.string(), z.array(z.string())]).optional();

export const GetAdminRedsysTransactionSchema = createSelectParams();

export const GetAdminRedsysTransactionsSchema = createFindParams({
  limit: 20,
  offset: 0,
  order: "-created_at",
}).extend({
  // Searches the order number (Ds_Order).
  q: z.string().optional(),
  id: stringOrArray,
  status: z
    .union([
      z.enum(["authorized", "failed"]),
      z.array(z.enum(["authorized", "failed"])),
    ])
    .optional(),
  response_code: stringOrArray,
  payment_session_id: stringOrArray,
  cart_id: stringOrArray,
  // The order's transaction and the earlier attempts of its cart.
  order_id: z.string().optional(),
  // true: only attempts with an order; false: only the ones without.
  has_order: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((value) => value === true || value === "true")
    .optional(),
});

export type GetAdminRedsysTransactionsSchemaType = z.infer<
  typeof GetAdminRedsysTransactionsSchema
>;
