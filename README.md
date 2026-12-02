# @topo-js/medusa-plugin-redsys

[Redsys](https://pagosonline.redsys.es) payment provider for [Medusa](https://medusajs.com) 2.23+. The shopper pays on the Redsys payment page (card, Bizum... whatever your terminal offers) and Redsys notifies Medusa, which completes the cart.

## Install

```bash
npm install @topo-js/medusa-plugin-redsys
```

Register the plugin (for its notification route and workflow) and the provider in the Payment Module:

```ts
// medusa-config.ts
module.exports = defineConfig({
  // ...
  plugins: [{ resolve: "@topo-js/medusa-plugin-redsys", options: {} }],
  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          {
            resolve: "@topo-js/medusa-plugin-redsys/providers/redsys",
            id: "redsys",
            options: {
              merchantCode: process.env.REDSYS_MERCHANT_CODE,
              terminal: process.env.REDSYS_TERMINAL,
              secretKey: process.env.REDSYS_SECRET_KEY,
              environment: process.env.REDSYS_ENV, // "production" or "test"
              backendUrl: process.env.MEDUSA_BACKEND_URL,
              storefrontUrl: process.env.STOREFRONT_URL,
            },
          },
        ],
      },
    },
  ],
});
```

Then enable **Redsys** (`pp_redsys_redsys`) in your regions. The plugin has no tables, so there is nothing to migrate.

## Options

| Option          | Required | Description                                                                                                  |
| --------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| `merchantCode`  | yes      | Merchant code (FUC) from the Redsys portal.                                                                  |
| `terminal`      | no       | Terminal number. Default `"1"`.                                                                              |
| `secretKey`     | yes      | The terminal's SHA-256 secret key, as shown in the Redsys portal.                                            |
| `environment`   | no       | `"production"` uses the live gateway; anything else the test gateway (`sis-t.redsys.es`).                    |
| `backendUrl`    | yes      | Public URL of the Medusa backend. Redsys posts its notification to `<backendUrl>/hooks/redsys`.              |
| `storefrontUrl` | yes      | Storefront origin. The `return_url` the storefront sends must be on it, so Redsys never redirects elsewhere. |

The terminal must send online (HTTP) notifications. Optionally, have it append the signed parameters to the URL OK, so the storefront can forward them (see [Storefront](#storefront)).

## How it works

1. **Create the session.** When the storefront creates a Redsys payment session, the provider signs a redirect form for the session's amount and stores it in the session's `data`:

   ```json
   {
     "session_id": "payses_...",
     "return_url": "https://shop.example/api/payment-return?cart_id=cart_...",
     "request": { "DS_MERCHANT_ORDER": "...", "DS_MERCHANT_AMOUNT": "1234" },
     "form": {
       "url": "https://sis.redsys.es/sis/realizarPago",
       "body": {
         "Ds_SignatureVersion": "...",
         "Ds_MerchantParameters": "...",
         "Ds_Signature": "..."
       }
     },
     "notification": null
   }
   ```

   Every session, and every amount change, gets a new order number, since Redsys rejects a reused one.

2. **Redirect.** The storefront posts `form.body` to `form.url`.
3. **Notification.** Redsys posts the signed result to `POST /hooks/redsys`. `processRedsysNotificationWorkflow` checks the signature with the session's provider and that the amount paid is the session's amount, saves the notification in the session and runs Medusa's `processPaymentWorkflow`, which completes the cart.
4. **Return.** Redsys sends the shopper to `return_url` with `redsys=ok` or `redsys=ko`. On `ok`, the storefront completes the cart, or finds the order the notification already created.

The provider authorizes a session only from the saved notification: a valid signature, a successful response code, the same session and the same amount. Redsys charges the card at once (transaction type 0), so a paid session is captured on authorization.

Refunds are not sent to Redsys: `refundPayment` throws, so issue refunds from the Redsys portal.

> Redsys does not use Medusa's generic `/hooks/payment/:provider` route, which does not store the notification the provider authorizes from. The plugin points Redsys at `/hooks/redsys` (`DS_MERCHANT_MERCHANTURL`).

## Storefront

With the [Next.js starter](https://github.com/medusajs/nextjs-starter-medusa), the checkout creates a session and posts its form to Redsys:

```ts
// src/lib/data/redsys.ts ("use server")
export async function startRedsysPayment(
  cart: HttpTypes.StoreCart,
  countryCode: string,
) {
  const returnUrl = new URL(
    "/api/payment-return",
    process.env.NEXT_PUBLIC_BASE_URL,
  );
  returnUrl.searchParams.set("cart_id", cart.id);
  returnUrl.searchParams.set("country_code", countryCode);

  // A new session per attempt: Redsys needs a new order number every time.
  const { payment_collection } = await sdk.store.payment.initiatePaymentSession(
    cart,
    { provider_id: "pp_redsys_redsys", data: { return_url: returnUrl.href } },
    {},
    await getAuthHeaders(),
  );

  const session = payment_collection.payment_sessions?.find(
    (s) => s.provider_id === "pp_redsys_redsys",
  );

  return session!.data.form as { url: string; body: Record<string, string> };
}
```

```tsx
// the payment button (client component)
const { url, body } = await startRedsysPayment(cart, countryCode);
const form = document.createElement("form");
form.method = "POST";
form.action = url;

for (const [name, value] of Object.entries(body)) {
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = value;
  form.appendChild(input);
}

document.body.appendChild(form);
form.submit();
```

The return route (`src/app/api/payment-return/route.ts`) sends the shopper back to the cart on `redsys=ko`, and places the order on `redsys=ok`. When the terminal appends the signed result to the URL OK (`Ds_SignatureVersion`, `Ds_MerchantParameters`, `Ds_Signature`), forward it to `POST /hooks/redsys` first, in case the notification is late: posting the same notification twice is safe.

## Workflows

Exported from `@topo-js/medusa-plugin-redsys/workflows`:

| Workflow / step                     | What                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `processRedsysNotificationWorkflow` | input: `{ Ds_SignatureVersion, Ds_MerchantParameters, Ds_Signature }`; returns the paid session or null |
| `verifyRedsysNotificationStep`      | checks the signature and the amount; returns the session when it was paid                               |
| `saveRedsysNotificationStep`        | saves the notification in the payment session (restores the session's data on rollback)                 |

## Testing payments

With `environment` other than `"production"`, pay with the [Redsys test cards](https://pagosonline.redsys.es/entornosPruebas.html).

## Development

```bash
npm install
npm run build                       # medusa plugin:build, into .medusa/server
npm run lint
npm run typecheck
npm run test:unit                   # the provider: form signing, notification checks
npm run test:integration:http       # CI; locally needs a Postgres and a build: cart → Redsys session → notification → order
```

The HTTP integration tests boot a bare Medusa app (`integration-tests/app/medusa-config.ts`) that loads the plugin and the provider from the build with Redsys' public test key, so run `npm run build` first. They need a Postgres, so they run in CI (the Tests workflow, with a Postgres service) on every push and pull request; locally, run lint, typecheck and the unit tests. To run them locally anyway, point `DB_HOST`, `DB_PORT`, `DB_USERNAME` and `DB_PASSWORD` at a Postgres; each run creates and drops its own database.

To try it in a Medusa app while developing, run `npx medusa plugin:publish` here and `npx medusa plugin:add @topo-js/medusa-plugin-redsys` in the app, then `npm run dev` here to rebuild on change.

## Release

```bash
npm version minor        # or patch / major
git push --follow-tags   # the Release workflow publishes the tag to npm
```

The workflow publishes with npm [Trusted Publishing](https://docs.npmjs.com/trusted-publishers), no token: the package's settings on npmjs.com trust this repository and `release.yml`. The first version is published by hand (`npm publish --access public`).

## License

MIT
