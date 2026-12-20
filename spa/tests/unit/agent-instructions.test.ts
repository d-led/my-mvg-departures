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
/** The prose with markdown line wrapping collapsed, for phrase assertions. */
const prose = instructions.replace(/\s+/g, " ");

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

  it("tells an agent how to put a pre-configured page on an iOS or Android home screen", () => {
    expect(instructions).toContain("home-screen icon");
    expect(instructions).toContain("Add to Home Screen");
    expect(instructions).toContain("Open as Web App");
    expect(instructions).toContain("Add to home screen");
    expect(instructions).toContain("Install app");
    expect(instructions).toContain("Create shortcut");
  });

  it("explains that a home-screen icon keeps the pre-configured URL", () => {
    expect(prose).toContain("exact URL");
    expect(prose).toContain("keeps the query string and route fragment");
    expect(prose).toContain("start_url");
  });

  it("hints at the two ways to produce a hosted configuration", () => {
    expect(prose).toContain("GitHub gist");
    expect(prose).toContain("Ask an AI");
    expect(prose).toContain("Edit in the app");
    expect(prose).toContain("verify the departures render");
    expect(prose).toContain("pre-configure the app URL");
  });

  it("is self-contained for an agent that fetches it", () => {
    expect(prose).toContain(
      "https://d-led.github.io/my-mvg-departures/agent-instructions.md",
    );
    expect(prose).toContain(
      "https://d-led.github.io/my-mvg-departures/?config=<gist-link>",
    );
    expect(prose).toContain("https://gist.github.com/<user>/<gist-id>");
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
