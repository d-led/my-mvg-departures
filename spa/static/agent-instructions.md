# Agent instructions: configure my-mvg-departures

You are configuring **my-mvg-departures**, a client-side departure-board SPA. It
reads a TOML configuration from `localStorage` and calls public-transit APIs
directly from the browser. A configuration is per person: it lives in the
browser (or in a link you share), never on a server.

- App: <https://d-led.github.io/my-mvg-departures/>
- This file: <https://d-led.github.io/my-mvg-departures/agent-instructions.md>
- Samples: <https://github.com/d-led/my-mvg-departures/tree/main/spa/configs>

## How to configure and share a page

Produce the TOML in one of two ways, publish it as a GitHub gist so it has a
stable URL, then pre-configure the app URL with that gist link:

1. **Ask an AI** — give it this file and a description of the stop or journey.
   It writes the TOML below and publishes it as a GitHub gist (one `.toml` file;
   secret or public both work). Open the app with the gist link:
   `https://d-led.github.io/my-mvg-departures/?config=<gist-link>`.
2. **Edit in the app** — open the app, use the config dialog (gear icon in the
   status bar) to build the page (the Configurator and **Add Stops (wizard)**
   write the TOML for you, or edit the TOML directly), press **Save**, and
   verify the departures render. Copy the resulting TOML into a new GitHub gist,
   then open the app with that gist link in `?config=`.

`?config=` accepts an absolute http(s) URL serving raw TOML. A
`https://gist.github.com/<user>/<gist-id>` link (or its `Raw` URL) works
directly: gist and `github.com/.../blob/...` links are translated to raw URLs
automatically, and `raw.githubusercontent.com/...` is used as given. Opening the
link fetches the TOML and stores it in `localStorage`, so edits to the gist are
picked up on the next page load.

You can also load a configuration in the app's config dialog: open the gear
icon in the status bar, paste the TOML (or a share link) into the TOML editor,
and press **Save**. Saving parses the TOML; a syntax error keeps the dialog open
with the message.

Useful URL parameters:

- Route pages are URL fragments: `path = "/"` is the default page, `path = "/work"`
  is `/#/work`. `[[on_the_run]]` adds the **Next to me** page at `#on-the-run`.
- `coord=<latitude>,<longitude>` pins the Next to me page to a position (plain
  decimal pair; whitespace around the comma is allowed). Use it with
  `#on-the-run`, e.g.
  `https://d-led.github.io/my-mvg-departures/?config=<config-url>&coord=52.521508,13.411267#on-the-run`

The SPA reads only these tables: `[display]` (plus `[display.word_replacements]`),
`[proxy]`, `[[routes]]` (with `[routes.display]`, `[[routes.stops]]` and
`[routes.stops.direction_mappings]`) and `[[on_the_run]]`. Do **not** write
server-only tables (`[api]`, `[inky]`, `[server]`, ...) or the unused kiosk keys
`departures_per_page`, `page_rotation_seconds`, `pagination_enabled`,
`banner_color`. Top-level `[[stops]]` still load as the route at `/` for older
configs, but new configs must use `[[routes]]` + `[[routes.stops]]`.

## Add the pre-configured page as a home-screen icon (iOS / Android)

The SPA ships no web app manifest and no service worker, so a home-screen icon
saves the exact URL that was open in the browser: it keeps the query string and
route fragment (`?config=`, `&coord=`, `#on-the-run`, `#/work`). Adding the
icon is a user action on the phone, so give the pre-configured link and these
steps:

1. Open the pre-configured link in the phone's browser (for example
   `https://d-led.github.io/my-mvg-departures/?config=<gist-link>&coord=48.110861,11.595247#on-the-run`).
2. **iPhone / iPad (Safari):** tap **Share** → **Add to Home Screen**. On
   iOS 26 the **Open as Web App** toggle is on by default and opens the icon
   without Safari's address bar; turn it off to open it as a normal Safari tab.
   On iOS 18 and older a site without a manifest opens in a normal Safari tab.
   Name the icon after the stop and tap **Add**.
3. **Android (Chrome):** tap the menu (⋮) → **Add to home screen**, then pick
   **Install app** (standalone window, no address bar) or **Create shortcut**
   (a plain shortcut that opens the Chrome tab). Name it and confirm.

The icon is the page's favicon (there is no `apple-touch-icon`). Because the URL
is saved verbatim, one icon opens one stop or route; add another icon for a
second stop or for the Next to me page. Never add a `manifest.json` with a fixed
`start_url`: both platforms would then discard the query string and hash and
launch that `start_url` instead of the pre-configured page.

## Minimal configuration

```toml
[display]
title = "Giesing Departures"
refresh_interval_seconds = 20
fill_vertical_space = true
font_scaling_factor_when_filling = 0.92
random_header_colors = true
header_background_brightness = 1.0

[[routes]]
path = "/"

[[routes.stops]]
station_id = "de:09162:1110"
station_name = "Giesing"
max_departures_per_stop = 4
max_departures_per_route = 1
show_ungrouped = true
ungrouped_title = "Other"

[routes.stops.direction_mappings]
"->Stadt" = ["18 Gondrellplatz"]
"->Ostbahnhof" = ["54 Münchner Freiheit"]
```

## `[display]` — defaults every route inherits

A route's `[routes.display]` overrides any key for that route only.

| Key                                | Default            | Meaning                                                                                               |
| ---------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------- |
| `title`                            | app name           | Page title and route label in the route selector.                                                     |
| `theme`                            | `"auto"`           | `"light"`, `"dark"` or `"auto"` (follows the system).                                                 |
| `refresh_interval_seconds`         | `20`               | Seconds between refresh cycles. A route may set `refresh_interval_seconds` at `[[routes]]` level too. |
| `time_format_toggle_seconds`       | `0`                | Seconds the relative time stays visible before switching to absolute; `0` = relative only.            |
| `fetch_retry_attempts`             | `3`                | Total tries per stop and cycle (`1` = no retry).                                                      |
| `fetch_retry_delay_ms`             | `500`              | Pause between those tries, in milliseconds.                                                           |
| `fill_vertical_space`              | `false`            | Scale the board to fill the screen height (wall displays); disable on phones.                         |
| `font_scaling_factor_when_filling` | `1.0`              | Damping factor for the font scaling when filling (`0.92` is used by the samples).                     |
| `random_header_colors`             | `false`            | Pastel header colours derived from the header text.                                                   |
| `header_background_brightness`     | `0.7`              | Brightness of the header background (samples use `1.0`).                                              |
| `split_show_delay`                 | `false`            | `true` shows the planned time plus a separate `+Nm` delay; `false` shows the expected time.           |
| `route_icon_display`               | `"icon_with_text"` | `"icon_with_text"`, `"badge"` or `"none"`.                                                            |
| `font_size_route_number`           | `"4rem"`           | Line number size.                                                                                     |
| `font_size_destination`            | `"4rem"`           | Destination size.                                                                                     |
| `font_size_platform`               | `"2.5rem"`         | Platform size.                                                                                        |
| `font_size_time`                   | `"4rem"`           | Departure time size.                                                                                  |
| `font_size_stop_header`            | `"3rem"`           | Stop header size.                                                                                     |
| `font_size_direction_header`       | `"2.5rem"`         | Direction heading size.                                                                               |
| `font_size_status_header`          | `"1.875rem"`       | Header status/time size.                                                                              |
| `font_size_pagination_indicator`   | `"2rem"`           | Pagination indicator size.                                                                            |
| `font_size_countdown_text`         | `"1.8rem"`         | Countdown text size.                                                                                  |
| `font_size_delay_amount`           | `"2rem"`           | Delay amount size.                                                                                    |
| `font_size_no_departures`          | `"2.5rem"`         | "No departures" text size.                                                                            |

Font size values are typed strings such as `"4rem"`.

### `[display.word_replacements]`

Regex → replacement pairs. Matching is case-insensitive and applied in order to
each departure's line and destination before direction headings are matched,
and to the stop name in a header. Escape backslashes for TOML (`"\\s*"`).

```toml
[display.word_replacements]
"Alexanderplatz" = "Alex"
"\\s*Schwebebahn\\s*" = ""
"Wuppertal\\s*" = "W-"
```

## `[proxy]`

CORS proxy for APIs that send no CORS headers (VRR and the official BVG stop
search). The default is the shared worker
`https://my-mvg-departures-cors-proxy.d-led.workers.dev`; set your own only if
you deploy one.

```toml
[proxy]
url = "https://my-mvg-departures-cors-proxy.d-led.workers.dev"
```

## `[[routes]]` — one screen per route

| Key                        | Default              | Meaning                                                          |
| -------------------------- | -------------------- | ---------------------------------------------------------------- |
| `path`                     | `"/"`                | URL fragment for the route (`"/"` is the default page).          |
| `refresh_interval_seconds` | from `[display]`     | Optional route-level refresh interval.                           |
| `[routes.display]`         | inherits `[display]` | Any `[display]` key, overriding the global value for this route. |

### `[[routes.stops]]` — stops on a route

| Key                            | Default   | Meaning                                                                                                                                                   |
| ------------------------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `station_id`                   | required  | Stop id from the provider (see **Providers and stop ids**).                                                                                               |
| `station_name`                 | required  | Display name; may be shown in headers.                                                                                                                    |
| `api_provider`                 | `"mvg"`   | `"mvg"`, `"vbb"`, `"bvg"` or `"vrr"`; `"db"` is unsupported.                                                                                              |
| `max_departures_per_stop`      | `20`      | Rows shown in one direction group (and in the ungrouped group); `0` = unlimited.                                                                          |
| `max_departures_per_route`     | `2`       | Rows one line may show inside a group; `0` = unlimited.                                                                                                   |
| `max_departures_fetch`         | `50`      | How many departures to request from the API.                                                                                                              |
| `fetch_max_minutes_in_advance` | `120`     | Fetch window in minutes.                                                                                                                                  |
| `departure_leeway_minutes`     | `0`       | Hide departures leaving sooner than this many minutes from now.                                                                                           |
| `max_hours_in_advance`         | unset     | Keep only departures within this many hours; the fetch limit and window grow to cover it.                                                                 |
| `show_ungrouped`               | `false`   | Show departures that match no direction heading.                                                                                                          |
| `ungrouped_title`              | `"Other"` | Heading for the unmatched departures.                                                                                                                     |
| `exclude_destinations`         | `[]`      | Substring patterns; matching departures are dropped (same text as direction patterns).                                                                    |
| `exclude_transport_types`      | `[]`      | Exact transport-type names to hide, case-insensitive, e.g. `["Express"]`.                                                                                 |
| `platform_filter`              | unset     | Keep only departures on this exact platform (number or string). Runs before grouping, including the ungrouped group.                                      |
| `stop_position_filter`         | unset     | Keep only departures on this exact bus/tram stand number. Runs before grouping.                                                                           |
| `platform_filter_routes`       | `[]`      | Line names. Without `platform_filter` it keeps only these lines; with `platform_filter`, these lines get the platform filter and all others pass through. |
| `random_header_colors`         | inherits  | Boolean override for this stop.                                                                                                                           |
| `random_color_salt`            | inherits  | Integer seed for the pastel colour choice.                                                                                                                |
| `header_background_brightness` | inherits  | Brightness override for this stop.                                                                                                                        |

### `[routes.stops.direction_mappings]`

Headings map to pattern lists. A departure matches a heading when any pattern
appears as a case-insensitive substring of
`"<transportType> <line> <destination>"` (joined parts, NFC-normalised). The
first matching heading in the table wins, so order matters. Unmatched
departures go to the ungrouped group when `show_ungrouped = true`.

```toml
[routes.stops.direction_mappings]
"->Königsbrunn" = ["Tram 3"]
"->Züge" = ["Bahn", "S-Bahn", "Regional", "Express"]
```

Transport types reported by the adapters:

- MVG: `U-Bahn`, `S-Bahn`, `Bus`, `Tram`, `Bahn`, `Regionalbus`
- VBB (and BVG ids): `U-Bahn`, `S-Bahn`, `Bus`, `Tram`, `Ferry`, `Regional`, `Express`
- VRR: `U-Bahn`, `S-Bahn`, `Bus`, `Tram`, `Regional`, `Bahn`, `Express`

**Split a big stop by platform or stand:** repeat the same station in several
`[[routes.stops]]` blocks with `platform_filter` and/or `stop_position_filter`
(the blocks are shown in file order). On VRR, railway platforms and bus stands
share the `platform` field, so use `exclude_transport_types` to keep each group
clean (see `configs/wuppertal-hauptbahnhof.toml`).

## `[[on_the_run]]` — the "Next to me" page

Adding this optional table creates the **Next to me** page at `#on-the-run`.
Its route is titled `Departures within <radius>m`, keeps the global `[display]`
settings (theme, fonts, `fill_vertical_space`, `word_replacements`),
and uses `refresh_interval_seconds` from this table as its refresh/location
cycle. It has no `[[routes.stops]]`: each poll finds the stops around the
position and reads their departures from the chosen API. Each nearby stop is
one group headed by the stop name (plus its distance), not by direction
headings.

| Key                             | Default    | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `radius_meters`                 | `50`       | Keep nearby stops within this distance in metres; `0` disables the limit and keeps everything the nearby lookup returns. Samples use `250`. Nearby stops are de-duplicated by id and sorted nearest first.                                                                                                                                                                                                                                                                                                        |
| `max_departures_per_stop`       | `8`        | Rows per nearby stop (each stop is one group; there are no direction headings).                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `max_departures_per_route`      | `2`        | Rows per line inside a stop.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `refresh_interval_seconds`      | `20`       | Cycle and location interval; `update_location_interval_seconds` is accepted as an alias. `[display] refresh_interval_seconds` does not override this.                                                                                                                                                                                                                                                                                                                                                             |
| `update_location_on_every_poll` | `true`     | Fetch the browser position on every cycle. `false` keeps the first position and only asks again on a forced refresh (tab visible again / **Update location** button).                                                                                                                                                                                                                                                                                                                                             |
| `use_precise_location`          | `true`     | Pass `enableHighAccuracy` to the browser geolocation API.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `smart_sub_stops`               | `false`    | Split a big nearby stop into its rail platforms and bus/tram stands (more below). Needs more than one sub-stop.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `exclude_transport_types`       | `[]`       | Exact transport-type names to hide (case-insensitive), e.g. `["Express"]`. Applied to the departures before duplicates and sub-stops are derived, so a platform with only excluded types disappears.                                                                                                                                                                                                                                                                                                              |
| `random_header_colors`          | unset      | Boolean override for the page's headers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `use_adapters`                  | `["auto"]` | Which API finds the stops and answers for their departures: `"mvg"`, `"vbb"`, `"bvg"` or `"vrr"`. One adapter is chosen per poll — `"auto"` (or an empty list) takes the position's region when it is Brandenburg/Berlin (VBB) or Bavaria (MVG), otherwise the first named adapter wins, and with none MVG is the fallback. `"bvg"` and `"vrr"` need `[proxy]`. Name a provider explicitly where the position cannot tell: `["vrr"]` in Wuppertal/NRW, `["vbb"]` in Berlin/Brandenburg if you want to be certain. |

### How the "Next to me" page behaves

- **One adapter, one API.** The chosen adapter finds the nearby stops and the
  same adapter answers their departures; a stop id from one API means nothing to
  another. Recognised nearby finders: `mvg`, `vbb`, `bvg`, `vrr`; an unknown
  name gives an unsupported-provider message.
- **Location.** Unless pinned, the page asks the browser geolocation
  (`enableHighAccuracy = use_precise_location`, 15 s timeout, `maximumAge` =
  the cycle interval). A failed position or nearby lookup stops that cycle and
  says why on the empty screen. `?coord=lat,lon` pins a position; the status
  line says `Fixed location: …` and the locator **Update location** button
  clears the pin and returns to live GPS.
- **Stop headers carry the distance.** Each nearby stop is shown as
  `<name> (45 m)`; a sub-stop is `<name> (Platform 2, 45 m)`.
- **Duplicate nearby stops (VBB/BVG only).** VBB and the official BVG search
  often answer several aliases of one station with the same departure set; a
  later, farther stop whose departures have the same
  `(transportType, line, destination, stopPointGlobalId)` set is folded away.
  MVG and VRR return one entry per physical stop, so every nearby stop stays.
- **`smart_sub_stops`** (off by default, splits only when there is more than
  one sub-stop):
  - MVG departures are grouped by `stopPointGlobalId` into stop points; labels
    are `Platform N` / `<type> stand N` or the stop-point number, disambiguated
    to `U-Pl. N` / `S-Pl. N` / `<type> platform N` when two labels collide. Any
    departure without a stop point stays in a `<stop> (rest, 45 m)` group,
    which is omitted when empty. If a configured `[[routes.stops]]` block names
    the same stop point with an `ungrouped_title` (or a first direction
    heading), that title is reused for the sub-stop header.
  - VBB/VRR departures are grouped by platform/stand with the mode in the key,
    so a U-Bahn platform 1 and an S-Bahn platform 1 stay separate. Order:
    U-Bahn, S-Bahn, other rail, tram, bus/Regionalbus, ferry; colliding labels
    use the short `U-Pl. N` / `S-Pl. N` form. Departures without a platform
    stay in the `rest` group.
- **Exclusions come first.** `exclude_transport_types` removes departures before
  duplicate folding and sub-stop derivation.
- **Stale data.** A stop whose refresh fails keeps its last departures
  (greyed) and a stop that never answered shows `No departures` / `No data
(refresh failed)`; the status indicator turns degraded/error.

## Providers and stop ids

Never invent a stop id; find it with the provider's search first.

| `api_provider`  | API                                                            | Area                                                    | Stop id example                                   | Find a stop                                               |
| --------------- | -------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| `mvg` (default) | `https://www.mvg.de/api/bgw-pt/v3`                             | Bavaria/Austria (Munich, Augsburg, Nuremberg, Erlangen) | `de:09162:1110` or stop point `de:09162:1110:4:4` | `https://www.mvg.de/api/bgw-pt/v3/locations?query=<name>` |
| `vbb`           | `https://v6.bvg.transport.rest`                                | Berlin/Brandenburg                                      | IBNR `900100003`                                  | `https://v6.bvg.transport.rest/locations?query=<name>`    |
| `bvg`           | official BVG search via `[proxy]`; departures read through VBB | Berlin                                                  | IBNR `900100003`                                  | in the app's stop search (BVG option)                     |
| `vrr`           | VRR HAFAS EFA via `[proxy]`                                    | Wuppertal/NRW                                           | gid `de:05124:11376`                              | in the app's stop search (VRR option)                     |
| `db`            | unsupported (answers 503)                                      | —                                                       | —                                                 | do not use                                                |

## Sample configurations

Copy the shape of the closest sample; every sample opens preconfigured from its
raw URL on `main` with a 250 m Next to me page.

| Sample                                                                                                                                                    | City / stop                 | API | What it demonstrates                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`config.example.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/config.example.toml)                                           | Munich, Giesing             | MVG | Direction headings, `exclude_destinations`, `max_hours_in_advance`, several stop blocks for one station, a second route at `/work`, `[[on_the_run]]`, `[proxy]`. |
| [`configs/muenchen-muenchner-freiheit.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/muenchen-muenchner-freiheit.toml) | Munich, Münchner Freiheit   | MVG | U-Bahn and bus/tram direction mappings.                                                                                                                          |
| [`configs/augsburg-hauptbahnhof.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/augsburg-hauptbahnhof.toml)             | Augsburg Hbf                | MVG | Tram/bus/train direction headings.                                                                                                                               |
| [`configs/nuernberg-hauptbahnhof.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/nuernberg-hauptbahnhof.toml)           | Nürnberg Hbf                | MVG | U-Bahn, tram, bus and train groups.                                                                                                                              |
| [`configs/erlangen-hauptbahnhof.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/erlangen-hauptbahnhof.toml)             | Erlangen Hbf                | MVG | Bus-heading groupings and trains.                                                                                                                                |
| [`configs/berlin-alexanderplatz.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml)             | Berlin, Alexanderplatz      | VBB | `platform_filter` 1–4, `stop_position_filter` 15/16, `exclude_transport_types`, `[display.word_replacements]`.                                                   |
| [`configs/berlin-berliner-strasse.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-berliner-strasse.toml)         | Berlin, Berliner Str.       | VBB | U-Bahn platforms and bus stands as separate stop blocks.                                                                                                         |
| [`configs/berlin-zoologischer-garten.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-zoologischer-garten.toml)   | Berlin, Zoologischer Garten | VBB | Grouping by transport type.                                                                                                                                      |
| [`configs/wuppertal-hauptbahnhof.toml`](https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/wuppertal-hauptbahnhof.toml)           | Wuppertal Hbf               | VRR | `[proxy]`, `word_replacements` for Schwebebahn/Wuppertal, platform/bus-stand blocks with `exclude_transport_types`.                                              |

Open a sample directly with
`https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/<sample>`.

## Rules for producing a configuration

1. Use only the SPA tables and keys listed above; omit keys that keep their
   default. Do not write server-only tables.
2. Resolve every `station_id` with the provider's API (or the app's stop
   search); never guess ids.
3. Pick the provider by region: MVG for Bavaria/Austria, VBB for
   Berlin/Brandenburg, VRR for Wuppertal/NRW (needs `[proxy]`), never `db`. For
   an `[[on_the_run]]` page outside Bavaria/Berlin, set `use_adapters` to the
   provider explicitly (e.g. `["vrr"]`), because `["auto"]` falls back to MVG
   where it cannot recognise the region.
4. Keep boards readable: `max_departures_per_stop` of 2–4 and
   `max_departures_per_route` of 1–2 is the usual fit; use
   `fill_vertical_space = true`, `font_scaling_factor_when_filling = 0.92`,
   `random_header_colors = true` and `header_background_brightness = 1.0` for a
   phone- or wall-friendly sample look.
5. Direction headings are first-match substring patterns over
   `"<transportType> <line> <destination>"`. Name patterns with the line and a
   destination fragment (e.g. `"Tram 3"`, `"U6 Klinikum"`, `"S5 Aying"`). Set
   `show_ungrouped = true` with a sensible `ungrouped_title` when new or
   unmapped lines should stay visible; set `false` to hide leftovers.
6. Use repeated stop blocks for platforms/stands, and
   `exclude_transport_types` when rail and bus share a platform number.
7. Keep regexes in `[display.word_replacements]` minimal, case-insensitive and
   TOML-escaped (`"\\s+"`).
8. Validate by opening the config through `?config=` or saving it in the
   dialog, then check the departures render under the intended headings.
