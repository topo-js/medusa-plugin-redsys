import { defineLink } from "@medusajs/framework/utils";
import OrderModule from "@medusajs/medusa/order";
import RedsysModule from "../modules/redsys";

// Read-only: redsys_transaction.order_id -> the order the cart became.
export default defineLink(
  {
    linkable: RedsysModule.linkable.redsysTransaction,
    field: "order_id",
  },
  OrderModule.linkable.order,
  { readOnly: true },
);
