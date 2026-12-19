import { describe, it, expect, vi } from "vitest";
import {
  nearbySourceFor,
  nearbySourceResolver,
} from "../../src/adapters/on-the-run-nearby-source.js";
import { BvgStationRepository } from "../../src/adapters/bvg/bvg-station-repository.js";
import { MvgStationRepository } from "../../src/adapters/mvg/mvg-station-repository.js";
import { VbbStationRepository } from "../../src/adapters/vbb/vbb-station-repository.js";
import { VrrStationRepository } from "../../src/adapters/vrr/vrr-station-repository.js";

describe("nearbySourceFor", () => {
  it("stays in Munich when the config names no adapter", () => {
    const source = nearbySourceFor(undefined);

    expect(source.adapter).toBe("mvg");
    expect(source.repository).toBeInstanceOf(MvgStationRepository);
  });

  it("looks stops up in Berlin when the config asks for VBB", () => {
    const source = nearbySourceFor(["vbb"]);

    expect(source.adapter).toBe("vbb");
    expect(source.repository).toBeInstanceOf(VbbStationRepository);
  });

  it("takes the first configured adapter that can find stops", () => {
    expect(nearbySourceFor(["vbb", "mvg"]).adapter).toBe("vbb");
    expect(nearbySourceFor(["mvg", "vbb"]).adapter).toBe("mvg");
  });

  it("finds stops through the BVG search when the config asks for BVG", () => {
    const source = nearbySourceFor(["bvg"]);

    expect(source.adapter).toBe("bvg");
    expect(source.repository).toBeInstanceOf(BvgStationRepository);
  });

  it("finds stops in Wuppertal when the config asks for VRR", () => {
    const source = nearbySourceFor(["vrr"]);

    expect(source.adapter).toBe("vrr");
    expect(source.repository).toBeInstanceOf(VrrStationRepository);
  });

  it("says which adapters could have answered when none can", async () => {
    const source = nearbySourceFor(["db"]);

    await expect(
      source.repository.getNearbyStations(52.5, 13.4),
    ).rejects.toThrow(
      "on_the_run cannot find nearby stops with db; use one of mvg, vbb, bvg, vrr",
    );
  });

  it("picks VBB inside Brandenburg and MVG inside Bavaria when no adapter is named", () => {
    const berlin = { latitude: 52.52, longitude: 13.405 };
    const cottbus = { latitude: 51.7527, longitude: 14.3345 };
    const munich = { latitude: 48.1372, longitude: 11.5756 };
    const nuremberg = { latitude: 49.4456, longitude: 11.0829 };

    expect(nearbySourceFor(undefined, berlin).adapter).toBe("vbb");
    expect(nearbySourceFor([], cottbus).adapter).toBe("vbb");
    expect(nearbySourceFor(undefined, munich).adapter).toBe("mvg");
    expect(nearbySourceFor([], nuremberg).adapter).toBe("mvg");
  });

  it("accepts 'auto' as the same position-based choice", () => {
    expect(
      nearbySourceFor(["auto"], { latitude: 52.52, longitude: 13.405 }).adapter,
    ).toBe("vbb");
  });

  it("keeps an explicitly configured adapter wherever the position is", () => {
    expect(
      nearbySourceFor(["mvg"], { latitude: 52.52, longitude: 13.405 }).adapter,
    ).toBe("mvg");
    expect(
      nearbySourceFor(["vbb"], { latitude: 48.1372, longitude: 11.5756 })
        .adapter,
    ).toBe("vbb");
  });

  it("stays in Munich outside Brandenburg and Bavaria", () => {
    const ulm = { latitude: 48.4011, longitude: 9.9876 };

    expect(nearbySourceFor(undefined, ulm).adapter).toBe("mvg");
  });

  it("resolves a fresh source for each position", () => {
    const resolve = nearbySourceResolver(undefined);

    expect(resolve(52.52, 13.405).adapter).toBe("vbb");
    expect(resolve(48.1372, 11.5756).adapter).toBe("mvg");
  });

  it("passes the configured proxy URL to the proxy-backed finders", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          json: async () => ({ stopFinder: { itdOdvAssignedStops: [] } }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const source = nearbySourceFor(
        ["vrr"],
        undefined,
        "https://proxy.example/",
      );
      await source.repository.getNearbyStations(51.255, 7.149);

      expect(String(fetchMock.mock.calls[0]![0])).toContain(
        "https://proxy.example/vrr/XML_STOPFINDER_REQUEST",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
