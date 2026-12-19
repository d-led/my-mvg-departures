# CORS proxy (Cloudflare Worker)

Adds `Access-Control-Allow-Origin` to APIs that do not send it, so the static
SPA can call them from the browser. This is the "almost for free" solution
discussed in <https://gist.github.com/d-led/c78f7cd9d9bd158248ddcd29f626f13c>.

## What it fronts

| Prefix | Upstream | Why |
| --- | --- | --- |
| `/bvg` | `https://www.bvg.de` | the BVG search API (`byCoordinates`, `byName`, `services`) sends no CORS header |

A request to `<worker>/bvg/api/search/v1/locations/byCoordinates/de?latitude=…&longitude=…`
becomes `https://www.bvg.de/api/search/v1/locations/byCoordinates/de?latitude=…&longitude=…`
and gets CORS headers back. Only the targets in `CONFIG.routes` are reachable -
it is not an open proxy. Add another fixed target there if needed (for example
`efa.vrr.de` for Wuppertal/VRR).

## Why Cloudflare Workers

- Free tier: 100,000 requests/day (about 3 million/month), no surprise billing.
- V8 isolates: cold start under 1-5 ms (no container boot); TLS pre-warming.
- `OPTIONS` preflights are answered at the edge (~1 ms) without touching the origin.
- Response bodies are streamed straight through (no buffering, no size cap).
- No cold-start penalty, and plain JavaScript is faster/simpler here than Wasm.

## Deploy

### Dashboard (no tooling)

1. Cloudflare dashboard -> **Compute (Workers)** -> **Create** -> **Hello World**.
2. Replace the code with `worker.mjs`, click **Deploy**.
3. In the Worker's **Settings -> Variables and Secrets**, set `ALLOWED_ORIGIN`
   to the SPA's origin (e.g. `https://d-led.github.io`); use `*` for local
   testing (`http://localhost:8000`). Optionally set `BACKEND_API_KEY` if an
   upstream ever needs an API key (it is sent as `X-API-Key`).

### Wrangler

```sh
cd workers/cors-proxy
npx wrangler deploy
```

## Local tests

```sh
node --test workers/cors-proxy/worker.test.mjs
```
