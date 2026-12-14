# @topo-js/medusa-plugin-redsys

[Redsys](https://pagosonline.redsys.es) payment provider for [Medusa](https://medusajs.com) 2.23+. The shopper pays on the Redsys payment page (card, Bizum... whatever your terminal offers) and Redsys notifies Medusa, which completes the cart.

## Install

```bash
npm install @topo-js/medusa-plugin-redsys
```

Register the plugin (for its notification route, workflow, transaction log and admin pages) and the provider in the Payment Module:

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

Run the migrations, which create the plugin's `topojs_redsys_transaction` table:

```bash
npx medusa db:migrate
```

Then enable the Redsys providers you want in your regions (see [Payment methods](#payment-methods)).

## Payment methods

One registration gives four providers. Each one opens the Redsys payment page on a different method, through `DS_MERCHANT_PAYMETHODS`, so the checkout can show a button per method:

| Provider id (with `id: "redsys"`) | Redsys page shows                                                | `DS_MERCHANT_PAYMETHODS` |
| --------------------------------- | ---------------------------------------------------------------- | ------------------------ |
| `pp_redsys_redsys`                | every method the terminal has                                    | not sent                 |
| `pp_redsys-card_redsys`           | card only                                                        | `C`                      |
| `pp_redsys-bizum_redsys`          | Bizum only                                                       | `z`                      |
| `pp_redsys-xpay_redsys`           | Google Pay or Apple Pay, whichever the shopper's device supports | `xpay`                   |

Enable in each region only the methods your terminal has: your bank activates Bizum and Google Pay / Apple Pay on the terminal, and Redsys rejects a payment for a method the terminal lacks. Redsys has no value for Google Pay alone or Apple Pay alone on its payment page.

All of them share the options, the notification route, the [transaction log](#transactions) and the hook. Each transaction's `response.Ds_ProcessedPayMethod` says which method Redsys used.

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
3. **Notification.** Redsys posts the signed result to `POST /hooks/redsys`. `processRedsysNotificationWorkflow` checks the signature with the session's provider, records the attempt in its [transaction](#transactions), and, when it was paid for the session's amount, saves the notification in the session and runs Medusa's `processPaymentWorkflow`, which completes the cart.
4. **Return.** Redsys sends the shopper to `return_url` with `redsys=ok` or `redsys=ko`. On `ok`, the storefront completes the cart, or finds the order the notification already created.

The provider authorizes a session only from the saved notification: a valid signature, a successful response code, the same session and the same amount. Redsys charges the card at once (transaction type 0), so a paid session is captured on authorization.

Refunds are not sent to Redsys: `refundPayment` throws, so issue refunds from the Redsys portal.

> Redsys does not use Medusa's generic `/hooks/payment/:provider` route, which does not store the notification the provider authorizes from. The plugin points Redsys at `/hooks/redsys` (`DS_MERCHANT_MERCHANTURL`).

## Transactions

Every notification Redsys sends is recorded in a `redsys_transaction` (table `topojs_redsys_transaction`), one per Redsys order number (`Ds_Order`). A repeated notification, such as Redsys' own and the one the storefront forwards, updates the same row, and a late failed notification never overrides a paid one.

| Field                            | What                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `order_number`                   | `Ds_Order`, as shown in the Redsys portal                                               |
| `status`                         | `authorized` (`Ds_Response` 0000-0099) or `failed`                                      |
| `response_code`                  | `Ds_Response`: why an attempt failed, e.g. `9915` when the shopper cancelled on Redsys  |
| `amount`, `currency_code`        | what Redsys charged, in the currency's units                                            |
| `payment_session_id`, `cart_id`  | the session and cart the attempt paid for                                               |
| `order_id`                       | the order the cart became; `null` while a paid attempt has none                         |
| `error`                          | why a paid attempt has no order: a different amount, or the cart could not be completed |
| `authorisation_code`, `response` | `Ds_AuthorisationCode` and the decoded parameters of the last notification              |

A paid attempt without an order (`status: "authorized"`, `order_id: null`) needs a person: complete the cart or refund the payment from the Redsys portal. The server logs an error for it too.

Redsys only notifies attempts that end on its page: an attempt the shopper abandons there (closing the tab, or going back) has no row.

### Admin

- **Orders → Redsys payments** (`/app/redsys-transactions`): every attempt with its response code explained, filtered by paid, paid without order or not paid, and searchable by Redsys order number. Each row opens the attempt with the full Redsys response.
- **Order page**: a "Redsys payments" widget with the order's payment and the cart's earlier attempts.

### Admin API

| Route                                | What                                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/redsys-transactions`     | list; `q` (order number), `status`, `response_code`, `cart_id`, `payment_session_id`, `has_order`, `order_id` (the order's payment and its cart's attempts), `fields`, `limit`, `offset`, `order` |
| `GET /admin/redsys-transactions/:id` | one transaction, with `response`                                                                                                                                                                  |

`cart.*` and `order.*` can be requested through `fields` (read-only links).

## Storefront

With the [Next.js starter](https://github.com/medusajs/nextjs-starter-medusa), the checkout creates a session and posts its form to Redsys:

```ts
// src/lib/data/redsys.ts ("use server")
export async function startRedsysPayment(
  cart: HttpTypes.StoreCart,
  countryCode: string,
  providerId: string, // e.g. "pp_redsys-bizum_redsys"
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
    { provider_id: providerId, data: { return_url: returnUrl.href } },
    {},
    await getAuthHeaders(),
  );

  const session = payment_collection.payment_sessions?.find(
    (s) => s.provider_id === providerId,
  );

  return session!.data.form as { url: string; body: Record<string, string> };
}
```

```tsx
// the payment button (client component)
const { url, body } = await startRedsysPayment(cart, countryCode, providerId);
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

If the button shows a pending state while it redirects, unlock it when the browser restores the checkout from its back/forward cache. Otherwise a shopper who goes back from Redsys (or whose phone restores the tab) finds the button stuck and cannot pay again without reloading:

```tsx
useEffect(() => {
  const unlock = (event: PageTransitionEvent) => {
    if (event.persisted) setSubmitting(false);
  };

  window.addEventListener("pageshow", unlock);
  return () => window.removeEventListener("pageshow", unlock);
}, []);
```

The return route (`src/app/api/payment-return/route.ts`) sends the shopper back to the cart on `redsys=ko`, and places the order on `redsys=ok`. When the terminal appends the signed result to the URL OK and URL KO (`Ds_SignatureVersion`, `Ds_MerchantParameters`, `Ds_Signature`; "Enviar parámetros en las URLs" set to "SI"), forward it to `POST /hooks/redsys` first on both. On OK, this covers a late notification. On KO, it stores the Redsys response code of the failed attempt even when its notification does not arrive. Posting the same notification twice is safe.

Redsys can send the shopper to the URL OK before its notification arrives. The gap can be tens of seconds when the shopper approves the payment in their bank's app, and until then the cart cannot be completed. Don't report that as a failure, or shoppers pay again. Try once in the return route, then send the shopper to a page that keeps trying:

```ts
// src/app/api/payment-return/route.ts, on redsys=ok
try {
  await placeOrder(cartId); // redirects to the order confirmation once the order exists
} catch (error) {
  unstable_rethrow(error);
}

return NextResponse.redirect(
  `${origin}/checkout/processing?cart_id=${encodeURIComponent(cartId)}`,
);
```

```ts
// src/lib/data/redsys.ts ("use server"): false while the notification has not arrived
export async function completeRedsysOrder(cartId: string) {
  try {
    await placeOrder(cartId);
  } catch (error) {
    unstable_rethrow(error);
  }

  return false;
}
```

```tsx
// the processing page (client component): every 2 s for about a minute
useEffect(() => {
  let cancelled = false;

  (async () => {
    for (let i = 0; i < 30 && !cancelled; i++) {
      await completeRedsysOrder(cartId).catch(() => false);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }

    if (!cancelled) setTimedOut(true); // "your bank has not confirmed yet: don't pay again"
  })();

  return () => {
    cancelled = true;
  };
}, [cartId]);
```

The notification completes the cart even if the shopper has left the page, so the order is created either way.

On phones, the Redsys payment page can be lost when the shopper switches apps, for example to their bank's app or out of an in-app browser such as Instagram's or WhatsApp's. The browser then reloads the page and re-posts a form whose order number Redsys has already seen, which Redsys rejects. Paying again from the checkout works, because every attempt gets a new order number.

## Workflows

Exported from `@topo-js/medusa-plugin-redsys/workflows`:

| Workflow / step                     | What                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `processRedsysNotificationWorkflow` | input: `{ Ds_SignatureVersion, Ds_MerchantParameters, Ds_Signature }`; returns the paid session or null |
| `verifyRedsysNotificationStep`      | checks the signature and the amount; returns the session when it was paid                               |
| `saveRedsysNotificationStep`        | saves the notification in the payment session (restores the session's data on rollback)                 |
| `recordRedsysTransactionStep`       | records the notification in its `redsys_transaction` (kept on rollback, on purpose)                     |
| `setRedsysTransactionOrderStep`     | sets the order a paid cart became on its transaction, or why the cart could not be completed            |

### Hooks

| Hook                        | Workflow                            | Receives                                                               |
| --------------------------- | ----------------------------------- | ---------------------------------------------------------------------- |
| `redsysTransactionRecorded` | `processRedsysNotificationWorkflow` | `{ redsys_transaction }`, once recorded and, when paid, with its order |

### Extend

For example, to alert the team when a shopper paid but no order was created:

```ts
// src/workflows/hooks/redsys-transaction-recorded.ts
import { processRedsysNotificationWorkflow } from "@topo-js/medusa-plugin-redsys/workflows";

processRedsysNotificationWorkflow.hooks.redsysTransactionRecorded(
  async ({ redsys_transaction }, { container }) => {
    if (
      redsys_transaction.status === "authorized" &&
      !redsys_transaction.order_id
    ) {
      // e.g. send a notification to the team
    }
  },
);
```

## Testing payments

With `environment` other than `"production"`, pay with the [Redsys test cards](https://pagosonline.redsys.es/entornosPruebas.html).

## Development

```bash
npm install
npm run build                       # medusa plugin:build, into .medusa/server
npm run lint
npm run typecheck
npm run test:unit                   # the provider (form signing, notification checks) and the transaction builder
npm run test:integration:http       # CI; locally needs a Postgres and a build: cart → Redsys session → notification → order, transactions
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
