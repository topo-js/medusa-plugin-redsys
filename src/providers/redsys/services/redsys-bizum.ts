import RedsysProviderService from "../service";

/** Redsys with only Bizum on its page (DS_MERCHANT_PAYMETHODS "z"). */
class RedsysBizumProviderService extends RedsysProviderService {
  static identifier = "redsys-bizum";
  static paymethods = "z";
}

export default RedsysBizumProviderService;
