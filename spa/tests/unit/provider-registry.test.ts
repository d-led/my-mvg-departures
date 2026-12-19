import { describe, it, expect, vi, afterEach } from "vitest";
import {
  API_PROVIDERS,
  departureRepositoryFor,
  stationSearchFor,
} from "../../src/adapters/provider-registry.js";
import { BvgStationRepository } from "../../src/adapters/bvg/bvg-station-repository.js";
import { MvgDepartureRepository } from "../../src/adapters/mvg/mvg-departure-repository.js";
import { MvgStationRepository } from "../../src/adapters/mvg/mvg-station-repository.js";
import { VbbDepartureRepository } from "../../src/adapters/vbb/vbb-departure-repository.js";
import { VbbStationRepository } from "../../src/adapters/vbb/vbb-station-repository.js";
import { VrrDepartureRepository } from "../../src/adapters/vrr/vrr-departure-repository.js";
import { VrrStationRepository } from "../../src/adapters/vrr/vrr-station-repository.js";
import { CompositeDepartureRepository } from "../../src/adapters/composite-departure-repository.js";
import { createStopConfiguration } from "../../src/domain/models/stop-configuration.js";

describe("provider registry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers MVG, VBB, BVG and VRR to the config tools", () => {
    expect(API_PROVIDERS.map((provider) => provider.id)).toEqual([
      "mvg",
      "vbb",
      "bvg",
      "vrr",
    ]);
  });

  it("searches stops with the provider the user chose", () => {
    expect(stationSearchFor("mvg")).toBeInstanceOf(MvgStationRepository);
    expect(stationSearchFor("vbb")).toBeInstanceOf(VbbStationRepository);
    expect(stationSearchFor("bvg")).toBeInstanceOf(BvgStationRepository);
    expect(stationSearchFor("vrr")).toBeInstanceOf(VrrStationRepository);
    expect(stationSearchFor("unknown")).toBeInstanceOf(MvgStationRepository);
  });

  it("reads departures from the same provider the stop belongs to", () => {
    expect(departureRepositoryFor("mvg")).toBeInstanceOf(
      MvgDepartureRepository,
    );
    expect(departureRepositoryFor("vbb")).toBeInstanceOf(
      VbbDepartureRepository,
    );
    expect(departureRepositoryFor("bvg")).toBeInstanceOf(
      VbbDepartureRepository,
    );
    expect(departureRepositoryFor("vrr")).toBeInstanceOf(
      VrrDepartureRepository,
    );
  });
});

describe("CompositeDepartureRepository per-provider routing", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the VRR departure monitor for a VRR stop", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ departureList: [] }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    const repository = new CompositeDepartureRepository([
      createStopConfiguration({
        stationId: "de:05124:11376",
        stationName: "Wuppertal Hbf",
        apiProvider: "vrr",
      }),
    ]);
    await repository.getDepartures("de:05124:11376", { limit: 5 });

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      "/vrr/XML_DM_REQUEST",
    );
  });

  it("uses the configured proxy URL for a VRR stop", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ departureList: [] }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    const repository = new CompositeDepartureRepository(
      [
        createStopConfiguration({
          stationId: "de:05124:11376",
          stationName: "Wuppertal Hbf",
          apiProvider: "vrr",
        }),
      ],
      "https://proxy.example/",
    );
    await repository.getDepartures("de:05124:11376", { limit: 5 });

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      "https://proxy.example/vrr/XML_DM_REQUEST",
    );
  });

  it("reads a BVG stop's departures from the VBB endpoint by its IBNR", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ departures: [] }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);

    const repository = new CompositeDepartureRepository([
      createStopConfiguration({
        stationId: "900100003",
        stationName: "S+U Alexanderplatz Bhf (Berlin)",
        apiProvider: "bvg",
      }),
    ]);
    await repository.getDepartures("900100003", { limit: 5 });

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      "v6.bvg.transport.rest/stops/900100003/departures",
    );
  });

  it("still reports DB as unsupported", () => {
    const repository = new CompositeDepartureRepository([
      createStopConfiguration({
        stationId: "8000001",
        stationName: "Hauptbahnhof",
        apiProvider: "db",
      }),
    ]);

    expect(repository.getUnsupportedProviders()).toEqual(["DB"]);
  });
});
