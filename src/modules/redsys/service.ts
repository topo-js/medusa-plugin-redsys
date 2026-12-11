import { MedusaService } from "@medusajs/framework/utils";
import RedsysTransaction from "./models/redsys-transaction";

// Generated CRUD: listRedsysTransactions, createRedsysTransactions,
// updateRedsysTransactions...
class RedsysModuleService extends MedusaService({
  RedsysTransaction,
}) {}

export default RedsysModuleService;
