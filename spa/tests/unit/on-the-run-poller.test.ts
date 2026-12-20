import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { OnTheRunPoller } from "../../src/application/services/on-the-run-poller.js";
import type { NearbySourceResolver } from "../../src/adapters/on-the-run-nearby-source.js";
import type { NearbyStation } from "../../src/domain/ports/nearby-station-repository.js";
import type { DepartureCache } from "../../src/domain/ports/departure-cache.js";
import type { PollProgress } from "../../src/domain/models/poll-progress.js";
import type { PollCycleResult } from "../../src/domain/models/index.js";
import { createStopConfiguration } from "../../src/domain/models/stop-configuration.js";

const CHIEMGAUSTRASSE = "de:09162:1108";
const GIESING = "de:09162:1110";

const NEARBY_STATIONS: NearbyStation[] = [
  {
    id: CHIEMGAUSTRASSE,
    name: "Chiemgaustr.",
    latitude: 48.106_7,
    longitude: 11.596_3,
    distanceMeters: 20,
  },
  {
    id: GIESING,
    name: "Giesing",
    latitude: 48.110_4,
    longitude: 11.596_1,
    distanceMeters: 40,
  },
];

function emptyCache(): DepartureCache {
  return { get: async () => null, set: async () => {}, clear: async () => {} };
}

function nearbySourceForStations(
  stations: NearbyStation[],
  adapter = "mvg",
): NearbySourceResolver {
  return () => ({
    adapter,
    repository: { getNearbyStations: async () => stations },
  });
}

function departuresFor(globalId: string) {
  const time = Date.now() + 5 * 60_000;
  return [
    {
      realtimeDepartureTime: time,
      plannedDepartureTime: time,
      delayInMinutes: 0,
      platform: 1,
      realtime: true,
      label: "139",
      destination: "Trudering Bf.",
      transportType: "BUS",
      cancelled: false,
      messages: [],
      stopPointGlobalId: `${globalId}:3:3`,
    },
  ];
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    statusText: ok ? "OK" : "Service Unavailable",
    json: async () => body,
  } as unknown as Response;
}

/** Answers departures for every nearby stop; the first call for `failingStop` fails. */
function stubDepartures(failingStop: string) {
  const attempts = new Map<string, number>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const globalId = new URL(url).searchParams.get("globalId") ?? "";
      const attempt = (attempts.get(globalId) ?? 0) + 1;
      attempts.set(globalId, attempt);

      if (globalId === failingStop && attempt === 1) {
        return jsonResponse("Service Unavailable", false, 503);
      }
      return jsonResponse(departuresFor(globalId));
    }),
  );
}

function stubGeolocation() {
  vi.stubGlobal("navigator", {
    geolocation: {
      getCurrentPosition: (success: PositionCallback) =>
        success({
          coords: { latitude: 48.106_7, longitude: 11.596_3 },
        } as GeolocationPosition),
    },
  });
}

describe("OnTheRunPoller progress", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubGeolocation();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("counts the nearby stops it is fetching, and the wait before a retry", async () => {
    stubDepartures(GIESING);
    const progressEvents: PollProgress[] = [];
    const updates: PollCycleResult[] = [];
    const errors: Error[] = [];

    const poller = new OnTheRunPoller(
      nearbySourceForStations(NEARBY_STATIONS),
      emptyCache(),
      { radiusMeters: 100, useAdapters: ["mvg"] },
      {
        onUpdate: (result) => updates.push(result),
        onError: (error) => errors.push(error),
        onProgress: (progress) => progressEvents.push(progress),
      },
      undefined,
      [],
      { attempts: 2, delayMs: 0 },
    );

    await poller.start();
    poller.stop();

    expect(errors).toEqual([]);
    expect(progressEvents[0]).toEqual({
      stopsTotal: 2,
      stopsCompleted: 0,
      stopsOk: 0,
      stopsFailed: 0,
      retryWait: null,
      awaiting: null,
    });
    expect(progressEvents).toContainEqual(
      expect.objectContaining({
        stopsCompleted: 1,
        retryWait: {
          stationName: "Giesing (40 m)",
          nextAttempt: 2,
          attempts: 2,
          remainingMs: 0,
        },
      }),
    );
    expect(progressEvents.at(-1)).toEqual({
      stopsTotal: 2,
      stopsCompleted: 2,
      stopsOk: 2,
      stopsFailed: 0,
      retryWait: null,
      awaiting: null,
    });
    expect(updates).toHaveLength(1);
    expect(updates[0].failures).toEqual([]);
  });

  it("says which nearby stop it is waiting for", async () => {
    let answer: (() => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (!new URL(url).searchParams.get("globalId")) {
          return Promise.resolve(jsonResponse([]));
        }
        return new Promise<Response>((resolve) => {
          answer = () => resolve(jsonResponse(departuresFor(CHIEMGAUSTRASSE)));
        });
      }),
    );
    const progressEvents: PollProgress[] = [];

    const poller = new OnTheRunPoller(
      nearbySourceForStations([NEARBY_STATIONS[0]]),
      emptyCache(),
      { radiusMeters: 100, useAdapters: ["mvg"] },
      {
        onUpdate: () => {},
        onError: () => {},
        onProgress: (p) => progressEvents.push(p),
      },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );

    const started = poller.start();
    await vi.waitFor(() =>
      expect(progressEvents.some((event) => event.awaiting !== null)).toBe(
        true,
      ),
    );
    const awaiting = progressEvents.find((event) => event.awaiting !== null);
    answer?.();
    await started;
    poller.stop();

    expect(awaiting?.awaiting?.stationName).toBe("Chiemgaustr. (20 m)");
  });

  it("explains a location failure instead of showing the last status", async () => {
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (
          _success: PositionCallback,
          failure: PositionErrorCallback,
        ) =>
          failure({
            code: 1,
            message: "User denied Geolocation",
          } as GeolocationPositionError),
      },
    });
    const statusUpdates: string[][] = [];
    const errors: Error[] = [];

    const poller = new OnTheRunPoller(
      nearbySourceForStations(NEARBY_STATIONS),
      emptyCache(),
      { radiusMeters: 100, useAdapters: ["mvg"] },
      {
        onUpdate: () => {},
        onError: (error) => errors.push(error),
        onStatusUpdate: (messages) => statusUpdates.push(messages),
      },
    );

    await poller.start();
    poller.stop();

    expect(errors.map((error) => error.message)).toEqual([
      "User denied Geolocation",
    ]);
    expect(statusUpdates.at(-1)).toEqual([
      "Could not get your location: User denied Geolocation",
    ]);
  });

  it("explains a nearby-stops failure instead of showing the last status", async () => {
    const statusUpdates: string[][] = [];
    const errors: Error[] = [];
    const failingNearbySource: NearbySourceResolver = () => ({
      adapter: "mvg",
      repository: {
        getNearbyStations: async () => {
          throw new Error("Request timed out after 15 s without an answer");
        },
      },
    });

    const poller = new OnTheRunPoller(
      failingNearbySource,
      emptyCache(),
      { radiusMeters: 100, useAdapters: ["mvg"] },
      {
        onUpdate: () => {},
        onError: (error) => errors.push(error),
        onStatusUpdate: (messages) => statusUpdates.push(messages),
      },
    );

    await poller.start();
    poller.stop();

    expect(errors.map((error) => error.message)).toEqual([
      "Request timed out after 15 s without an answer",
    ]);
    expect(statusUpdates.at(-1)).toEqual([
      "Could not look up nearby stops: Request timed out after 15 s without an answer",
    ]);
  });

  it("asks the adapter that found the stops for their departures", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
      jsonResponse({ departures: [vbbDeparture()] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const updates: PollCycleResult[] = [];
    const berlinStop: NearbyStation = {
      id: "900100014",
      name: "U Märkisches Museum (Berlin)",
      latitude: 52.512_007,
      longitude: 13.408_768,
      distanceMeters: 25,
    };

    const poller = new OnTheRunPoller(
      nearbySourceForStations([berlinStop], "vbb"),
      emptyCache(),
      { radiusMeters: 100 },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );

    await poller.start();
    poller.stop();

    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      "https://v6.bvg.transport.rest/stops/900100014/departures",
    );
    expect(
      updates[0]?.groups.flatMap((group) => group.departures),
    ).toHaveLength(1);
  });

  it("keeps showing the departures of a nearby stop that stops answering", async () => {
    const answering = new Set([CHIEMGAUSTRASSE, GIESING]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const globalId = new URL(url).searchParams.get("globalId") ?? "";
        if (!answering.has(globalId)) {
          return jsonResponse("Service Unavailable", false, 503);
        }
        return jsonResponse(departuresFor(globalId));
      }),
    );
    const updates: PollCycleResult[] = [];

    const poller = new OnTheRunPoller(
      nearbySourceForStations(NEARBY_STATIONS),
      emptyCache(),
      { radiusMeters: 100, useAdapters: ["mvg"] },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );

    await poller.start();
    answering.delete(GIESING);
    await poller.refreshNow();
    poller.stop();

    const secondCycle = updates[1];
    expect(secondCycle.failures.map((failure) => failure.stationName)).toEqual([
      "Giesing (40 m)",
    ]);
    expect(groupsOf(secondCycle, GIESING)).toEqual([
      expect.objectContaining({ refreshFailed: true }),
    ]);
    expect(
      groupsOf(secondCycle, GIESING).flatMap((group) => group.departures),
    ).toHaveLength(1);
    // The nearby stop that answered is left alone by its neighbour's failure.
    expect(
      groupsOf(secondCycle, CHIEMGAUSTRASSE).some(
        (group) => group.refreshFailed,
      ),
    ).toBe(false);
  });

  it("resolves the nearby source for the position the browser reports", async () => {
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (success: PositionCallback) =>
          success({
            coords: { latitude: 52.52, longitude: 13.405 },
          } as GeolocationPosition),
      },
    });
    const positions: Array<[number, number]> = [];
    const berlinStop: NearbyStation = {
      id: "900100014",
      name: "U Märkisches Museum (Berlin)",
      latitude: 52.512_007,
      longitude: 13.408_768,
      distanceMeters: 25,
    };

    const poller = new OnTheRunPoller(
      (latitude, longitude) => {
        positions.push([latitude, longitude]);
        return {
          adapter: "vbb",
          repository: { getNearbyStations: async () => [berlinStop] },
        };
      },
      emptyCache(),
      { radiusMeters: 100 },
      { onUpdate: () => {}, onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ departures: [vbbDeparture()] })),
    );

    await poller.start();
    poller.stop();

    expect(positions).toEqual([[52.52, 13.405]]);
  });

  it("uses fixed coordinates without asking the browser", async () => {
    const geolocation = vi.fn();
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition: geolocation },
    });
    const positions: Array<[number, number]> = [];
    const statusUpdates: string[][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ departures: [vbbDeparture()] })),
    );
    const poller = new OnTheRunPoller(
      (latitude, longitude) => {
        positions.push([latitude, longitude]);
        return {
          adapter: "vbb",
          repository: {
            getNearbyStations: async () => [
              {
                id: "900100014",
                name: "U Märkisches Museum (Berlin)",
                latitude,
                longitude,
                distanceMeters: 25,
              },
            ],
          },
        };
      },
      emptyCache(),
      { radiusMeters: 100 },
      {
        onUpdate: () => {},
        onError: () => {},
        onStatusUpdate: (messages) => statusUpdates.push(messages),
      },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({
      latitude: 52.48755504398891,
      longitude: 13.323539264493913,
    });

    await poller.start();
    await poller.refreshNow();
    poller.stop();

    expect(positions).toEqual([
      [52.48755504398891, 13.323539264493913],
      [52.48755504398891, 13.323539264493913],
    ]);
    expect(geolocation).not.toHaveBeenCalled();
    expect(
      statusUpdates.some(
        (messages) => messages[0] === "Fixed location: 52.48756, 13.32354",
      ),
    ).toBe(true);
  });

  it("returns to the browser's position once the fixed coordinates are cleared", async () => {
    const geolocation = vi.fn((success: PositionCallback) =>
      success({
        coords: { latitude: 52.52, longitude: 13.405 },
      } as GeolocationPosition),
    );
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition: geolocation },
    });
    const positions: Array<[number, number]> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ departures: [vbbDeparture()] })),
    );
    const poller = new OnTheRunPoller(
      (latitude, longitude) => {
        positions.push([latitude, longitude]);
        return {
          adapter: "vbb",
          repository: {
            getNearbyStations: async () => [
              {
                id: "900100014",
                name: "U Märkisches Museum (Berlin)",
                latitude,
                longitude,
                distanceMeters: 25,
              },
            ],
          },
        };
      },
      emptyCache(),
      { radiusMeters: 100 },
      { onUpdate: () => {}, onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({
      latitude: 52.48755504398891,
      longitude: 13.323539264493913,
    });

    await poller.start();
    poller.setFixedLocation(null);
    await poller.refreshNow();
    poller.stop();

    expect(positions).toEqual([
      [52.48755504398891, 13.323539264493913],
      [52.52, 13.405],
    ]);
    expect(geolocation).toHaveBeenCalledTimes(1);
  });

  it("splits a Berlin stop into platforms first, then bus stands", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          departures: [
            vbbDeparture({
              direction: "Rudow",
              platform: "1 (U7)",
              line: "U7",
              product: "subway",
            }),
            vbbDeparture({
              direction: "Osloer Str.",
              platform: "2 (U9)",
              line: "U9",
              product: "subway",
            }),
            vbbDeparture({
              direction: "S Ostkreuz",
              platform: "Pos. 7",
              line: "M43",
              product: "bus",
            }),
            vbbDeparture({
              direction: "Neu-Westend",
              platform: "Pos. 2",
              line: "143",
              product: "bus",
            }),
          ],
        }),
      ),
    );
    const updates: PollCycleResult[] = [];
    const errors: Error[] = [];
    const stop: NearbyStation = {
      id: "900044201",
      name: "U Berliner Str. (Berlin)",
      latitude: 52.487044,
      longitude: 13.331353,
      distanceMeters: 10,
    };

    const poller = new OnTheRunPoller(
      nearbySourceForStations([stop], "vbb"),
      emptyCache(),
      {
        radiusMeters: 100,
        smartSubStops: true,
        maxDeparturesPerStop: 2,
        maxDeparturesPerRoute: 2,
      },
      {
        onUpdate: (result) => updates.push(result),
        onError: (error) => errors.push(error),
      },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({ latitude: 52.487044, longitude: 13.331353 });

    await poller.start();
    poller.stop();

    expect(errors).toEqual([]);
    expect(updates[0].failures).toEqual([]);
    expect(updates[0].successCount).toBe(1);
    expect(updates[0].groups.map((group) => group.stopName)).toEqual([
      "U Berliner Str. (Berlin) (Platform 1, 10 m)",
      "U Berliner Str. (Berlin) (Platform 2, 10 m)",
      "U Berliner Str. (Berlin) (Bus stand 2, 10 m)",
      "U Berliner Str. (Berlin) (Bus stand 7, 10 m)",
    ]);
    expect(updates[0].groups.map((group) => group.departures[0]?.line)).toEqual(
      ["U7", "U9", "143", "M43"],
    );
  });

  it("keeps U-Bahn and S-Bahn departures on the same platform number apart", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          departures: [
            vbbDeparture({
              direction: "Hauptbahnhof",
              platform: "1",
              line: "U5",
              product: "subway",
            }),
            vbbDeparture({
              direction: "Flughafen BER",
              platform: "1",
              line: "S85",
              product: "suburban",
            }),
          ],
        }),
      ),
    );
    const updates: PollCycleResult[] = [];
    const stop: NearbyStation = {
      id: "900120001",
      name: "S+U Frankfurter Allee (Berlin)",
      latitude: 52.51358,
      longitude: 13.475846,
      distanceMeters: 10,
    };

    const poller = new OnTheRunPoller(
      nearbySourceForStations([stop], "vbb"),
      emptyCache(),
      {
        radiusMeters: 100,
        smartSubStops: true,
        maxDeparturesPerStop: 2,
        maxDeparturesPerRoute: 2,
      },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({ latitude: 52.51358, longitude: 13.475846 });

    await poller.start();
    poller.stop();

    expect(updates[0].groups.map((group) => group.stopName)).toEqual([
      "S+U Frankfurter Allee (Berlin) (U-Pl. 1, 10 m)",
      "S+U Frankfurter Allee (Berlin) (S-Pl. 1, 10 m)",
    ]);
    expect(updates[0].groups.map((group) => group.departures[0]?.line)).toEqual(
      ["U5", "S85"],
    );
  });

  it("keeps every MVG nearby stop even when two serve the same route", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(departuresFor(CHIEMGAUSTRASSE))),
    );
    const updates: PollCycleResult[] = [];

    const poller = new OnTheRunPoller(
      nearbySourceForStations(NEARBY_STATIONS, "mvg"),
      emptyCache(),
      { radiusMeters: 100, useAdapters: ["mvg"] },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );

    await poller.start();
    poller.stop();

    expect(updates[0].groups.map((group) => group.stopName)).toEqual([
      "Chiemgaustr. (20 m)",
      "Giesing (40 m)",
    ]);
  });

  it("shows a nearby stop once when VBB returns the same routes for another stop id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const stopId = new URL(url).pathname.split("/")[2];
        return jsonResponse({
          departures: [
            vbbDeparture({
              direction: "Rudow",
              platform: stopId === "900043172" ? "1 (U7)" : "1 (U7), track 2",
              line: "U7",
              product: "subway",
            }),
          ],
        });
      }),
    );
    const updates: PollCycleResult[] = [];
    const stops: NearbyStation[] = [
      {
        id: "900043172",
        name: "U Blissestr./Uhlandstr. (Berlin)",
        latitude: 52.486,
        longitude: 13.324,
        distanceMeters: 139,
      },
      {
        id: "900041102",
        name: "U Blissestr. (Berlin)",
        latitude: 52.487,
        longitude: 13.323,
        distanceMeters: 235,
      },
    ];

    const poller = new OnTheRunPoller(
      nearbySourceForStations(stops, "vbb"),
      emptyCache(),
      {
        radiusMeters: 250,
        maxDeparturesPerStop: 4,
        maxDeparturesPerRoute: 2,
      },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({ latitude: 52.486, longitude: 13.324 });

    await poller.start();
    poller.stop();

    expect(updates[0].groups.map((group) => group.stopName)).toEqual([
      "U Blissestr./Uhlandstr. (Berlin) (139 m)",
    ]);
    expect(
      updates[0].groups.flatMap((group) => group.departures).map((d) => d.line),
    ).toEqual(["U7"]);
  });

  it("hides excluded transport types before splitting a stop into platforms", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          departures: [
            vbbDeparture({
              direction: "Köln Hbf",
              platform: "1",
              line: "ICE 856",
              product: "express",
            }),
            vbbDeparture({
              direction: "Rudow",
              platform: "2",
              line: "U7",
              product: "subway",
            }),
            vbbDeparture({
              direction: "Osloer Str.",
              platform: "3",
              line: "U9",
              product: "subway",
            }),
          ],
        }),
      ),
    );
    const updates: PollCycleResult[] = [];
    const stop: NearbyStation = {
      id: "900044201",
      name: "U Berliner Str. (Berlin)",
      latitude: 52.487044,
      longitude: 13.331353,
      distanceMeters: 10,
    };

    const poller = new OnTheRunPoller(
      nearbySourceForStations([stop], "vbb"),
      emptyCache(),
      {
        radiusMeters: 100,
        smartSubStops: true,
        excludeTransportTypes: ["Express"],
        maxDeparturesPerStop: 2,
        maxDeparturesPerRoute: 2,
      },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({ latitude: 52.487044, longitude: 13.331353 });

    await poller.start();
    poller.stop();

    expect(updates[0].groups.map((group) => group.stopName)).toEqual([
      "U Berliner Str. (Berlin) (Platform 2, 10 m)",
      "U Berliner Str. (Berlin) (Platform 3, 10 m)",
    ]);
    expect(
      updates[0].groups.flatMap((group) => group.departures).map((d) => d.line),
    ).toEqual(["U7", "U9"]);
  });

  it("uses cached departures on a non-fresh cycle", async () => {
    vi.useFakeTimers();
    try {
      const store = new Map<
        string,
        PollCycleResult["groups"][0]["departures"]
      >();
      const cache: DepartureCache = {
        get: async (id) => store.get(id) ?? null,
        set: async (id, departures) => {
          store.set(id, departures);
        },
        clear: async () => {
          store.clear();
        },
      };
      const fetchMock = vi.fn(async (url: string) => {
        const globalId = new URL(url).searchParams.get("globalId") ?? "";
        return jsonResponse(departuresFor(globalId));
      });
      vi.stubGlobal("fetch", fetchMock);
      const updates: PollCycleResult[] = [];
      const poller = new OnTheRunPoller(
        nearbySourceForStations([NEARBY_STATIONS[0]]),
        cache,
        {
          radiusMeters: 100,
          useAdapters: ["mvg"],
          updateLocationIntervalSeconds: 0,
          updateLocationOnEveryPoll: false,
        },
        { onUpdate: (result) => updates.push(result), onError: () => {} },
        undefined,
        [],
        { attempts: 1, delayMs: 0 },
      );

      await poller.start();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      store.clear();
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      await vi.advanceTimersByTimeAsync(0);
      poller.stop();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(updates.length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("labels MVG stop points and picks up their configured titles", async () => {
    const stop: NearbyStation = {
      id: CHIEMGAUSTRASSE,
      name: "Chiemgaustr.",
      latitude: 48.106_7,
      longitude: 11.596_3,
      distanceMeters: 20,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse([
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:3:3`,
            platform: 1,
            transportType: "BUS",
          }),
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:4:4`,
            stopPositionNumber: 5,
            transportType: "BUS",
          }),
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:5:5`,
            transportType: "SBAHN",
          }),
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:6:6`,
            transportType: undefined,
          }),
        ]),
      ),
    );
    const updates: PollCycleResult[] = [];
    const poller = new OnTheRunPoller(
      nearbySourceForStations([stop]),
      emptyCache(),
      { radiusMeters: 100, smartSubStops: true },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [
        createStopConfiguration({
          stationId: `${CHIEMGAUSTRASSE}:3`,
          stationName: "Configured",
          ungroupedTitle: "Configured Bus (platform)",
        }),
        createStopConfiguration({
          stationId: `${CHIEMGAUSTRASSE}:4`,
          stationName: "Configured",
          directionMappings: { "->Other": ["999"] },
        }),
        createStopConfiguration({
          stationId: `${CHIEMGAUSTRASSE}:5`,
          stationName: "Configured",
        }),
        createStopConfiguration({
          stationId: "de:other",
          stationName: "Configured",
          ungroupedTitle: "Other",
        }),
      ],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({ latitude: 48.106_7, longitude: 11.596_3 });

    await poller.start();
    poller.stop();

    const groups = updates[0].groups;
    expect(groups.map((group) => group.stopName)).toEqual([
      "Chiemgaustr. (5, 20 m)",
      "Chiemgaustr. (6, 20 m)",
      "Chiemgaustr. (Platform 1, 20 m)",
      "Chiemgaustr. (Bus stand 5, 20 m)",
    ]);
    expect(
      groups.find((group) => group.stopName.includes("Platform 1"))
        ?.directionName,
    ).toBe("Configured Bus");
    expect(
      groups.find((group) => group.stopName.includes("Bus stand 5"))
        ?.directionName,
    ).toBe("->Other");
  });

  it("disambiguates duplicate MVG stop point labels", async () => {
    const stop: NearbyStation = {
      id: CHIEMGAUSTRASSE,
      name: "Chiemgaustr.",
      latitude: 48.106_7,
      longitude: 11.596_3,
      distanceMeters: 20,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse([
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:7:7`,
            platform: 1,
            transportType: "BUS",
          }),
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:8:8`,
            platform: 1,
            transportType: "BUS",
          }),
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:9:9`,
            stopPositionNumber: 5,
            transportType: "BUS",
          }),
          mvgDeparture({
            stopPointGlobalId: `${CHIEMGAUSTRASSE}:10:10`,
            stopPositionNumber: 5,
            transportType: "BUS",
          }),
          mvgDeparture({
            stopPointGlobalId: "de:09162:1108:12:12",
            transportType: undefined,
          }),
          mvgDeparture({
            stopPointGlobalId: "de:09162:9999:12:12",
            transportType: undefined,
          }),
        ]),
      ),
    );
    const updates: PollCycleResult[] = [];
    const poller = new OnTheRunPoller(
      nearbySourceForStations([stop]),
      emptyCache(),
      { radiusMeters: 100, smartSubStops: true },
      { onUpdate: (result) => updates.push(result), onError: () => {} },
      undefined,
      [],
      { attempts: 1, delayMs: 0 },
    );
    poller.setFixedLocation({ latitude: 48.106_7, longitude: 11.596_3 });

    await poller.start();
    poller.stop();

    const names = updates[0].groups.map((group) => group.stopName);
    expect(names).toEqual(
      expect.arrayContaining([
        "Chiemgaustr. (Bus platform 1, 20 m)",
        "Chiemgaustr. (Bus stand 5, 20 m)",
        "Chiemgaustr. (12 (12), 20 m)",
      ]),
    );
  });
});

/** What one cycle rendered for a stop. */
function groupsOf(result: PollCycleResult, stationId: string) {
  return result.groups.filter((group) => group.stationId === stationId);
}

/** A departure as the MVG API answers it. */
function mvgDeparture(overrides: Record<string, unknown> = {}) {
  const time = Date.now() + 5 * 60_000;
  return {
    realtimeDepartureTime: time,
    plannedDepartureTime: time,
    label: "139",
    destination: "Trudering Bf.",
    transportType: "BUS",
    messages: [],
    ...overrides,
  };
}

/** A departure as the VBB API answers it, so the VBB adapter is the one used. */
function vbbDeparture({
  direction = "Hermannstr.",
  platform = "2",
  line = "U8",
  product = "subway",
}: {
  direction?: string;
  platform?: string;
  line?: string;
  product?: string;
} = {}) {
  const time = new Date(Date.now() + 5 * 60_000).toISOString();
  return {
    when: time,
    plannedWhen: time,
    direction,
    platform,
    cancelled: false,
    realtime: true,
    line: { name: line, product },
  };
}
