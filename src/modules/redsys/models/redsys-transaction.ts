import { model } from "@medusajs/framework/utils";

// One Redsys attempt (order number) and the last notification Redsys sent for
// it. Recorded by POST /hooks/redsys, so an attempt the shopper abandoned on
// the Redsys page, which Redsys never notifies, has no row.
// Table prefixed with "topojs_" so it never clashes with a project's own table;
// the entity stays "redsys_transaction" (query.graph, links).
const RedsysTransaction = model
  .define(
    { name: "redsys_transaction", tableName: "topojs_redsys_transaction" },
    {
      id: model.id({ prefix: "rdstx" }).primaryKey(),
      // Ds_Order: the order number of the attempt, as shown in the Redsys portal.
      order_number: model.text().unique().searchable(),
      payment_session_id: model.text(),
      cart_id: model.text().nullable(),
      // The order the cart became; null while a paid attempt has no order.
      order_id: model.text().nullable(),
      status: model.enum(["authorized", "failed"]),
      // Ds_Response: 0000-0099 is paid, anything else is the reason it was not.
      response_code: model.text(),
      authorisation_code: model.text().nullable(),
      amount: model.bigNumber(),
      currency_code: model.text(),
      // Why a paid attempt has no order: amount mismatch, cart not completed.
      error: model.text().nullable(),
      // The decoded Ds_MerchantParameters of the last notification.
      response: model.json(),
      metadata: model.json().nullable(),
    },
  )
  .indexes([
    { on: ["cart_id"] },
    { on: ["order_id"] },
    { on: ["payment_session_id"] },
    { on: ["status"] },
  ]);

export default RedsysTransaction;
