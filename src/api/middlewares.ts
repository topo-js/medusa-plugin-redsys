import { defineMiddlewares } from "@medusajs/framework/http";
import { hooksRedsysRoutesMiddlewares } from "./hooks/redsys/middlewares";

export default defineMiddlewares({
  routes: [...hooksRedsysRoutesMiddlewares],
});
