export type RedsysTransaction = {
  id: string;
  order_number: string;
  payment_session_id: string;
  cart_id: string | null;
  order_id: string | null;
  status: "authorized" | "failed";
  response_code: string;
  authorisation_code: string | null;
  amount: number;
  currency_code: string;
  error: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  cart?: { email: string | null } | null;
  order?: { display_id: number } | null;
  // Detail route only: the decoded parameters of the last notification.
  response?: Record<string, string>;
};

export type RedsysTransactionListResponse = {
  redsys_transactions: RedsysTransaction[];
  count: number;
  offset: number;
  limit: number;
};

export type RedsysTransactionResponse = {
  redsys_transaction: RedsysTransaction;
};

// What the admin shows: a paid attempt with or without its order, or a failed one.
export type RedsysTransactionOutcome =
  "placed" | "paid_without_order" | "failed";
