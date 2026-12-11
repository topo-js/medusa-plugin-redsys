import { StatusBadge } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import type { RedsysTransaction, RedsysTransactionOutcome } from "../lib/types";
import { getRedsysTransactionOutcome } from "../lib/utils";

const COLORS: Record<RedsysTransactionOutcome, "green" | "red" | "grey"> = {
  placed: "green",
  paid_without_order: "red",
  failed: "grey",
};

export const RedsysTransactionStatusBadge = ({
  transaction,
}: {
  transaction: RedsysTransaction;
}) => {
  const { t } = useTranslation();
  const outcome = getRedsysTransactionOutcome(transaction);

  return (
    <StatusBadge color={COLORS[outcome]}>
      {t(`topojsRedsys.status.${outcome}`)}
    </StatusBadge>
  );
};
