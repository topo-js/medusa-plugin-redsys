import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import RedsysProviderService from "./service";
import {
  RedsysBizumProviderService,
  RedsysCardProviderService,
  RedsysXpayProviderService,
} from "./services";

// One registration gives pp_redsys_<id> (every method the terminal has) plus a provider per
// method, pp_redsys-card_<id>, pp_redsys-bizum_<id> and pp_redsys-xpay_<id>, to enable per region.
export default ModuleProvider(Modules.PAYMENT, {
  services: [
    RedsysProviderService,
    RedsysCardProviderService,
    RedsysBizumProviderService,
    RedsysXpayProviderService,
  ],
});

export type { RedsysOptions, RedsysSessionData } from "./types";
