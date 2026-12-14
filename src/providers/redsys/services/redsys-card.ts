import RedsysProviderService from "../service";

/** Redsys with only card payment on its page (DS_MERCHANT_PAYMETHODS "C"). */
class RedsysCardProviderService extends RedsysProviderService {
  static identifier = "redsys-card";
  static paymethods = "C";
}

export default RedsysCardProviderService;
