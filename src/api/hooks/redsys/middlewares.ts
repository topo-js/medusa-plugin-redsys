import {
  validateAndTransformBody,
  type MiddlewareRoute,
} from "@medusajs/framework/http";
import { PostHooksRedsysSchema } from "./validators";

export const hooksRedsysRoutesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["POST"],
    matcher: "/hooks/redsys",
    middlewares: [validateAndTransformBody(PostHooksRedsysSchema)],
  },
];
