import { describe, expect, it } from "vitest";
import { generateHeaderColors } from "../../src/application/services/header-color-service.js";
import { generatePastelColorFromText } from "../../src/utils/color-from-hash.js";
import type { GroupedDepartures } from "../../src/domain/models/grouped-departures.js";

function group(overrides: Partial<GroupedDepartures> = {}): GroupedDepartures {
  return {
    directionName: "->City",
    stopName: "Giesing",
    stationId: "de:09162:1110",
    departures: [],
    ...overrides,
  };
}

describe("generateHeaderColors", () => {
  it("leaves the first group alone", () => {
    const first = group({ randomHeaderColors: true, headerColor: "#123456" });

    generateHeaderColors([first]);

    expect(first.headerColor).toBe("#123456");
  });

  it("colors a group that asks for random colors", () => {
    const first = group();
    const second = group({
      randomHeaderColors: true,
      headerBackgroundBrightness: 0.5,
      randomColorSalt: 7,
    });

    generateHeaderColors([first, second]);

    expect(second.headerColor).toBe(
      generatePastelColorFromText("Giesing → City", 0.5, 7),
    );
  });

  it("inherits the route's setting when the group leaves it open", () => {
    const first = group();
    const second = group({ randomHeaderColors: null });

    generateHeaderColors([first, second], {
      randomHeaderColors: true,
      headerBackgroundBrightness: 0.8,
    });

    expect(second.headerColor).toBe(
      generatePastelColorFromText("Giesing → City", 0.8, 0),
    );
  });

  it("clears a color when random colors are off", () => {
    const first = group();
    const second = group({ headerColor: "#abcdef" });

    generateHeaderColors([first, second], { randomHeaderColors: false });

    expect(second.headerColor).toBeUndefined();
  });

  it("falls back to the domain defaults without a route display", () => {
    const first = group();
    const second = group({ randomHeaderColors: true });

    generateHeaderColors([first, second]);

    expect(second.headerColor).toBe(
      generatePastelColorFromText("Giesing → City", 0.7, 0),
    );
  });
});
