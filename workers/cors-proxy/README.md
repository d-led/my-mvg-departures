# CORS proxy (Cloudflare Worker)

Adds `Access-Control-Allow-Origin` to APIs that do not send it, so the static
SPA can call them from the browser. This is the "almost for free" solution
discussed in <https://gist.github.com/d-led/c78f7cd9d9bd158248ddcd29f626f13c>.

Our deployed instance: <https://my-mvg-departures-cors-proxy.d-led.workers.dev>
(`/bvg/...` and `/vrr/...`).

Only no-CORS APIs are proxied. MVG, VBB (`v6.bvg.transport.rest`) and the
VGN/VVO EFA instances already send `Access-Control-Allow-Origin: *`, so the SPA
calls them directly; proxying them would only add a hop.

## What it fronts

| Prefix | Upstream | Why |
| --- | --- | --- |
| `/bvg` | `https://www.bvg.de` | the BVG search API (`byCoordinates`, `byName`, `services`) sends no CORS header |
| `/vrr` | `https://efa.vrr.de/vrr` | NRW / Wuppertal HAFAS EFA sends no CORS header |

A request to `<worker>/bvg/api/search/v1/locations/byCoordinates/de?latitude=…&longitude=…`
becomes `https://www.bvg.de/api/search/v1/locations/byCoordinates/de?latitude=…&longitude=…`
and gets CORS headers back. A request to `<worker>/vrr/XML_DM_REQUEST?…` becomes
`https://efa.vrr.de/vrr/XML_DM_REQUEST?…`. Only the fixed targets in the route
table are reachable - it is not an open proxy.

## Configuration

Everything a deployment needs is an environment variable, so every user can
deploy and configure their own copy:

| Variable | Meaning |
| --- | --- |
| `ALLOWED_ORIGINS` | comma-separated origins/patterns; `*` matches any. Defaults to `https://d-led.github.io/my-mvg-departures/,http://localhost:*,http://127.0.0.1:*,http://[::1]:*`. Browsers send only the origin, so a URL with a path is reduced to its origin before matching (`https://d-led.github.io/my-mvg-departures/` -> `https://d-led.github.io`) |
| `ROUTES` | optional JSON adding or overriding fixed routes, e.g. `{"myapi":{"target":"https://api.example.com","stripPrefix":true}}` |
| `BACKEND_API_KEY` | optional secret forwarded as `X-API-Key` (when an upstream needs one) |

```sh
# example: allow your own Pages origin and another API route
ALLOWED_ORIGINS="https://you.github.io,http://localhost:*" \
ROUTES='{"myapi":{"target":"https://api.example.com","stripPrefix":true}}' \
npx cf deploy
```

## Why Cloudflare Workers

- Free tier: 100,000 requests/day (about 3 million/month), no surprise billing.
- V8 isolates: cold start under 1-5 ms (no container boot); TLS pre-warming.
- `OPTIONS` preflights are answered at the edge (~1 ms) before any upstream call,
  with `Access-Control-Max-Age: 86400` so the browser caches them for 24 hours.
- Response bodies are streamed straight through (no buffering, no size cap).
- No cold-start penalty, and plain JavaScript is faster/simpler here than Wasm.

## Deploy

### Local script (cf, Cloudflare CLI)

```sh
./scripts/deploy-cors-proxy.sh            # test and deploy
./scripts/deploy-cors-proxy.sh --dry-run  # test and build without publishing
```

The script checks `cf auth whoami`, installs the worker dependencies when
needed, runs the worker tests and deploys. `cf` uses the login from
`cf auth login`; no Cloudflare deployment runs in CI.

### cf (Cloudflare CLI) by hand

```sh
cd workers/cors-proxy
npm install
npx cf deploy
```

`cloudflare.config.ts` holds the Worker name, entry point and the
`ALLOWED_ORIGINS` binding; `wrangler.toml` mirrors it for Wrangler users.

### Wrangler

```sh
cd workers/cors-proxy
npx wrangler deploy
```

### Dashboard (no tooling)

1. Cloudflare dashboard -> **Compute (Workers)** -> **Create** -> **Hello World**.
2. Replace the code with `worker.mjs`, click **Deploy**.
3. In the Worker's **Settings -> Variables and Secrets**, set `ALLOWED_ORIGINS`
   to your SPA's origin(s); use `*` for local testing. Optionally set `ROUTES`
   or `BACKEND_API_KEY`.

## Local tests

```sh
cd workers/cors-proxy
npm test
```
