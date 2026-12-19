# My MVG Departures - Customizable Departures Dashboards for Public Transport

A client-side departure board for public transport, running entirely in your
browser. Open the **[SPA](https://d-led.github.io/my-mvg-departures/)**, configure
stops, group departures by direction, and show a compact live board on a phone,
tablet or wall display.

- **Live SPA**: [d-led.github.io/my-mvg-departures](https://d-led.github.io/my-mvg-departures/)
- **Configuration wizard**: runs in the browser; edit TOML or use the dialog
- **Providers**: MVG (Munich), VBB (Berlin/Brandenburg), BVG search and VRR (NRW)
- **"Next to me"**: browser geolocation, with optional `?coord=lat,lon` pinning
- **Shareable configs**: `?config=<raw TOML URL>`
- **No backend**: static files, hosted on GitHub Pages

The repository also carries an older Python/PyView server and an Inky e-paper
version; see [docs/other-versions.md](docs/other-versions.md).

![Giesing departures screenshot](./docs/img/giesing-mobile.png) ![Wuppertal Hauptbahnhof departures screenshot](./docs/img/wuppertal-hbf-mobile.png) ![Berliner Straße departures within 250m screenshot](./docs/img/next-to-me-mobile.png)

## SPA features

- **Configuration UI and wizard**: search stops by name, pick directions, reorder
  pages, edit display settings and raw TOML in the browser; **Clean up** rewrites
  older server-style configs into the SPA shape.
- **Direction grouping and limits**: group departures into readable headings, cap
  rows per stop/route, hide excluded destinations or transport types, filter by
  platform or bus/tram stand, and clean up text with word replacements.
- **Nearby departures**: the **Next to me** page uses live geolocation and can
  split a large stop into platforms and stands. `?coord=lat,lon` pins it to a
  fixed position (the locator button returns to live GPS).
- **Provider support**: MVG, VBB, official BVG search and VRR (through the
  configurable CORS proxy). Stops from one station can be split into several
  route blocks with `platform_filter` / `stop_position_filter`.
- **Responsive presentation**: fill the viewport or scroll naturally, automatic
  font scaling, light/dark themes, pastel header colors and departure notices.
- **Shareable samples**: `?config=` loads a raw TOML file from GitHub or a gist.

For the full SPA configuration reference, see [spa/README.md](spa/README.md).

## Preconfigured city examples

Each link opens the SPA preconfigured from the sample's raw file on `main`, so it
always loads the latest version. Every sample includes the "Next to me" page with
a 250 m radius.

| City      | Sample              | API | Preconfigured app                                                                                                                                                                               |
| --------- | ------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Munich    | Giesing             | MVG | [Open Giesing](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/config.example.toml)                                        |
| Munich    | Münchner Freiheit   | MVG | [Open Münchner Freiheit](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/muenchen-muenchner-freiheit.toml)         |
| Augsburg  | Augsburg Hbf        | MVG | [Open Augsburg Hbf](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/augsburg-hauptbahnhof.toml)                    |
| Nuremberg | Nürnberg Hbf        | MVG | [Open Nürnberg Hbf](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/nuernberg-hauptbahnhof.toml)                   |
| Erlangen  | Erlangen Hbf        | MVG | [Open Erlangen Hbf](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/erlangen-hauptbahnhof.toml)                    |
| Berlin    | Alexanderplatz      | VBB | [Open Berlin Alexanderplatz](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml)           |
| Berlin    | Berliner Straße     | VBB | [Open Berlin Berliner Straße](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-berliner-strasse.toml)       |
| Berlin    | Zoologischer Garten | VBB | [Open Berlin Zoologischer Garten](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-zoologischer-garten.toml) |
| Wuppertal | Hauptbahnhof        | VRR | [Open Wuppertal Hauptbahnhof](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/wuppertal-hauptbahnhof.toml)         |

### "Next to me" at a fixed position

Each link opens the "Next to me" page pinned to that sample's stop:

| City      | Sample              | API | Fixed GPS link                                                                                                                                                                                                                                    |
| --------- | ------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Munich    | Giesing             | MVG | [Open Giesing fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/config.example.toml&coord=48.110861,11.595247#on-the-run)                                                    |
| Munich    | Münchner Freiheit   | MVG | [Open Münchner Freiheit fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/muenchen-muenchner-freiheit.toml&coord=48.161962,11.586497#on-the-run)                     |
| Augsburg  | Augsburg Hbf        | MVG | [Open Augsburg Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/augsburg-hauptbahnhof.toml&coord=48.365441,10.885569#on-the-run)                                 |
| Nuremberg | Nürnberg Hbf        | MVG | [Open Nürnberg Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/nuernberg-hauptbahnhof.toml&coord=49.445615,11.082992#on-the-run)                                 |
| Erlangen  | Erlangen Hbf        | MVG | [Open Erlangen Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/erlangen-hauptbahnhof.toml&coord=49.595542,11.000587#on-the-run)                                 |
| Berlin    | Alexanderplatz      | VBB | [Open Berlin Alexanderplatz fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml&coord=52.521508,13.411267#on-the-run)                        |
| Berlin    | Berliner Straße     | VBB | [Open Berlin Berliner Straße fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-berliner-strasse.toml&coord=52.487044,13.331353#on-the-run)                     |
| Berlin    | Zoologischer Garten | VBB | [Open Berlin Zoo fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-zoologischer-garten.toml&coord=52.506919,13.332711#on-the-run)                                 |
| Wuppertal | Hauptbahnhof        | VRR | [Open Wuppertal Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/wuppertal-hauptbahnhof.toml&coord=51.255080,7.149323#on-the-run)                                 |

Each link adds `coord=<latitude>,<longitude>` to the sample's `?config=` link,
replacing the browser's position until the locator button is pressed. Use the
decimal pair Google Maps copies (for example
`52.48755504398891, 13.323539264493913`); Plus Codes are not parsed.

## SPA configuration

The SPA reads four TOML tables:

- `[display]` — global defaults inherited by every route
- `[proxy]` — optional CORS proxy base URL for VRR / official BVG search
- `[[routes]]` — one screen per route; stops live in `[[routes.stops]]`
- `[[on_the_run]]` — the optional **Next to me** page

A minimal example:

```toml
[display]
title = "Giesing Departures"
refresh_interval_seconds = 20

[[routes]]
path = "/"

[[routes.stops]]
station_id = "de:09162:1110"
station_name = "Giesing"
max_departures_per_stop = 4
show_ungrouped = true
```

The in-browser config dialog edits this format directly and offers **Clean up**
for older server-style files. See [spa/README.md](spa/README.md) for filters, word
replacements, `[proxy]`, `[[on_the_run]]` and the city samples.

## Why This Dashboard?

### The Problem with Plain Departure Displays

Traditional departure displays show a simple list of upcoming departures from a single stop. While this works for basic information, it falls short when you need to make strategic decisions about your journey.

**Real-world scenario:** You're at home and need to get to work. You check multiple stops:

- Your local stop (e.g., "Giesing")
- A transfer stop (e.g., "Marienplatz")
- Your destination stop

A plain display shows you raw departure times from each stop, but your brain has to:

1. **Remember** departure times from multiple stops
2. **Calculate** transfer windows and connection possibilities
3. **Compare** different route options
4. **Decide** which combination minimizes waiting time

This mental calculation becomes overwhelming when you're dealing with:

- Multiple routes per stop
- Different directions (some going your way, some not)
- Transfer connections with tight windows
- Real-time delays that affect your strategy

### How This Dashboard Helps

**Direction Grouping for Quick Comprehension:**
Instead of scrolling through a long list of mixed destinations, departures are grouped by direction (e.g., "->Balanstr.", "->Klinikum"). This lets you instantly see:

- Which routes are going your way
- How many options you have in each direction
- The timing spread across your preferred routes

**Strategic Limiting:**
By limiting departures per route and per group, the dashboard shows you the **most relevant information** without cognitive overload:

- **`max_departures_per_route`**: Shows 1-2 departures per route, so you see the next immediate options without being overwhelmed by future departures of the same route
- **`max_departures_per_stop`**: Limits total departures per direction, focusing on the near-term decisions you need to make

This design philosophy recognizes that **you don't need to see every departure**—you need to see the departures that matter for your immediate decision-making. The limits ensure the information density matches your cognitive capacity for quick strategic planning.

**Result:** Instead of mental arithmetic across multiple stops, you can quickly scan grouped departures, identify your best options, and make confident decisions about when to leave and which route to take.

## Development

The SPA lives in [`spa/`](spa/README.md):

```bash
cd spa
npm install
npm run dev       # http://localhost:8000
./scripts/test.sh # typecheck, svelte-check, lint, prettier, Vitest
```

Browser tests use Cypress; see [spa/README.md](spa/README.md) for setup and test
commands. General development notes are in [docs/development.md](docs/development.md).
The Python/PyView and Inky versions are described in
[docs/other-versions.md](docs/other-versions.md).

## License

This project is licensed under the Mozilla Public License 2.0 (MPL-2.0). See `LICENSE` file for details.

## Disclaimer

This project is **not an official project from the Münchner Verkehrsgesellschaft (MVG)**. It uses the unofficial MVG API and is intended for **private, non-commercial, moderate use** only. Please refer to the [MVG imprint](https://www.mvg.de/impressum.html) for usage restrictions.

## Contributing

Contributions are welcome! This project follows **trunk-based development**:

- All development happens in short-lived feature branches
- Feature branches merge directly to `main`
- `main` is always in a deployable state

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for detailed contribution guidelines.

## Acknowledgments

- [mvg](https://github.com/mondbaron/mvg) - MVG API library
- [pyview](https://github.com/ogrodnek/pyview) - Python LiveView implementation
- [DaisyUI](https://daisyui.com/) - Component library
- [Heroicons](https://heroicons.com/) - MIT-licensed SVG icons used for connection status indicators

## Other versions

The repository also carries the older **Python/PyView server-side dashboard**
(Docker, Fly.io, init.d and iPad kiosk setup) and the **Inky e-paper display**
version for Raspberry Pi. Both share the TOML configuration format; their setup,
deployment and configuration notes are in
[docs/other-versions.md](docs/other-versions.md).

## Alternative

### VVO Departure Monitor

A superb go-to alternative is the [VVO Build your own departure monitor](https://www.vvo-online.de/en/timetable/timetable-for-developers/departure-monitor/index.cshtml), based
on the [HAFAS](https://gist.github.com/derhuerst/2b7ed83bfa5f115125a5) endpoint.

Online demo: [VVO Iframe Example](https://d-led.github.io/my-mvg-departures/vvo-iframe/ostbahnhof/index.html)
