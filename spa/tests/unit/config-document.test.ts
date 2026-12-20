import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigSchemaError } from "../../src/adapters/config/config-schema.js";
import { ConfigParser } from "../../src/adapters/config/config-parser.js";
import { ConfigDocument } from "../../src/utils/config-document.js";
import { readConfigPages } from "../../src/utils/config-pages.js";

const spaDir = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SAMPLE = readFileSync(join(spaDir, "config.example.toml"), "utf8");

function routeWithoutDisplay(): { toml: string; pageIndex: number } {
  const pages = readConfigPages(SAMPLE);
  const pageIndex = pages.findIndex(
    (page) => !page.legacy && page.title === page.path,
  );
  if (pageIndex < 0) {
    throw new Error("The sample must have a route without a display table");
  }
  return { toml: SAMPLE, pageIndex };
}

describe("ConfigDocument", () => {
  it("rejects malformed TOML before any edit", () => {
    expect(() => ConfigDocument.parse("[[routes]\npath = ")).toThrow(
      ConfigSchemaError,
    );
  });

  it("rejects a value that does not fit the schema", () => {
    expect(() => ConfigDocument.parse(`[display]\ntitle = 42\n`)).toThrow(
      ConfigSchemaError,
    );
  });

  it("keeps the text valid when a route without a display table gets a title", () => {
    const { toml, pageIndex } = routeWithoutDisplay();
    const page = readConfigPages(toml)[pageIndex];

    const edited = ConfigDocument.parse(toml).updatePage(pageIndex, {
      path: page.path,
      title: "Renamed Route",
      stops: page.stops.map((stop) => ({
        label: stop.label,
        showUngrouped: stop.showUngrouped,
        directions: stop.directions,
      })),
    });

    expect(readConfigPages(edited.toml)[pageIndex].title).toBe("Renamed Route");
  });

  it("keeps the file valid when a stop moves", () => {
    const pages = readConfigPages(SAMPLE);
    const pageIndex = pages.findIndex(
      (page) => !page.legacy && page.stops.length > 1,
    );
    const before = pages[pageIndex].stops.map((stop) => stop.label);

    const edited = ConfigDocument.parse(SAMPLE).moveStop(pageIndex, 0, 1);

    const after = readConfigPages(edited.toml)[pageIndex].stops.map(
      (stop) => stop.label,
    );
    expect(after).toEqual([before[1], before[0], ...before.slice(2)]);
  });

  it("removes a selected route and leaves the rest valid", () => {
    const toml = `[[routes]]
path = "/"
[[routes.stops]]
station_id = "1"
station_name = "Home"
api_provider = "mvg"

[[routes]]
path = "/work"
[[routes.stops]]
station_id = "2"
station_name = "Work"
api_provider = "mvg"
`;

    const edited = ConfigDocument.parse(toml).removeRoutes(
      new Set(["route::/work"]),
    );

    expect(ConfigDocument.parse(edited.toml).deletableRoutes()).toEqual([
      { id: "route::/", label: "/", path: "/" },
    ]);
  });

  it("removes one direction heading and keeps the stop", () => {
    const toml = `[[routes]]
path = "/"
[[routes.stops]]
station_id = "1"
station_name = "Home"
api_provider = "mvg"

[[routes.stops]]
station_id = "2"
station_name = "Work"
api_provider = "mvg"
show_ungrouped = true
[routes.stops.direction_mappings]
"->A" = ["A"]
"->B" = ["B"]
`;
    const candidates = [
      {
        id: "2::direction::->A",
        stopId: "2",
        stopName: "Work",
        kind: "direction" as const,
        directionName: "->A",
        label: "Work → A",
      },
    ];

    const edited = ConfigDocument.parse(toml).removeRouteHeadings(
      "/",
      candidates,
      new Set(["2::direction::->A"]),
    );

    const route = new ConfigParser().parseToml(edited.toml).routes[0];
    expect(Object.keys(route.stops[1].directionMappings ?? {})).toEqual([
      "->B",
    ]);
  });

  it("adds a page and keeps a display edit valid", () => {
    const added = ConfigDocument.parse(SAMPLE).addPage({
      path: "/new",
      title: "New Page",
    });
    expect(
      readConfigPages(added.toml).some((page) => page.path === "/new"),
    ).toBe(true);

    const edited = added.updateDisplaySettings("global", {
      title: "Departures",
    });
    expect(() => ConfigDocument.parse(edited.toml)).not.toThrow();
  });
});
