import { describe, it, expect } from "vitest";
import { adapterForCoordinates } from "../../src/adapters/region-provider.js";

describe("adapterForCoordinates", () => {
  it("chooses VBB inside Brandenburg, Berlin included", () => {
    const cities: ReadonlyArray<readonly [string, number, number]> = [
      ["Berlin", 52.52, 13.405],
      ["Potsdam", 52.3917, 13.0644],
      ["Cottbus", 51.7527, 14.3345],
      ["Frankfurt (Oder)", 52.3367, 14.5471],
      ["Wittenberge", 52.9977, 11.75],
    ];

    for (const [, latitude, longitude] of cities) {
      expect(adapterForCoordinates(latitude, longitude)).toBe("vbb");
    }
  });

  it("chooses MVG inside Bavaria", () => {
    const cities: ReadonlyArray<readonly [string, number, number]> = [
      ["München", 48.1372, 11.5756],
      ["Augsburg", 48.3655, 10.8862],
      ["Nürnberg", 49.4456, 11.0829],
      ["Regensburg", 49.0118, 12.0996],
      ["Würzburg", 49.7913, 9.9295],
      ["Garmisch", 47.4917, 11.0955],
      ["Neu-Ulm", 48.3929, 10.0105],
    ];

    for (const [, latitude, longitude] of cities) {
      expect(adapterForCoordinates(latitude, longitude)).toBe("mvg");
    }
  });

  it("returns nothing outside both regions", () => {
    const cities: ReadonlyArray<readonly [string, number, number]> = [
      ["Leipzig", 51.3397, 12.3731],
      ["Dresden", 51.0504, 13.7373],
      ["Rostock", 54.0887, 12.1404],
      ["Ulm", 48.4011, 9.9876],
      ["Stuttgart", 48.784, 9.1817],
      ["Frankfurt am Main", 50.1109, 8.6821],
      ["Wien", 48.2082, 16.3738],
    ];

    for (const [, latitude, longitude] of cities) {
      expect(adapterForCoordinates(latitude, longitude)).toBeUndefined();
    }
  });
});
