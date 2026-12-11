import { defineMiddlewares } from "@medusajs/framework/http";
import { adminRedsysTransactionRoutesMiddlewares } from "./admin/redsys-transactions/middlewares";
import { hooksRedsysRoutesMiddlewares } from "./hooks/redsys/middlewares";

export default defineMiddlewares({
  routes: [
    ...hooksRedsysRoutesMiddlewares,
    ...adminRedsysTransactionRoutesMiddlewares,
  ],
});
