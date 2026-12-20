import { describe, expect, it } from "vitest";
import {
  ConfigSchemaError,
  parseConfigToml,
} from "../../src/adapters/config/config-schema.js";

describe("config schema", () => {
  it("accepts a config that leaves display and stops out", () => {
    expect(parseConfigToml("")).toEqual({});
  });

  it("accepts display settings with word replacements", () => {
    const data = parseConfigToml(`
[display]
title = "Home"
fill_vertical_space = true
refresh_interval_seconds = 20

[display.word_replacements]
"\\\\s*Foo\\\\s*" = ""
`);
    expect(data.display).toMatchObject({
      title: "Home",
      fill_vertical_space: true,
    });
  });

  it("rejects a word replacement that is not a string", () => {
    expect(() =>
      parseConfigToml(`[display.word_replacements]\nFoo = 42\n`),
    ).toThrow(ConfigSchemaError);
  });

  it("accepts every stop filter shape", () => {
    const data = parseConfigToml(`
[[routes]]
path = "/"

[[routes.stops]]
station_id = "de:09162:1110"
station_name = "Giesing"
platform_filter = 2
stop_position_filter = "A"
show_ungrouped = true
max_departures_per_stop = 4
exclude_destinations = ["Pasing"]

[routes.stops.direction_mappings]
"->City" = ["U2 Messestadt"]
"->North" = "U6"
`);
    expect(data.routes).toHaveLength(1);
  });

  it("accepts a stop with no filters at all", () => {
    const data = parseConfigToml(`
[[stops]]
station_id = "de:09162:1110"
station_name = "Giesing"
`);
    expect(data.stops).toHaveLength(1);
  });

  it("rejects a stop filter that is neither a number nor a string", () => {
    expect(() =>
      parseConfigToml(`
[[stops]]
station_id = "de:09162:1110"
platform_filter = false
`),
    ).toThrow("platform_filter must be a string or a number");
  });

  it("rejects a stop field of the wrong shape", () => {
    expect(() => parseConfigToml(`[[stops]]\nstation_id = 42\n`)).toThrow(
      "station_id must be a string",
    );
    expect(() =>
      parseConfigToml(`[[stops]]\nmax_departures_per_stop = "many"\n`),
    ).toThrow("max_departures_per_stop must be a number");
    expect(() =>
      parseConfigToml(`[[stops]]\nshow_ungrouped = "yes"\n`),
    ).toThrow("show_ungrouped must be a boolean");
    expect(() =>
      parseConfigToml(`[[stops]]\nexclude_destinations = [1]\n`),
    ).toThrow("exclude_destinations must be a list of strings");
    expect(() =>
      parseConfigToml(`[[stops]]\n[stops.direction_mappings]\n"->A" = [1]\n`),
    ).toThrow("direction_mappings.->A must be a string or a list of strings");
    expect(() => parseConfigToml(`[[stops]]\nstation_id = 1\n`)).toThrow(
      ConfigSchemaError,
    );
  });

  it("rejects a stop that is not a table", () => {
    expect(() => parseConfigToml(`stops = ["not a stop table"]`)).toThrow(
      "stops[0] must be a table",
    );
  });
});
