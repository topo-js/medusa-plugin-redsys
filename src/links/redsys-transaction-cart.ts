import { defineLink } from "@medusajs/framework/utils";
import CartModule from "@medusajs/medusa/cart";
import RedsysModule from "../modules/redsys";

// Read-only (no link table): redsys_transaction.cart_id -> cart, so
// query.graph can read `cart.*` from a transaction.
export default defineLink(
  {
    linkable: RedsysModule.linkable.redsysTransaction,
    field: "cart_id",
  },
  CartModule.linkable.cart,
  { readOnly: true },
);
