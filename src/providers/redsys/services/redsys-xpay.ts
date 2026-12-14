import RedsysProviderService from "../service";

/**
 * Redsys with only Google Pay and Apple Pay on its page (DS_MERCHANT_PAYMETHODS "xpay"):
 * the page shows the wallet the shopper's device supports, without card fields.
 */
class RedsysXpayProviderService extends RedsysProviderService {
  static identifier = "redsys-xpay";
  static paymethods = "xpay";
}

export default RedsysXpayProviderService;
