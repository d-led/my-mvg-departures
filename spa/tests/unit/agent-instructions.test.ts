import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EXAMPLE_CONFIGS } from "../../src/utils/example-configs.js";
import { DISPLAY_FIELDS } from "../../src/utils/config-pages.js";
import { ON_THE_RUN_FIELDS } from "../../src/utils/on-the-run-section.js";

const spaDir = join(dirname(fileURLToPath(import.meta.url)), "../..");
const instructions = readFileSync(
  join(spaDir, "static/agent-instructions.md"),
  "utf8",
);

/** The stop keys the SPA reads from `[[routes.stops]]`. */
const STOP_KEYS = [
  "station_id",
  "station_name",
  "api_provider",
  "max_departures_per_stop",
  "max_departures_per_route",
  "max_departures_fetch",
  "fetch_max_minutes_in_advance",
  "departure_leeway_minutes",
  "max_hours_in_advance",
  "show_ungrouped",
  "ungrouped_title",
  "exclude_destinations",
  "exclude_transport_types",
  "platform_filter",
  "stop_position_filter",
  "platform_filter_routes",
  "random_header_colors",
  "random_color_salt",
  "header_background_brightness",
  "direction_mappings",
];

describe("the agent instructions served with the SPA", () => {
  it("tells an agent how to load a configuration into the app", () => {
    expect(instructions).toContain("?config=");
    expect(instructions).toContain("coord=");
    expect(instructions).toContain("on-the-run");
    expect(instructions).toContain("[display.word_replacements]");
    expect(instructions).toContain("[[on_the_run]]");
    expect(instructions).toContain("[proxy]");
  });

  it("documents every display setting the app reads", () => {
    for (const field of DISPLAY_FIELDS) {
      expect(instructions, `display key ${field.key}`).toContain(field.key);
    }
  });

  it("documents every stop setting the app reads", () => {
    for (const key of STOP_KEYS) {
      expect(instructions, `stop key ${key}`).toContain(key);
    }
  });

  it("documents every Next to me setting the app reads", () => {
    for (const field of ON_THE_RUN_FIELDS) {
      expect(instructions, `Next to me key ${field.key}`).toContain(field.key);
    }
  });

  it("links every shipped sample configuration to its raw file", () => {
    for (const example of EXAMPLE_CONFIGS) {
      const path = example.file.replace(/^\.\//, "");
      expect(instructions, `sample ${path}`).toContain(`spa/${path}`);
    }
  });

  it("names the supported providers and the unsupported one", () => {
    for (const provider of ["mvg", "vbb", "bvg", "vrr"]) {
      expect(instructions, `provider ${provider}`).toContain(`\`${provider}\``);
    }
    expect(instructions).toContain("`db`");
    expect(instructions).toContain("unsupported");
  });
});
