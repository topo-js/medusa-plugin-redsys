import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { sdk } from "./sdk";
import type {
  RedsysTransactionListResponse,
  RedsysTransactionResponse,
} from "./types";

// Every Redsys transaction query key starts with this.
const REDSYS_TRANSACTIONS = "topojs-redsys-transactions";

export const useRedsysTransactions = (query: {
  q?: string;
  status?: "authorized" | "failed";
  has_order?: boolean;
  order_id?: string;
  limit: number;
  offset: number;
  // "created_at" or "-created_at" (descending).
  order?: string;
}) =>
  useQuery({
    queryKey: [REDSYS_TRANSACTIONS, "list", query],
    queryFn: () =>
      sdk.client.fetch<RedsysTransactionListResponse>(
        "/admin/redsys-transactions",
        { query: { ...query, q: query.q || undefined } },
      ),
    placeholderData: keepPreviousData,
  });

export const redsysTransactionDetailQuery = (id: string) => ({
  queryKey: [REDSYS_TRANSACTIONS, "detail", id],
  queryFn: () =>
    sdk.client.fetch<RedsysTransactionResponse>(
      `/admin/redsys-transactions/${id}`,
    ),
});

export const useRedsysTransaction = (
  id: string,
  initialData?: RedsysTransactionResponse,
) => useQuery({ ...redsysTransactionDetailQuery(id), initialData });
