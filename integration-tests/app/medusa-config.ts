import { defineConfig } from "@medusajs/framework/utils";

// A bare Medusa app that loads this plugin from its build in .medusa/server.
// medusaIntegrationTestRunner overrides the database settings.
module.exports = defineConfig({
  projectConfig: {
    http: {
      storeCors: "http://localhost:8000",
      adminCors: "http://localhost:9000",
      authCors: "http://localhost:8000,http://localhost:9000",
      jwtSecret: "test-jwt-secret",
      cookieSecret: "test-cookie-secret",
    },
  },
  admin: { disable: true },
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
              merchantCode: "999008881",
              terminal: "1",
              // Redsys' public test terminal key.
              secretKey: "sq7HjrUOBfKmC576ILgskD5srU870gJ7",
              backendUrl: "http://localhost:9000",
              storefrontUrl: "http://localhost:8000",
            },
          },
        ],
      },
    },
  ],
});
