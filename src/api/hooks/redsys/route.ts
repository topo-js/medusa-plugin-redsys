import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { processRedsysNotificationWorkflow } from "../../../workflows/process-redsys-notification";
import type { PostHooksRedsysSchemaType } from "./validators";

/**
 * Redsys online notification (DS_MERCHANT_MERCHANTURL). The storefront may also forward the
 * signed result Redsys appends to the URL OK; whichever arrives first completes the cart.
 */
export const POST = async (
  req: MedusaRequest<PostHooksRedsysSchemaType>,
  res: MedusaResponse,
) => {
  await processRedsysNotificationWorkflow(req.scope).run({
    input: req.validatedBody,
  });

  res.sendStatus(200);
};
