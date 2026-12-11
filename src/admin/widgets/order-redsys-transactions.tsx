import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Container, Heading, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { RedsysTransactionStatusBadge } from "../components/redsys-transaction-status-badge";
import { useRedsysTransactions } from "../lib/queries";
import { formatDate, getResponseCodeKey } from "../lib/utils";

// On the order page: the Redsys payment and the attempts before it.
const OrderRedsysTransactionsWidget = ({
  data,
}: DetailWidgetProps<AdminOrder>) => {
  const { t, i18n } = useTranslation();
  const { data: result, isLoading } = useRedsysTransactions({
    order_id: data.id,
    limit: 20,
    offset: 0,
  });

  const transactions = result?.redsys_transactions ?? [];

  if (isLoading || !transactions.length) {
    return null;
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("topojsRedsys.widget.title")}</Heading>
      </div>
      {transactions.map((transaction) => (
        <Link
          key={transaction.id}
          to={`/redsys-transactions/${transaction.id}`}
          className="hover:bg-ui-bg-base-hover flex items-center justify-between gap-x-2 px-6 py-3 outline-none"
        >
          <div className="flex flex-col">
            <Text size="small" leading="compact" weight="plus">
              {transaction.order_number}
            </Text>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {formatDate(transaction.created_at, i18n.language)} ·{" "}
              {t(getResponseCodeKey(transaction.response_code))}
            </Text>
          </div>
          <RedsysTransactionStatusBadge transaction={transaction} />
        </Link>
      ))}
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
});

export default OrderRedsysTransactionsWidget;
