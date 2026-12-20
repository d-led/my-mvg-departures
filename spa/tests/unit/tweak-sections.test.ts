import { describe, it, expect } from "vitest";
import {
  applyTweakSections,
  readTweakSections,
} from "../../src/utils/tweak-sections.js";

const CONFIG = `[display] # the look
title = "Home" # shown in the tab
refresh_interval_seconds=20

[[routes]]
path = "/"

[[routes.stops]]
station_id = 'de:09162:1110'
station_name = "Giesing" # station name
max_departures_per_stop = 4
`;

describe("the tweak form", () => {
  it("leaves the file exactly as it was when nothing is edited", () => {
    const sections = readTweakSections(CONFIG);

    expect(applyTweakSections(CONFIG, sections)).toBe(CONFIG);
  });

  it("writes back only the value the user changed", () => {
    const sections = readTweakSections(CONFIG);
    const title = sections
      .flatMap((section) => section.entries)
      .find((entry) => entry.key === "title");
    title!.value = "Neuer Titel";

    const result = applyTweakSections(CONFIG, sections);

    expect(result).toContain('title = "Neuer Titel"');
    expect(result).toContain("refresh_interval_seconds=20");
    expect(result).toContain('station_name = "Giesing" # station name');
    expect(result).toContain("# the look");
  });

  it("lists the keys of a section whose header carries a comment", () => {
    const sections = readTweakSections(CONFIG);

    expect(sections[0].heading).toBe("[display]");
    expect(sections[0].entries.map((entry) => entry.key)).toContain("title");
  });

  it("shows a single-quoted value without its quotes", () => {
    const sections = readTweakSections(CONFIG);
    const station = sections
      .flatMap((section) => section.entries)
      .find((entry) => entry.key === "station_id");

    expect(station?.value).toBe("de:09162:1110");
  });

  it("keeps a comment beside a quoted value out of the value", () => {
    const sections = readTweakSections(CONFIG);
    const name = sections
      .flatMap((section) => section.entries)
      .find((entry) => entry.key === "station_name");

    expect(name?.value).toBe("Giesing");
  });

  it("writes an edited single-quoted value as a quoted string", () => {
    const sections = readTweakSections(CONFIG);
    const station = sections
      .flatMap((section) => section.entries)
      .find((entry) => entry.key === "station_id");
    station!.value = "de:09162:9999";

    const result = applyTweakSections(CONFIG, sections);

    expect(result).toContain('station_id = "de:09162:9999"');
  });

  it("reads an array-of-tables header as its double brackets", () => {
    const sections = readTweakSections(CONFIG);

    expect(sections.map((section) => section.heading)).toContain("[[routes]]");
  });

  it("keeps a bracket inside a quoted header key out of the heading", () => {
    const sections = readTweakSections(`["a]b"]\nkey = 1\n`);

    expect(sections).toEqual([expect.objectContaining({ heading: '["a]b"]' })]);
  });

  it("ignores a bracketed line that is not a heading", () => {
    expect(readTweakSections("[display] trailing\nkey = 1\n")).toEqual([]);
    expect(readTweakSections("[display\nkey = 1\n")).toEqual([]);
  });
});
