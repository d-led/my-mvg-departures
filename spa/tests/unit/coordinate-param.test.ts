import { describe, it, expect } from "vitest";
import {
  parseCoordinatePair,
  parseCoordinateParam,
} from "../../src/utils/coordinate-param.js";

describe("coord query parameter", () => {
  it("reads the decimal pair Google Maps copies", () => {
    const parsed = parseCoordinateParam(
      "?coord=52.48755504398891, 13.323539264493913",
    );

    expect(parsed).toEqual({
      latitude: 52.48755504398891,
      longitude: 13.323539264493913,
    });
  });

  it("accepts a URL-encoded comma and no spaces", () => {
    expect(parseCoordinateParam("?coord=52.487555%2C13.323539")).toEqual({
      latitude: 52.487555,
      longitude: 13.323539,
    });
  });

  it("reads negative coordinates in the south and west", () => {
    expect(parseCoordinatePair("-33.8688, -70.6693")).toEqual({
      latitude: -33.8688,
      longitude: -70.6693,
    });
  });

  it("ignores a missing or malformed value", () => {
    expect(parseCoordinateParam("")).toBeNull();
    expect(parseCoordinateParam("?config=./config.example.toml")).toBeNull();
    expect(parseCoordinatePair("")).toBeNull();
    expect(parseCoordinatePair("52.487555")).toBeNull();
    expect(parseCoordinatePair("52.487555, 13.323539, 7")).toBeNull();
    expect(parseCoordinatePair("north, east")).toBeNull();
    expect(parseCoordinatePair(" , ")).toBeNull();
    expect(parseCoordinatePair("0x10, 13.323539")).toBeNull();
  });

  it("rejects coordinates outside the valid range", () => {
    expect(parseCoordinatePair("91, 13.323539")).toBeNull();
    expect(parseCoordinatePair("52.487555, 181")).toBeNull();
  });
});
