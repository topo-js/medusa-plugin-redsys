import { SectionRow } from "@medusajs/dashboard/components";
import { Container, Copy, Heading, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { RedsysTransaction } from "../lib/types";
import { formatAmount, formatDate, getResponseCodeKey } from "../lib/utils";
import { RedsysTransactionStatusBadge } from "./redsys-transaction-status-badge";

type Props = {
  transaction: RedsysTransaction;
};

const linkClassName =
  "text-ui-fg-interactive hover:text-ui-fg-interactive-hover";

// Header and fields of the transaction page, like the dashboard's *GeneralSection.
export const RedsysTransactionGeneralSection = ({ transaction }: Props) => {
  const { t, i18n } = useTranslation();
  const { response } = transaction;

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <div className="flex items-center gap-x-1">
            <Heading>{transaction.order_number}</Heading>
            <Copy content={transaction.order_number} />
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            {t("topojsRedsys.fields.orderNumberHint")}
          </Text>
        </div>
        <RedsysTransactionStatusBadge transaction={transaction} />
      </div>
      {transaction.error && (
        <SectionRow
          title={t("topojsRedsys.fields.error")}
          value={
            <Text size="small" className="text-ui-fg-error">
              {transaction.error}
            </Text>
          }
        />
      )}
      <SectionRow
        title={t("topojsRedsys.fields.responseCode")}
        value={`${transaction.response_code} · ${t(getResponseCodeKey(transaction.response_code))}`}
      />
      <SectionRow
        title={t("topojsRedsys.fields.amount")}
        value={formatAmount(
          transaction.amount,
          transaction.currency_code,
          i18n.language,
        )}
      />
      <SectionRow
        title={t("topojsRedsys.fields.order")}
        value={
          transaction.order_id ? (
            <Link
              to={`/orders/${transaction.order_id}`}
              className={linkClassName}
            >
              {transaction.order?.display_id
                ? `#${transaction.order.display_id}`
                : transaction.order_id}
            </Link>
          ) : (
            "-"
          )
        }
      />
      <SectionRow
        title={t("topojsRedsys.fields.email")}
        value={transaction.cart?.email || "-"}
      />
      <SectionRow
        title={t("topojsRedsys.fields.cart")}
        value={transaction.cart_id ?? "-"}
      />
      <SectionRow
        title={t("topojsRedsys.fields.authorisationCode")}
        value={transaction.authorisation_code ?? "-"}
      />
      <SectionRow
        title={t("topojsRedsys.fields.redsysDate")}
        value={
          response?.Ds_Date
            ? `${decodeURIComponent(response.Ds_Date)} ${decodeURIComponent(response.Ds_Hour ?? "")}`
            : "-"
        }
      />
      <SectionRow
        title={t("topojsRedsys.fields.notifiedAt")}
        value={formatDate(transaction.updated_at, i18n.language)}
      />
    </Container>
  );
};
