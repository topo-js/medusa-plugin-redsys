# admin

Admin extensions: UI routes in `routes/<resource>/page.tsx`, widgets in `widgets/<zone-subject>.tsx`, forms in `components/`, the JS SDK in `lib/sdk.ts`, translations in `i18n/`. `medusa plugin:build` fails without this folder, so keep it even when the plugin has no admin. See https://docs.medusajs.com/learn/fundamentals/admin
