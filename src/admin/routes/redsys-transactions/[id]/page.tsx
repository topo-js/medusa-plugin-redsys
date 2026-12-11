import {
  JsonViewSection,
  LayoutComposer,
} from "@medusajs/dashboard/components";
import {
  type LoaderFunctionArgs,
  type UIMatch,
  useLoaderData,
  useParams,
} from "react-router-dom";
import { RedsysTransactionGeneralSection } from "../../../components/redsys-transaction-general-section";
import {
  redsysTransactionDetailQuery,
  useRedsysTransaction,
} from "../../../lib/queries";
import type { RedsysTransactionResponse } from "../../../lib/types";

// Same layout as the dashboard's detail pages.
const RedsysTransactionDetailPage = () => {
  const { id } = useParams();
  const initialData = useLoaderData() as RedsysTransactionResponse | undefined;
  const { data, isError, error } = useRedsysTransaction(id!, initialData);

  if (isError) {
    throw error;
  }

  if (!data) {
    return null;
  }

  const { redsys_transaction: transaction } = data;

  return (
    <LayoutComposer
      widgetsZonePrefix="redsys_transaction.details"
      preferredLayoutId="core:single-column"
      data={transaction}
      sections={{
        main: (
          <>
            <LayoutComposer.Entry id="RedsysTransactionGeneralSection">
              <RedsysTransactionGeneralSection transaction={transaction} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="JsonViewSection">
              <JsonViewSection data={transaction} />
            </LayoutComposer.Entry>
          </>
        ),
      }}
    />
  );
};

export const loader = async ({ params }: LoaderFunctionArgs) =>
  redsysTransactionDetailQuery(params.id!).queryFn();

export const handle = {
  breadcrumb: (match: UIMatch<RedsysTransactionResponse>) =>
    match.data?.redsys_transaction.order_number ?? match.params.id,
};

export default RedsysTransactionDetailPage;
