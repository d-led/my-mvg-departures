import { bindings, defineConfig } from "cf/config";

/**
 * One Worker in front of the no-CORS transport APIs (see worker.mjs).
 *
 * ALLOWED_ORIGINS is our GitHub Pages deployment plus any localhost port.
 * A browser only sends the origin (no path), so the worker reduces the Pages
 * URL to https://d-led.github.io before matching.
 * Add your own fixed targets with the ROUTES variable (JSON):
 *   ROUTES = '{"myapi":{"target":"https://api.example.com","stripPrefix":true}}'
 */
export default defineConfig({
  worker: {
    name: "my-mvg-departures-cors-proxy",
    compatibilityDate: "2026-12-19",
    entrypoint: "worker.mjs",
    env: {
      ALLOWED_ORIGINS: bindings.text(
        "https://d-led.github.io/my-mvg-departures/,http://localhost:*,http://127.0.0.1:*,http://[::1]:*",
      ),
    },
  },
});
