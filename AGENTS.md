# AGENTS.md

`@topo-js/medusa-plugin-redsys`: Redsys payment provider for Medusa 2 (redirect to the Redsys payment page, notification route `POST /hooks/redsys` and the workflow that completes the cart), published to npm under the MIT licence.

## Payment flow

1. The storefront creates a payment session with `provider_id: "pp_redsys_<id>"` (or `pp_redsys-card_<id>`, `pp_redsys-bizum_<id>`, `pp_redsys-xpay_<id>`: subclasses in `src/providers/redsys/services` that set `DS_MERCHANT_PAYMETHODS` to `C`, `z`, `xpay`) and `data.return_url`; `initiatePayment` (`src/providers/redsys/service.ts`) signs a redirect form (new order number, `DS_MERCHANT_MERCHANTDATA` = session id) and stores it in the session data.
2. The storefront posts `data.form` to Redsys. Redsys posts the signed result to `POST /hooks/redsys` (`src/api/hooks/redsys/route.ts`) and sends the shopper to `return_url` with `redsys=ok|ko`.
3. `processRedsysNotificationWorkflow` checks the signature through the session's provider (`getWebhookActionAndData`), records the attempt in its `redsys_transaction` (`src/modules/redsys`, one per `Ds_Order`, no compensation so it survives a failure), checks the amount, saves the notification in the session, runs core `processPaymentWorkflow`, which completes the cart, and sets the order on the transaction. Hook: `redsysTransactionRecorded`.
4. `authorizePayment` trusts only that saved notification: valid signature, paid, same session, same amount. Transaction type 0 charges at once, so a paid session is `captured`.

Refunds are not sent to Redsys (`refundPayment` throws); they are issued from the Redsys portal.

The admin lists the transactions at `/app/redsys-transactions` (under Orders) and on the order page (widget), through `GET /admin/redsys-transactions`. The payment provider can't reach the plugin's module (providers get the payment module's container), so transactions are written only from the hook workflow.

## Commands

| Command                             | What                                                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`                     | `medusa plugin:build` into `.medusa/server` (the integration tests load this build)                                                          |
| `npm run dev`                       | `medusa plugin:develop`: rebuilds and pushes to the local registry for an app that ran `npx medusa plugin:add`                               |
| `npm run lint` / `npm run lint:fix` | ESLint with `@topo-js/eslint-config/medusa`                                                                                                  |
| `npm run typecheck`                 | `tsc --noEmit`                                                                                                                               |
| `npm run test:unit`                 | unit specs, `src/**/__tests__/**/*.unit.spec.ts`, no database                                                                                |
| `npm run test:integration:http`     | HTTP specs in `integration-tests/http`, against the bare app in `integration-tests/app` (needs Postgres via `DB_*`: runs in CI; build first) |
| `npx medusa plugin:db:generate`     | migrations after a model change                                                                                                              |

## Directory Structure

Same folders as Medusa's plugin starter (`npx create-medusa-app --plugin`). Each `src/` folder has a README with its naming rule; delete the README once the folder has code, but keep `src/admin` even when the plugin has no admin (`medusa plugin:build` fails without it).

| Path                | What                                                                     |
| ------------------- | ------------------------------------------------------------------------ |
| `src/links`         | module links                                                             |
| `src/api`           | admin and store routes, validators, middlewares                          |
| `src/workflows`     | workflows, steps and hooks, re-exported from `index.ts`                  |
| `src/subscribers`   | event subscribers                                                        |
| `src/jobs`          | scheduled jobs                                                           |
| `src/providers`     | module providers (payment, fulfillment, notification...)                 |
| `src/admin`         | admin routes, widgets, components, i18n                                  |
| `integration-tests` | bare test app (`app/medusa-config.ts`), auth helpers, HTTP specs         |
| `.github/workflows` | `tests.yml` (lint, typecheck, build, tests with Postgres), `release.yml` |

## Tests

- Unit: beside the code, `src/<folder>/__tests__/<file>.unit.spec.ts`. Pure logic (builders, mappers, validators) with no container.
- HTTP: `integration-tests/http/<resource>.spec.ts` with `medusaIntegrationTestRunner` and the headers from `integration-tests/helpers/auth.ts`. Register any hook a spec checks on the imported workflow file, not on the workflows index, so links are not defined twice (see the brand plugin's `brands.spec.ts`).
- Keep these locations; don't move tests elsewhere.
- Every create/update workflow hook gets an HTTP spec that sends `additional_data` and asserts the hook received it.

## Off-Limits

- `.medusa/` is build output; never edit it.
- Don't edit an existing migration; generate a new one.
- Don't push, tag or publish without the maintainer's go ahead.

## Release

`npm version <patch|minor|major> && git push --follow-tags`; `release.yml` publishes the tag with npm Trusted Publishing (no token). The first version of a new package is published by hand (`npm publish --access public`), then the package's npm settings trust this repository and `release.yml`.

## Medusa Naming and File Layout

Naming and file locations follow Medusa's own docs and the `@medusajs/medusa` / `@medusajs/dashboard` sources. Before inventing a name or a folder, find how Medusa does the same thing (docs, MCP server, or the package in `node_modules`) and copy it. `@topo-js/medusa-plugin-brand` is the reference implementation for every `@topo-js` plugin: when in doubt, copy what it does.

**Backend** (same layout as `node_modules/@medusajs/medusa/dist/api/admin/collections`):

| What               | Where / name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Module             | `src/modules/<name>/` with `models/`, `service.ts` (`MedusaService({ Model })`), `index.ts` exporting `<NAME>_MODULE`, `migrations/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Plugin tables      | prefix every plugin table with `topojs_` so it never clashes with a project's tables: `model.define({ name: "brand", tableName: "topojs_brand" }, …)` and `defineLink(…, { database: { table: "topojs_product_brand" } })`. Keep the entity name, id prefix (`brand_`), module name and URLs (`/admin/brands`) unprefixed, as Medusa's own plugins do                                                                                                                                                                                                                                                  |
| Link               | `src/links/<module-a>-<module-b>.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Workflow           | `src/workflows/<verb>-<resource>.ts` (`createBrandsWorkflow`), steps in `src/workflows/steps/<verb>-<resource>.ts` (`createBrandsStep`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| API route          | `src/api/<admin\|store>/<resource>/route.ts`, `[id]/route.ts`, plus `validators.ts`, `query-config.ts`, `middlewares.ts`, `helpers.ts` beside them                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Body validator     | `validators.ts`, named as in Medusa's [validation guide](https://docs.medusajs.com/learn/fundamentals/api-routes/validation): `<Method><Actor><Action><Resource>Schema` (`PostAdminCreateBrandSchema`), type `...SchemaType` (`PostAdminCreateBrandSchemaType`) for `MedusaRequest<...>`                                                                                                                                                                                                                                                                                                               |
| Query validator    | `Get<Actor><Resource>Schema` for one (`GetAdminBrandSchema`, `createSelectParams()`) and `Get<Actor><Resources>Schema` for lists (`GetStoreBrandsSchema`, `createFindParams()`), type with `SchemaType` suffix                                                                                                                                                                                                                                                                                                                                                                                         |
| Zod in the backend | `import { z } from "@medusajs/framework/zod"`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Extensibility      | every `@topo-js` plugin lets projects add fields without touching it, as core does for products: create and update body validators wrap a base schema with `WithAdditionalData` (`PostAdminCreateBrandSchema = WithAdditionalData(CreateBrandSchema)`), routes pass `additional_data` to the workflow, and each create/update workflow exposes a hook named `<resources><Past>` (`brandsCreated`, `brandsUpdated`) with `createHook(name, { <resources>, additional_data })` returned in `new WorkflowResponse(result, { hooks: [...] })`. List the hooks and an "Extend" example in the plugin README |

**Admin** (`src/admin/`, per the [admin components guides](https://docs.medusajs.com/resources/admin-components)):

| What               | Where / name                                                                                                                                                                                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI route           | `src/admin/routes/<resource>/page.tsx` with `defineRouteConfig`                                                                                                                                                                                                                                                |
| Detail page        | `src/admin/routes/<resource>/[id]/page.tsx` with `LayoutComposer` (`widgetsZonePrefix: "<resource>.details"`): `<Resource>GeneralSection` (`ActionMenu` with Edit/Delete), `MetadataSection`, `JsonViewSection`; plus `loader` and `handle.breadcrumb`                                                         |
| Route drawers      | parallel routes `[id]/@edit/page.tsx` (path `/<resource>/:id/edit`) and `[id]/@metadata/edit/page.tsx`, rendered with `RouteDrawer`; hooks that need `useRouteModal` go in a child of `RouteDrawer`                                                                                                            |
| Metadata           | every model has `metadata` (`model.json().nullable()`) and the detail page edits it like products do (`components/metadata-section.tsx`, `components/metadata-form.tsx`, validated with `metadataFormSchema`)                                                                                                  |
| Widget             | `src/admin/widgets/<zone-subject>.tsx` with `defineWidgetConfig`                                                                                                                                                                                                                                               |
| Forms              | `src/admin/components/create-<resource>-form.tsx` (`CreateBrandForm`, in a `FocusModal`) and `edit-<resource>-form.tsx` (`EditBrandForm`, in a `Drawer`)                                                                                                                                                       |
| Shared form fields | when create and edit share fields, put them, the `schema` and the value mappers in `src/admin/components/<resource>-form-fields.tsx` (`BrandFormFields`). Keep two forms, not one "upsert" form: Medusa opens create in a `FocusModal` and edit in a `Drawer`, with different hooks and often different fields |
| Form fields        | `Form` (`Form.Field`, `Form.Item`, `Form.Label optional tooltip`, `Form.Control`, `Form.Hint`, `Form.ErrorMessage`) and `HandleInput` from `@medusajs/dashboard/components`; never hand-roll labels, "(Optional)" or the handle's "/" prefix                                                                   |
| Form validation    | a Zod schema named `schema` (`import * as zod from "zod"`), `useForm<zod.infer<typeof schema>>` with `zodResolver(schema)`; reuse the helpers in `@medusajs/dashboard/lib` (`optionalInt`, `optionalFloat`, `metadataFormSchema`, `AddressSchema`, `EmailSchema`, `partialFormValidation`, `castNumber`)       |
| JS SDK             | `src/admin/lib/sdk.ts`                                                                                                                                                                                                                                                                                         |
| Data hooks         | `use<Verb><Resource>` like the dashboard's (`useBrands`, `useCreateBrand`, `useUpdateBrand`, `useDeleteBrand`)                                                                                                                                                                                                 |
| Translations       | `src/admin/i18n/index.ts` + `json/<lang>.json`, keys under a plugin prefix (`topojsBrand.*`)                                                                                                                                                                                                                   |
| Components         | `@medusajs/ui`, `@medusajs/icons` and `@medusajs/dashboard/components` before any custom markup                                                                                                                                                                                                                |

A plugin that imports `@medusajs/dashboard`, `react-hook-form`, `@hookform/resolvers` or `zod` in its admin lists them as `devDependencies` and `peerDependencies`, so the admin bundler leaves them external and the dashboard's own copies are used.
