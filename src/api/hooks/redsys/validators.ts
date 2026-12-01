import { z } from "@medusajs/framework/zod";

// The fields Redsys posts (form-urlencoded) to the notification URL.
export const PostHooksRedsysSchema = z.object({
  Ds_SignatureVersion: z.string().min(1),
  Ds_MerchantParameters: z.string().min(1),
  Ds_Signature: z.string().min(1),
});

export type PostHooksRedsysSchemaType = z.infer<typeof PostHooksRedsysSchema>;
