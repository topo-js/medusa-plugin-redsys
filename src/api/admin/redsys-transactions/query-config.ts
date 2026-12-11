export const defaultAdminRedsysTransactionFields = [
  "id",
  "order_number",
  "payment_session_id",
  "cart_id",
  "order_id",
  "status",
  "response_code",
  "authorisation_code",
  "amount",
  "currency_code",
  "error",
  "metadata",
  "created_at",
  "updated_at",
  "cart.email",
  "order.display_id",
];

export const retrieveAdminRedsysTransactionFields = [
  ...defaultAdminRedsysTransactionFields,
  "response",
];

export const adminRedsysTransactionQueryConfig = {
  retrieve: { defaults: retrieveAdminRedsysTransactionFields, isList: false },
  list: { defaults: defaultAdminRedsysTransactionFields, isList: true },
};
