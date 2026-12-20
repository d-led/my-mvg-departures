import { describe, it, expect, vi, afterEach } from "vitest";
import { VrrStationRepository } from "../../src/adapters/vrr/vrr-station-repository.js";
import { CORS_PROXY_BASE_URL } from "../../src/adapters/provider-endpoints.js";

const WUPPERTAL_HBF = {
  id: "de:05124:11376",
  name: "Wuppertal Hbf",
  place: "Wuppertal",
  latitude: 51.255149,
  longitude: 7.194607,
};

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    statusText: ok ? "OK" : "Service Unavailable",
    json: async () => body,
  } as unknown as Response;
}

function stubFetch(body: unknown, ok = true, status = 200) {
  const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
    jsonResponse(body, ok, status),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("VrrStationRepository", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("finds a stop by name through the stop finder", async () => {
    const fetchMock = stubFetch({
      stopFinder: {
        points: {
          type: "STOP",
          name: WUPPERTAL_HBF.name,
          ref: {
            gid: WUPPERTAL_HBF.id,
            place: WUPPERTAL_HBF.place,
            coords: "7.194607,51.255149",
          },
        },
      },
    });

    const stations = await new VrrStationRepository().searchStations(
      "Wuppertal Hbf",
    );

    const requested = new URL(fetchMock.mock.calls[0]![0]);
    expect(`${requested.origin}${requested.pathname}`).toBe(
      `${CORS_PROXY_BASE_URL}/vrr/XML_STOPFINDER_REQUEST`,
    );
    expect(Object.fromEntries(requested.searchParams)).toEqual({
      outputFormat: "JSON",
      language: "de",
      coordOutputFormat: "WGS84[DD.ddddd]",
      type_sf: "any",
      name_sf: "Wuppertal Hbf",
      anyMaxSizeHitList: "10",
    });
    expect(stations).toEqual([WUPPERTAL_HBF]);
  });

  it("reads a list of points and drops points without position or id", async () => {
    stubFetch({
      stopFinder: {
        points: [
          {
            name: "Wuppertal Hbf",
            ref: {
              gid: WUPPERTAL_HBF.id,
              place: "Wuppertal",
              coords: "7.194607,51.255149",
            },
          },
          { name: "Wuppertal Hbf (no coordinates)", ref: { gid: "de:1:2" } },
          { name: "Nowhere" },
        ],
      },
    });

    const stations = await new VrrStationRepository().searchStations(
      "Wuppertal",
    );

    expect(stations).toEqual([WUPPERTAL_HBF]);
  });

  it("falls back to the assigned stops when the points list is empty", async () => {
    stubFetch({
      stopFinder: {
        itdOdvAssignedStops: [
          {
            stopID: "11376",
            gid: WUPPERTAL_HBF.id,
            name: "Wuppertal Hbf",
            nameWithPlace: "Wuppertal Hbf",
            place: "Wuppertal",
            x: "7.194607",
            y: "51.255149",
            distance: "0",
          },
        ],
      },
    });

    const stations = await new VrrStationRepository().searchStations(
      "de:05124:11376",
    );

    expect(stations).toEqual([WUPPERTAL_HBF]);
  });

  it("asks the stop finder for the stops around a coordinate", async () => {
    const fetchMock = stubFetch({
      stopFinder: {
        itdOdvAssignedStops: [
          {
            stopID: "11376",
            gid: WUPPERTAL_HBF.id,
            name: "Wuppertal Hbf",
            nameWithPlace: "Wuppertal Hbf",
            place: "Wuppertal",
            x: "7.194607",
            y: "51.255149",
            distance: "120",
          },
          { stopID: "broken", name: "No position" },
        ],
      },
    });

    const stations = await new VrrStationRepository().getNearbyStations(
      51.255_2,
      7.194_7,
    );

    const requested = new URL(fetchMock.mock.calls[0]![0]);
    expect(`${requested.origin}${requested.pathname}`).toBe(
      `${CORS_PROXY_BASE_URL}/vrr/XML_STOPFINDER_REQUEST`,
    );
    expect(Object.fromEntries(requested.searchParams)).toMatchObject({
      type_sf: "coord",
      name_sf: "7.1947:51.2552:WGS84[DD.ddddd]",
      coord: "7.1947:51.2552:WGS84[DD.ddddd]",
      rMethod: "DISTANCEFROMCENTER",
      anyMaxSizeHitList: "20",
    });
    expect(stations).toEqual([
      {
        id: WUPPERTAL_HBF.id,
        name: "Wuppertal Hbf",
        latitude: WUPPERTAL_HBF.latitude,
        longitude: WUPPERTAL_HBF.longitude,
        distanceMeters: 120,
      },
    ]);
  });

  it("falls back to stopID and name, and drops incomplete assigned stops", async () => {
    stubFetch({
      stopFinder: {
        itdOdvAssignedStops: [
          { stopID: "11376", name: "Fallback Name", x: "7.19", y: "51.25" },
          {
            gid: "de:05124:1",
            nameWithPlace: "With Place",
            place: "Essen",
            x: "7.1",
            y: "51.4",
          },
          { gid: "de:05124:2", name: "No coordinates" },
          { gid: "", stopID: "", name: "No id", x: "7", y: "51" },
          { gid: "de:05124:3", x: "7", y: "51" },
        ],
      },
    });

    const stations = await new VrrStationRepository().searchStations(
      "de:05124:11376",
    );

    expect(stations).toEqual([
      {
        id: "11376",
        name: "Fallback Name",
        place: "",
        latitude: 51.25,
        longitude: 7.19,
      },
      {
        id: "de:05124:1",
        name: "With Place",
        place: "Essen",
        latitude: 51.4,
        longitude: 7.1,
      },
    ]);
  });

  it("reports a nearby stop without distance as unknown distance", async () => {
    stubFetch({
      stopFinder: {
        itdOdvAssignedStops: [
          {
            stopID: "11376",
            name: "Fallback Name",
            x: "7.19",
            y: "51.25",
          },
          { gid: "de:05124:3", name: "Bad coords", x: "x", y: "y" },
          { gid: "de:05124:4", x: "7", y: "51" },
        ],
      },
    });

    const stations = await new VrrStationRepository().getNearbyStations(
      51.25,
      7.19,
    );

    expect(stations).toEqual([
      {
        id: "11376",
        name: "Fallback Name",
        latitude: 51.25,
        longitude: 7.19,
        distanceMeters: undefined,
      },
    ]);
  });

  it("does not ask the API for an empty query", async () => {
    const fetchMock = stubFetch({});

    expect(await new VrrStationRepository().searchStations("   ")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a failing API instead of pretending no stop matches", async () => {
    stubFetch({}, false, 503);

    await expect(
      new VrrStationRepository().searchStations("Wuppertal"),
    ).rejects.toThrow("VRR API error: 503 Service Unavailable");
  });
});
