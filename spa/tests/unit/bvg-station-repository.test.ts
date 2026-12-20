import { describe, it, expect, vi, afterEach } from "vitest";
import { BvgStationRepository } from "../../src/adapters/bvg/bvg-station-repository.js";
import { CORS_PROXY_BASE_URL } from "../../src/adapters/provider-endpoints.js";

const ALEXANDERPLATZ_ID =
  "A=1@O=S+U Alexanderplatz Bhf (Berlin)@X=13413214@Y=52521918@L=900100003@i=1@";
const ALEXANDERPLATZ = {
  id: "900100003",
  name: "S+U Alexanderplatz Bhf (Berlin)",
  latitude: 52.521_918,
  longitude: 13.413_214,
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

describe("BvgStationRepository", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the configured CORS proxy when one is set", async () => {
    const fetchMock = stubFetch([]);

    await new BvgStationRepository("https://proxy.example/").searchStations(
      "Alexanderplatz",
    );

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      "https://proxy.example/bvg/api/search/v1/locations/byName/de",
    );
  });

  it("finds a stop through the proxied official BVG search by name", async () => {
    const fetchMock = stubFetch([
      {
        name: ALEXANDERPLATZ.name,
        type: "stop",
        latitude: "52.521918",
        longitude: "13.413214",
        id: ALEXANDERPLATZ_ID,
      },
      {
        name: "Not a stop id",
        type: "stop",
        latitude: "52.5",
        longitude: "13.4",
      },
      { name: "No position", type: "stop", id: "A=1@L=900100099@" },
    ]);

    const stations = await new BvgStationRepository().searchStations(
      "Alexanderplatz",
    );

    const requested = new URL(fetchMock.mock.calls[0]![0]);
    expect(`${requested.origin}${requested.pathname}`).toBe(
      `${CORS_PROXY_BASE_URL}/bvg/api/search/v1/locations/byName/de`,
    );
    expect(Object.fromEntries(requested.searchParams)).toEqual({
      input: "Alexanderplatz",
    });
    expect(stations).toEqual([{ ...ALEXANDERPLATZ, place: "" }]);
  });

  it("asks the official BVG search for the stops around a coordinate", async () => {
    const fetchMock = stubFetch([
      {
        name: ALEXANDERPLATZ.name,
        type: "stop",
        latitude: "52.521918",
        longitude: "13.413214",
        id: ALEXANDERPLATZ_ID,
      },
    ]);

    const stations = await new BvgStationRepository().getNearbyStations(
      ALEXANDERPLATZ.latitude,
      ALEXANDERPLATZ.longitude,
    );

    const requested = new URL(fetchMock.mock.calls[0]![0]);
    expect(`${requested.origin}${requested.pathname}`).toBe(
      `${CORS_PROXY_BASE_URL}/bvg/api/search/v1/locations/byCoordinates/de`,
    );
    expect(Object.fromEntries(requested.searchParams)).toEqual({
      latitude: "52.521918",
      longitude: "13.413214",
    });
    expect(stations).toEqual([
      {
        id: ALEXANDERPLATZ.id,
        name: ALEXANDERPLATZ.name,
        latitude: ALEXANDERPLATZ.latitude,
        longitude: ALEXANDERPLATZ.longitude,
      },
    ]);
  });

  it("returns no station when the API answers with something other than a list", async () => {
    stubFetch({ message: "unexpected" });

    expect(
      await new BvgStationRepository().searchStations("Alexanderplatz"),
    ).toEqual([]);
  });

  it("reports a failing API instead of pretending no stop matches", async () => {
    stubFetch({}, false, 503);

    await expect(
      new BvgStationRepository().searchStations("Alexanderplatz"),
    ).rejects.toThrow("BVG API error: 503 Service Unavailable");
  });

  it("picks the stop whose id matches from the query results", async () => {
    const otherId = "A=1@O=Other@L=900100002@";
    const fetchMock = stubFetch([
      {
        name: "Other",
        latitude: "52.5",
        longitude: "13.4",
        id: otherId,
      },
      {
        name: ALEXANDERPLATZ.name,
        latitude: "52.521918",
        longitude: "13.413214",
        id: ALEXANDERPLATZ_ID,
      },
    ]);

    const station = await new BvgStationRepository().getStationByQuery(
      "ignored",
      "900100003",
    );

    expect(new URL(fetchMock.mock.calls[0]![0]).searchParams.get("input")).toBe(
      "900100003",
    );
    expect(station).toEqual({ ...ALEXANDERPLATZ, place: "" });
  });

  it("takes the first stop when no id matches", async () => {
    stubFetch([
      {
        name: ALEXANDERPLATZ.name,
        latitude: "52.521918",
        longitude: "13.413214",
        id: ALEXANDERPLATZ_ID,
      },
    ]);

    const station = await new BvgStationRepository().getStationByQuery(
      "Alexanderplatz",
      "missing",
    );

    expect(station).toEqual({ ...ALEXANDERPLATZ, place: "" });
  });

  it("reports no station when the search finds nothing", async () => {
    stubFetch([]);

    expect(
      await new BvgStationRepository().getStationByQuery("Nowhere"),
    ).toBeNull();
  });
});
