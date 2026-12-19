import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const STATION_ID = "de:09162:1108";
const station = {
  globalId: STATION_ID,
  name: "Chiemgaustraße",
  place: "München",
  latitude: 48.106_716,
  longitude: 11.596_325,
};

function stubStationApi() {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => station,
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function loadStationCoords() {
  return import("../../src/utils/station-coords.js");
}

describe("station coordinates", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers several groups of one station with a single lookup", async () => {
    const fetchMock = stubStationApi();
    const { getStationCoords } = await loadStationCoords();

    const results = await Promise.all([
      getStationCoords(STATION_ID, "Chiemgaustr.", "mvg"),
      getStationCoords(STATION_ID, "Chiemgaustr.", "mvg"),
      getStationCoords(STATION_ID, "Chiemgaustr.", "mvg"),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results).toEqual([
      { lat: station.latitude, lng: station.longitude },
      { lat: station.latitude, lng: station.longitude },
      { lat: station.latitude, lng: station.longitude },
    ]);
  });

  it("serves later calls from the cache", async () => {
    const fetchMock = stubStationApi();
    const { getStationCoords } = await loadStationCoords();

    await getStationCoords(STATION_ID, "Chiemgaustr.", "mvg");
    await getStationCoords(STATION_ID, "Chiemgaustr.", "mvg");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("treats the stop points of one station as one place", async () => {
    const fetchMock = stubStationApi();
    const { getStationCoords, getCachedCoords } = await loadStationCoords();

    await getStationCoords(`${STATION_ID}:4:4`, "Chiemgaustr.", "mvg");
    await getStationCoords(`${STATION_ID}:5:5`, "Chiemgaustr.", "mvg");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getCachedCoords(`${STATION_ID}:5:5`)).toEqual({
      lat: station.latitude,
      lng: station.longitude,
    });
  });

  it("takes the coordinates the caller already knows instead of asking again", async () => {
    const fetchMock = stubStationApi();
    const { getStationCoords, rememberStationCoords } =
      await loadStationCoords();

    rememberStationCoords("900100014", 52.512_007, 13.408_768);
    const coords = await getStationCoords(
      "900100014",
      "U Märkisches Museum (Berlin)",
      "vbb",
    );

    expect(coords).toEqual({ lat: 52.512_007, lng: 13.408_768 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks the VBB stop endpoint for a BVG stop's position", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          json: async () => ({
            location: { latitude: 52.521_508, longitude: 13.411_267 },
          }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);
    const { getStationCoords } = await loadStationCoords();

    const coords = await getStationCoords(
      "900100003",
      "S+U Alexanderplatz Bhf (Berlin)",
      "bvg",
    );

    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://v6.bvg.transport.rest/stops/900100003",
    );
    expect(coords).toEqual({ lat: 52.521_508, lng: 13.411_267 });
  });

  it("looks a VRR stop's position up through the stop finder", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async () =>
        ({
          ok: true,
          json: async () => ({
            stopFinder: {
              points: {
                name: "Wuppertal Hbf",
                ref: {
                  gid: "de:05124:11376",
                  coords: "7.149323,51.255080",
                },
              },
            },
          }),
        }) as Response,
    );
    vi.stubGlobal("fetch", fetchMock);
    const { getStationCoords } = await loadStationCoords();

    const coords = await getStationCoords(
      "de:05124:11376",
      "Wuppertal Hbf",
      "vrr",
    );

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      "/vrr/XML_STOPFINDER_REQUEST",
    );
    expect(coords).toEqual({ lat: 51.25508, lng: 7.149323 });
  });
});
