import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Container,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  DataTable,
  type DataTableFilteringState,
  type DataTablePaginationState,
  type DataTableSortingState,
  Heading,
  Text,
  toast,
  useDataTable,
} from "@medusajs/ui";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { RedsysTransactionStatusBadge } from "../../components/redsys-transaction-status-badge";
import { useRedsysTransactions } from "../../lib/queries";
import type {
  RedsysTransaction,
  RedsysTransactionOutcome,
} from "../../lib/types";
import { formatAmount, formatDate, getResponseCodeKey } from "../../lib/utils";

const PAGE_SIZE = 20;

const columnHelper = createDataTableColumnHelper<RedsysTransaction>();
const filterHelper = createDataTableFilterHelper<RedsysTransaction>();

// The outcome filter, as the list route's status and has_order params.
const OUTCOME_QUERY: Record<
  RedsysTransactionOutcome,
  { status: "authorized" | "failed"; has_order?: boolean }
> = {
  placed: { status: "authorized", has_order: true },
  paid_without_order: { status: "authorized", has_order: false },
  failed: { status: "failed" },
};

const RedsysTransactionsPage = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [filtering, setFiltering] = useState<DataTableFilteringState>({});
  const [sorting, setSorting] = useState<DataTableSortingState | null>(null);
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });

  const outcome = filtering.status as RedsysTransactionOutcome | undefined;
  const { data, isLoading, error } = useRedsysTransactions({
    q: search,
    ...(outcome ? OUTCOME_QUERY[outcome] : {}),
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
    order: sorting ? `${sorting.desc ? "-" : ""}${sorting.id}` : undefined,
  });

  useEffect(() => {
    if (error) {
      toast.error(
        t("topojsRedsys.toast.loadFailed", { message: error.message }),
      );
    }
  }, [error, t]);

  const filters = useMemo(
    () => [
      filterHelper.accessor("status", {
        type: "radio",
        label: t("topojsRedsys.columns.status"),
        options: (["paid_without_order", "placed", "failed"] as const).map(
          (value) => ({
            label: t(`topojsRedsys.status.${value}`),
            value,
          }),
        ),
      }),
    ],
    [t],
  );

  const columns = useMemo(
    () => [
      columnHelper.accessor("created_at", {
        header: t("topojsRedsys.columns.date"),
        enableSorting: true,
        sortLabel: t("topojsRedsys.columns.date"),
        cell: ({ getValue }) => formatDate(getValue(), i18n.language),
      }),
      columnHelper.accessor("order_number", {
        header: t("topojsRedsys.columns.orderNumber"),
      }),
      columnHelper.display({
        id: "email",
        header: t("topojsRedsys.columns.email"),
        cell: ({ row }) => row.original.cart?.email ?? "-",
      }),
      columnHelper.accessor("amount", {
        header: t("topojsRedsys.columns.amount"),
        cell: ({ row }) =>
          formatAmount(
            row.original.amount,
            row.original.currency_code,
            i18n.language,
          ),
      }),
      columnHelper.accessor("response_code", {
        header: t("topojsRedsys.columns.responseCode"),
        cell: ({ getValue }) => (
          <span title={t(getResponseCodeKey(getValue()))}>
            {`${getValue()} · ${t(getResponseCodeKey(getValue()))}`}
          </span>
        ),
      }),
      columnHelper.display({
        id: "order",
        header: t("topojsRedsys.columns.order"),
        cell: ({ row }) =>
          row.original.order?.display_id
            ? `#${row.original.order.display_id}`
            : "-",
      }),
      columnHelper.display({
        id: "outcome",
        header: t("topojsRedsys.columns.status"),
        cell: ({ row }) => (
          <RedsysTransactionStatusBadge transaction={row.original} />
        ),
      }),
    ],
    [i18n.language, t],
  );

  const table = useDataTable({
    columns,
    filters,
    data: data?.redsys_transactions ?? [],
    getRowId: (transaction) => transaction.id,
    rowCount: data?.count ?? 0,
    isLoading,
    // @medusajs/ui 4.3 hands over the table row here, not the record its types promise.
    onRowClick: (_, row) =>
      navigate((row as unknown as { original: RedsysTransaction }).original.id),
    search: { state: search, onSearchChange: setSearch },
    filtering: { state: filtering, onFilteringChange: setFiltering },
    sorting: { state: sorting, onSortingChange: setSorting },
    pagination: { state: pagination, onPaginationChange: setPagination },
  });

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">{t("topojsRedsys.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("topojsRedsys.subtitle")}
          </Text>
        </div>
      </div>
      <DataTable instance={table}>
        <DataTable.Toolbar className="flex items-center justify-between gap-x-2">
          <DataTable.FilterMenu />
          <div className="flex items-center gap-x-2">
            <DataTable.Search placeholder={t("topojsRedsys.search")} />
            <DataTable.SortingMenu />
          </div>
        </DataTable.Toolbar>
        <DataTable.Table
          emptyState={{
            empty: { heading: t("topojsRedsys.empty") },
            filtered: { heading: t("topojsRedsys.noResults") },
          }}
        />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  );
};

export const config = defineRouteConfig({
  label: "topojsRedsys.menu",
  translationNs: "translation",
  // Under Orders, next to Drafts.
  nested: "/orders",
});

export default RedsysTransactionsPage;
