# My MVG Departures - Customizable Departures Dashboards for Public Transport

A browser departure board for public transport. Configure stops, group departures
by direction, and show a compact live board on a phone, tablet or wall display.

**[Open the dashboard](https://d-led.github.io/my-mvg-departures/)**

![Giesing departures screenshot](./docs/img/giesing-mobile.png) ![Wuppertal Hauptbahnhof departures screenshot](./docs/img/wuppertal-hbf-mobile.png) ![Berliner Straße departures screenshot](./docs/img/berliner-strasse-mobile.png)

## Features

- **Live departures**: grouped by direction, with configurable row limits
- **Configurator**: tree editor for routes, stops, direction filters and display settings, with drag-and-drop and keyboard reordering
- **Providers**: MVG (Munich), VBB (Berlin/Brandenburg), BVG search and VRR (NRW)
- **"Next to me"**: live geolocation or a fixed `?coord=lat,lon` position, split by platform and stand
- **Shareable configs**: `?config=<url>`; every sample includes a **Next to me** page with a 250 m radius
- **Responsive display**: fills the screen or scrolls, with automatic font scaling and light/dark themes

See [spa/README.md](spa/README.md) for the full configuration reference.

## City examples

Each link opens the app with the sample config from `main`. Every sample includes
the "Next to me" page with a 250 m radius.

| City      | Sample              | API | Preconfigured app                                                                                                                                                                               |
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

### "Next to me" at a fixed position

Each link opens the "Next to me" page pinned to that sample's stop:

| City      | Sample              | API | Fixed GPS link                                                                                                                                                                                                                      |
| --------- | ------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Munich    | Giesing             | MVG | [Open Giesing fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/config.example.toml&coord=48.110861,11.595247#on-the-run)                                 |
| Munich    | Münchner Freiheit   | MVG | [Open Münchner Freiheit fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/muenchen-muenchner-freiheit.toml&coord=48.161962,11.586497#on-the-run)  |
| Augsburg  | Augsburg Hbf        | MVG | [Open Augsburg Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/augsburg-hauptbahnhof.toml&coord=48.365441,10.885569#on-the-run)             |
| Nuremberg | Nürnberg Hbf        | MVG | [Open Nürnberg Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/nuernberg-hauptbahnhof.toml&coord=49.445615,11.082992#on-the-run)            |
| Erlangen  | Erlangen Hbf        | MVG | [Open Erlangen Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/erlangen-hauptbahnhof.toml&coord=49.595542,11.000587#on-the-run)             |
| Berlin    | Alexanderplatz      | VBB | [Open Berlin Alexanderplatz fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-alexanderplatz.toml&coord=52.521508,13.411267#on-the-run)    |
| Berlin    | Berliner Straße     | VBB | [Open Berlin Berliner Straße fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-berliner-strasse.toml&coord=52.487044,13.331353#on-the-run) |
| Berlin    | Zoologischer Garten | VBB | [Open Berlin Zoo fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/berlin-zoologischer-garten.toml&coord=52.506919,13.332711#on-the-run)          |
| Wuppertal | Hauptbahnhof        | VRR | [Open Wuppertal Hbf fixed](https://d-led.github.io/my-mvg-departures/?config=https://raw.githubusercontent.com/d-led/my-mvg-departures/main/spa/configs/wuppertal-hauptbahnhof.toml&coord=51.255080,7.149323#on-the-run)            |

Add `coord=<lat>,<lon>` to pin the position until the locator button is pressed.
Use the decimal pair Google Maps copies; Plus Codes are not parsed.

## Configuration

The app reads four TOML tables (older server configs' top-level `[[stops]]`
are read as the route at `/`):

- `[display]` — global defaults inherited by every route
- `[proxy]` — optional proxy URL for VRR / official BVG search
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

The in-browser configurator and TOML editor edit this format directly and can
clean up older configs. See [spa/README.md](spa/README.md) for filters, word
replacements, `[proxy]`, `[[on_the_run]]` and the samples.

## Development

The web app lives in [`spa/`](spa/README.md):

```bash
cd spa
npm install
npm run dev       # http://localhost:8000
./scripts/test.sh # typecheck, svelte-check, lint, Prettier, Vitest
```

With the dev server running, regenerate the README screenshots with
`npm run screenshots` from the repository root.

Browser tests use Cypress; see [spa/README.md](spa/README.md). General notes are
in [docs/development.md](docs/development.md). The older Python/PyView server and
Inky e-paper versions are in [docs/other-versions.md](docs/other-versions.md).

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
- [Heroicons](https://heroicons.com/) - MIT-licensed SVG paths for the status indicators and agent-instructions icon
- [Uxwing](https://uxwing.com/) - SVG icons for the configuration menu and settings controls

## Alternative

### VVO Departure Monitor

A superb go-to alternative is the [VVO Build your own departure monitor](https://www.vvo-online.de/en/timetable/timetable-for-developers/departure-monitor/index.cshtml), based
on the [HAFAS](https://gist.github.com/derhuerst/2b7ed83bfa5f115125a5) endpoint.

Online demo: [VVO Iframe Example](https://d-led.github.io/my-mvg-departures/vvo-iframe/ostbahnhof/index.html)
