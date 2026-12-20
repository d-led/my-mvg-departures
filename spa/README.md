# MVG Departures SPA

Client-side Single Page Application for displaying MVG departures. Runs entirely in the browser without requiring a server apart from hosting the static assets.

**Try it online**: **[https://d-led.github.io/my-mvg-departures/](https://d-led.github.io/my-mvg-departures/)**

## Features

- **Client-side only**: No server required - runs entirely in the browser
- **Configurator**: Tree editor for routes, stops, direction filters and display settings, with drag-and-drop and keyboard reordering (gear icon in the status bar)
- **Transit providers**: MVG (Munich), VBB (Berlin/Brandenburg), VRR (NRW) and BVG stop search
- **LocalStorage caching**: Caches departures for offline viewing
- **Route switching**: Switch between different route configurations via URL paths
- **Config-compatible**: Route and stop tables work across the SPA, server and Inky versions

## Configuration

The SPA includes an interactive configuration UI, opened by clicking the gear icon in the status bar at the bottom of the page.

The dialog has a row of modes that scrolls sideways on a phone. **TOML Config** is text; the other modes are icon buttons with accessible names and hover tooltips:

- **TOML Config** (the default) - the raw configuration, for pasting an existing
  config or fixing something by hand. The toolbar copies, pastes, tweaks single
  values and opens a full-screen editor on a phone.
- **Add stops (wizard)** (plus and magic icons) - the step-by-step builder:
  search stops by name, pick their direction headings, and write them into a page.
- **Remove stops or routes** (× icon) - tick direction headings on the current
  route to drop them, or tick whole routes to delete them, then review and
  confirm.
- **Clean up configuration** (broom icon) - prepare the rewrite for configs
  written for the server version, then review it: **Apply clean-up** or
  **Cancel clean-up**.
- **Configurator** (settings icon) - the tree editor: **Defaults for every page**
  edits `[display]`, the **Next to me** row edits or restores `[[on_the_run]]`,
  and each route row opens its stops (showing their platform/stand identity).
  Drag a route or stop by its grip or label (or press Alt+Arrow on the grip) to
  reorder it; **Edit route** edits the route, opening a stop reveals its inline
  form for name, filter heading and settings, and **Add route** / **Add stop** add
  entries. Deletes ask for confirmation first.

Everything is an edit of the file: nothing is stored until **Save**, **Cancel**
asks before dropping unsaved edits, and applying an unchanged form changes
nothing at all.

**Where stops come from:** the wizard searches stops by name, lets you pick the
direction headings you want, and writes them into the chosen page.

### Agent instructions

The robot icon in the status bar opens a full-screen view of
[`agent-instructions.md`](https://d-led.github.io/my-mvg-departures/agent-instructions.md) —
the configuration format, every SPA option, the supported transit APIs and the
sample configs, written for an AI assistant. The dialog copies the markdown and
its served URL to the clipboard; the close button and **Escape** dismiss it. The
same file is served statically beside the app, so an agent can fetch the URL
directly.

Configuration is stored in browser localStorage and persists across sessions.

### The SPA's TOML shape

Everything is per user, so the file holds only what a browser renders:

```toml
# Settings every route inherits; a route's own [routes.display] wins
[display]
title = "Giesing Departures"
refresh_interval_seconds = 20

# CORS proxy for APIs without CORS headers (VRR, official BVG search)
[proxy]
url = "https://my-mvg-departures-cors-proxy.d-led.workers.dev"

# One screen per route; `path` is the URL fragment (/#/work)
[[routes]]
path = "/"

# Every stop is its own config; what it leaves out comes from [display]
[[routes.stops]]
station_id = "de:09162:1110"
station_name = "Giesing"
max_departures_per_stop = 6
show_ungrouped = true

[routes.stops.direction_mappings]
"->Stadtmitte" = ["U2 Messestadt", "U2 Feldmoching"]

# The "Next to me" screen, driven by the browser's location
[[on_the_run]]
radius_meters = 100
```

A stop can be narrowed to one rail platform or one bus/tram stand with
`platform_filter = 2` or `stop_position_filter = 2`. The filter runs before the
direction headings, so it also trims the ungrouped "rest" rows; several stop
blocks may point at the same `station_id` to sort the board by platform and
stand (see [`configs/berlin-berliner-strasse.toml`](configs/berlin-berliner-strasse.toml)).
Without a filter, `platform_filter_routes` keeps only the named lines; with one,
the named lines get the platform filter and the rest pass through.

A stop or the `[[on_the_run]]` page can hide whole transport types with
`exclude_transport_types = ["Express"]`; the VRR and VBB adapters report ICE,
IC and the other long-distance trains as `Express`.

`[display.word_replacements]` maps regular expressions (case-insensitive,
applied in order) to replacements for departure line and destination text
before direction headings are matched, and for the stop name in a header; the
Wuppertal sample uses it to remove the redundant word "Schwebebahn" so the
direction stays readable, and Berlin Alexanderplatz shortens its long nearby
stop names ("Alexanderplatz" -> "Alex"):

```toml
[display.word_replacements]
"\\s*Schwebebahn\\s*" = ""
```

There is no default stop list beside the routes, and no `[api]`, `[inky]` or `[server]`
table: those belong to the server versions and are ignored here. See
[`config.example.toml`](config.example.toml) for a complete example.

### Older configs

A config written for the server keeps loading:

- top-level `[[stops]]` are read as the route at `/`,
- `[api]`, `[inky]`, `[server]` and other server-only tables are ignored,
- `departures_per_page`, `page_rotation_seconds`, `pagination_enabled` and
  `banner_color` are not rendered by the SPA.

To get rid of them, open the config dialog and press the broom **Clean up** icon
(accessible name **Clean up configuration**): it prepares the rewrite, keeps your
comments, and says what it would remove. Nothing changes until you press
**Apply clean-up** — **Cancel clean-up** leaves the text as it was, and nothing
is saved either way until you press **Save**.

The "Next to me" page is one optional `[[on_the_run]]` table, so it is easy to lose
by accident. The dialog says whether the page is part of the config and offers
**Restore**, with working defaults; it never removes the page. Leave `use_adapters`
out (or set `use_adapters = ["auto"]`) and the position picks the API: Berlin and
Brandenburg read VBB, Bavaria reads MVG, anywhere else falls back to MVG. Name a
provider explicitly where the position cannot tell: `use_adapters = ["vrr"]` for
Wuppertal and the rest of NRW (VRR EFA, through the CORS proxy) and
`use_adapters = ["bvg"]` for the official BVG stop search in Berlin (also through
the proxy). `smart_sub_stops = true` splits a large nearby stop into its rail
platforms and bus stands; it is off unless enabled, and the demo samples set it
explicitly.

The config dialog's stop search and the wizard ask which API to search before a
stop name is typed, and write `api_provider` for VBB, BVG and VRR stops; MVG stays
the default and writes no line. The departure monitor and the map-link coordinate
lookup follow the same provider.

### Examples: six cities, nine samples

Every sample opens preconfigured on GitHub Pages from its raw file on `main`, so
each link loads the latest version. All samples include the **Next to me** page
with a 250 m radius.

| City      | Sample              | API | Open                                                                                                                                                                                            |
| --------- | ------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Munich    | Giesing             | MVG | [Open Giesing](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/config.example.toml)                                        |
| Munich    | Münchner Freiheit   | MVG | [Open Münchner Freiheit](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/muenchen-muenchner-freiheit.toml)         |
| Augsburg  | Augsburg Hbf        | MVG | [Open Augsburg Hbf](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/augsburg-hauptbahnhof.toml)                    |
| Nuremberg | Nürnberg Hbf        | MVG | [Open Nürnberg Hbf](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/nuernberg-hauptbahnhof.toml)                   |
| Erlangen  | Erlangen Hbf        | MVG | [Open Erlangen Hbf](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/erlangen-hauptbahnhof.toml)                    |
| Berlin    | Alexanderplatz      | VBB | [Open Berlin Alexanderplatz](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml)           |
| Berlin    | Berliner Straße     | VBB | [Open Berlin Berliner Straße](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-berliner-strasse.toml)        |
| Berlin    | Zoologischer Garten | VBB | [Open Berlin Zoologischer Garten](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-zoologischer-garten.toml) |
| Wuppertal | Hauptbahnhof        | VRR | [Open Wuppertal Hauptbahnhof](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/wuppertal-hauptbahnhof.toml)         |

Berlin stops read the VBB API, so they say `api_provider = "vbb"`; Wuppertal stops
read the VRR HAFAS EFA API through the CORS proxy, so they say `api_provider = "vrr"`;
Munich, Augsburg, Nuremberg and Erlangen use the default MVG API and need no line.
The dialog's **Example: MVG** button loads **Giesing** by default; its drop-down
offers the other city samples.

Wuppertal has no CORS header on its EFA API (`efa.vrr.de`), so the SPA calls it
through the proxy described below; the stop id is the EFA gid (`de:05124:11376` for
Wuppertal Hbf). The DB REST instance (`api_provider = "db"`) still answers `503` and
stays an unsupported provider.

### Sharing a config by link

`?config=<url>` loads a config from any absolute http(s) link, stores it and shows
it immediately:

```
https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml
```

Raw links are the useful ones - `raw.githubusercontent.com` serves plain text and
allows cross-origin reads. GitHub's file pages
(`github.com/<owner>/<repo>/blob/<ref>/<path>`) and gist pages also work: they are
translated to their raw URLs. Pasting a link into the config dialog does the same.

### "Next to me" at a fixed position

Add `coord=<latitude>,<longitude>` to the URL to pin the **Next to me** page to a
position instead of the browser's location. Use the decimal pair Google Maps copies
(`52.48755504398891, 13.323539264493913`); whitespace around the comma is accepted.
The pin overrides the browser position on every poll until the locator button
(**Update location**) is pressed, after which the page follows live GPS again.
Google Maps' Plus Codes (like `F8QF+2C Berlin`) are not parsed; copy the
latitude/longitude pair instead.

| City      | Sample              | Fixed GPS link                                                                                                                                                                                                                      |
| --------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Munich    | Giesing             | [Open Giesing fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/config.example.toml&coord=48.110861,11.595247#on-the-run)                                 |
| Munich    | Münchner Freiheit   | [Open Münchner Freiheit fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/muenchen-muenchner-freiheit.toml&coord=48.161962,11.586497#on-the-run)  |
| Augsburg  | Augsburg Hbf        | [Open Augsburg Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/augsburg-hauptbahnhof.toml&coord=48.365441,10.885569#on-the-run)             |
| Nuremberg | Nürnberg Hbf        | [Open Nürnberg Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/nuernberg-hauptbahnhof.toml&coord=49.445615,11.082992#on-the-run)            |
| Erlangen  | Erlangen Hbf        | [Open Erlangen Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/erlangen-hauptbahnhof.toml&coord=49.595542,11.000587#on-the-run)             |
| Berlin    | Alexanderplatz      | [Open Berlin Alexanderplatz fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml&coord=52.521508,13.411267#on-the-run)    |
| Berlin    | Berliner Straße     | [Open Berlin Berliner Straße fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-berliner-strasse.toml&coord=52.487044,13.331353#on-the-run) |
| Berlin    | Zoologischer Garten | [Open Berlin Zoo fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-zoologischer-garten.toml&coord=52.506919,13.332711#on-the-run)          |
| Wuppertal | Hauptbahnhof        | [Open Wuppertal Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/wuppertal-hauptbahnhof.toml&coord=51.255080,7.149323#on-the-run)            |

> **💡 Tip**: Use this SPA version to generate and test your TOML configuration, then copy the route and stop tables to the server-side or Inky versions for deployment!

For configuration details and patterns, see the main [README.md](../README.md#configuration).

## Development Setup

```bash
./scripts/setup.sh
```

Installs all Node.js dependencies.

## Development

```bash
./scripts/dev.sh
```

Starts the development server at `http://localhost:8000`; source changes rebuild
the served bundle.

## Building

```bash
./scripts/build.sh
```

Builds the production bundle to `dist/` directory.

## Testing

```bash
./scripts/test.sh
```

Runs:

- TypeScript type checking
- Svelte check (a11y + diagnostics)
- ESLint
- Prettier formatting (the script rewrites files)
- Unit tests

Quality gates:

```bash
npm run crap        # CRAP score per function, fails above 10
npm run duplicates  # jscpd copy/paste check, fails above 5% duplication
npm run mutation    # StrykerJS mutation testing (reports in reports/)
```

### End-to-end

The SPA is covered by Cypress specs that stub the transit APIs, so they run without network access:

```bash
cd spa && npm run dev      # serve the SPA on http://localhost:8000
npm run e2e:spa            # from the project root, runs cypress/e2e/spa/**
```

## Partial failures

Every refresh cycle retries a stop that fails, up to three attempts with a short pause between
them, so a hiccup does not blank a stop until the next interval. The budget is part of the route's
configuration:

```toml
[display]
fetch_retry_attempts = 3   # total tries per stop and cycle (1 = no retry)
fetch_retry_delay_ms = 500 # pause between those tries
```

Only when a cycle leaves nothing to show at all does the app announce the failing stops on top of
the departures area. While departures are on screen the failure stays out of the way: a stop whose
refresh failed keeps the departures it last had, greyed out rather than struck through (a
strikethrough means the departure was cancelled), and drops the ones that have already left. When
nothing is left to show, the stop reads "No data (refresh failed)". The status indicator turns
degraded, with the stop names and reasons in its tooltip.

## CORS proxy for APIs without CORS

Almost every API the SPA calls already sends `Access-Control-Allow-Origin: *` (MVG,
`v6.bvg.transport.rest`, VGN/VVO EFA), so they are called directly. Two useful ones do not send
CORS headers: the official BVG search API (`https://www.bvg.de/api/...`) and VRR's HAFAS EFA
(`https://efa.vrr.de/vrr/...`, Wuppertal/NRW). One free Cloudflare Worker fronts both under path
prefixes and adds the headers:

| Prefix | Upstream                 |
| ------ | ------------------------ |
| `/bvg` | `https://www.bvg.de`     |
| `/vrr` | `https://efa.vrr.de/vrr` |

A minimal Worker you can paste into the Cloudflare dashboard (the tested version, with
`ALLOWED_ORIGINS`/`ROUTES` environment variables, is `workers/cors-proxy/worker.mjs`):

```js
const ROUTES = {
  "/bvg": "https://www.bvg.de/",
  "/vrr": "https://efa.vrr.de/vrr/",
};
const ORIGINS = [
  "https://d-led.github.io",
  /^http:\/\/(localhost|127\.0\.0\.1):\d+$/,
];

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") ?? "";
    const allowed = ORIGINS.some((pattern) =>
      typeof pattern === "string" ? pattern === origin : pattern.test(origin),
    );
    const cors = allowed
      ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : {};
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    const url = new URL(request.url);
    const prefix = Object.keys(ROUTES).find((p) =>
      url.pathname.startsWith(`${p}/`),
    );
    if (!prefix) {
      return Response.json(
        { error: "Route not configured" },
        { status: 404, headers: cors },
      );
    }
    const target = new URL(
      url.pathname.slice(prefix.length) + url.search,
      ROUTES[prefix],
    );
    const upstream = await fetch(new Request(target, request));
    const headers = new Headers(upstream.headers);
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
```

Set `ALLOWED_ORIGINS` to your own origins (comma-separated; our deployment lists
`https://d-led.github.io/my-mvg-departures/` and any localhost port -- browsers send only the
origin, so the path is reduced to `https://d-led.github.io`) and optionally `ROUTES` as JSON for
extra fixed targets. Deploy from the repository root with `./scripts/deploy-cors-proxy.sh` (or
`cd workers/cors-proxy && npm install && npx cf deploy`, `npx wrangler deploy`, or paste the
snippet into the dashboard). Our deployed instance is
`https://my-mvg-departures-cors-proxy.d-led.workers.dev` (`/bvg/...` and `/vrr/...`); `OPTIONS`
is answered at the edge before any upstream call and cached by the browser for 24 hours. To use
your own deployment, set its base URL in the config:

```toml
[proxy]
url = "https://my-mvg-departures-cors-proxy.d-led.workers.dev"
```

## Architecture

Follows the same ports and adapters pattern as the Python version:

- **Domain Models**: `src/domain/models/` - Core data structures
- **Ports**: `src/domain/ports/` - Interfaces (DepartureRepository, DepartureCache, ConfigStorage)
- **Adapters**: `src/adapters/` - Implementations (MvgDepartureRepository, LocalStorageCache, etc.)
- **Services**: `src/application/services/` - Business logic (DepartureGroupingService, MultiStopPoller, OnTheRunPoller, PollLoop)

## Deployment

The `dist/` directory can be deployed to any static hosting service (GitHub Pages, Netlify, Vercel, etc.).

**GitHub Pages Example:**

This repository deploys the SPA to GitHub Pages automatically. The live version is available at:
**[https://d-led.github.io/my-mvg-departures/](https://d-led.github.io/my-mvg-departures/)**

To deploy your own:

1. Build the SPA: `cd spa && npm run build`
2. Configure GitHub Pages to serve from `spa/dist` directory
3. The SPA will be available at `https://YOUR_USERNAME.github.io/YOUR_REPO/`

For other static hosting services, simply upload the contents of `spa/dist/` to your hosting provider.
