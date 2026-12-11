import {
  type MiddlewareRoute,
  validateAndTransformQuery,
} from "@medusajs/framework/http";
import { adminRedsysTransactionQueryConfig } from "./query-config";
import {
  GetAdminRedsysTransactionSchema,
  GetAdminRedsysTransactionsSchema,
} from "./validators";

export const adminRedsysTransactionRoutesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/redsys-transactions",
    middlewares: [
      validateAndTransformQuery(
        GetAdminRedsysTransactionsSchema,
        adminRedsysTransactionQueryConfig.list,
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/redsys-transactions/:id",
    middlewares: [
      validateAndTransformQuery(
        GetAdminRedsysTransactionSchema,
        adminRedsysTransactionQueryConfig.retrieve,
      ),
    ],
  },
];
