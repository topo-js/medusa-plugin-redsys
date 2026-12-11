import {
  buildRedsysTransaction,
  decodeRedsysParameters,
} from "../build-redsys-transaction";

const params = {
  Ds_Date: "11/12/2026",
  Ds_Hour: "12:44",
  Ds_Order: "123456789012",
  Ds_Amount: "12995",
  Ds_Currency: "978",
  Ds_Response: "0000",
  Ds_AuthorisationCode: "123456 ",
  Ds_MerchantData: "payses_01",
};

describe("decodeRedsysParameters", () => {
  it("decodes the base64 JSON Redsys signs", () => {
    const encoded = Buffer.from(JSON.stringify(params)).toString("base64");

    expect(decodeRedsysParameters(encoded)).toEqual(params);
  });

  it("returns an empty object for anything else", () => {
    expect(decodeRedsysParameters("not json")).toEqual({});
  });
});

describe("buildRedsysTransaction", () => {
  it("records a paid attempt in the currency's units", () => {
    expect(buildRedsysTransaction(params)).toEqual({
      order_number: "123456789012",
      payment_session_id: "payses_01",
      status: "authorized",
      response_code: "0000",
      authorisation_code: "123456",
      amount: 129.95,
      currency_code: "eur",
      response: params,
    });
  });

  it("records the code of a cancelled attempt", () => {
    const transaction = buildRedsysTransaction({
      ...params,
      Ds_Response: "9915",
      Ds_AuthorisationCode: "",
    });

    expect(transaction).toMatchObject({
      status: "failed",
      response_code: "9915",
      authorisation_code: null,
    });
  });

  it("decodes an URL-encoded session id", () => {
    expect(
      buildRedsysTransaction({ ...params, Ds_MerchantData: "payses%5F01" })
        .payment_session_id,
    ).toBe("payses_01");
  });
});
