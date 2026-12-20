import { describe, it, expect, vi, afterEach } from "vitest";
import { VrrDepartureRepository } from "../../src/adapters/vrr/vrr-departure-repository.js";
import { CORS_PROXY_BASE_URL } from "../../src/adapters/provider-endpoints.js";

const STATION_ID = "de:05124:11376"; // Wuppertal Hbf

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    statusText: ok ? "OK" : "Internal Server Error",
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

function vrrDateTime(
  year: string,
  month: string,
  day: string,
  hour: string,
  minute: string,
) {
  return { year, month, day, hour, minute };
}

describe("VrrDepartureRepository", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the configured CORS proxy when one is set", async () => {
    const fetchMock = stubFetch({ departureList: [] });

    await new VrrDepartureRepository("https://proxy.example/").getDepartures(
      STATION_ID,
    );

    expect(String(fetchMock.mock.calls[0]![0])).toContain(
      "https://proxy.example/vrr/XML_DM_REQUEST",
    );
  });

  it("asks the VRR departure monitor through the CORS proxy", async () => {
    const fetchMock = stubFetch({ departureList: [] });

    await new VrrDepartureRepository().getDepartures(STATION_ID, {
      limit: 15,
      offsetMinutes: 30,
    });

    const requested = new URL(fetchMock.mock.calls[0]![0]);
    expect(`${requested.origin}${requested.pathname}`).toBe(
      `${CORS_PROXY_BASE_URL}/vrr/XML_DM_REQUEST`,
    );
    expect(Object.fromEntries(requested.searchParams)).toMatchObject({
      outputFormat: "JSON",
      language: "de",
      type_dm: "any",
      name_dm: STATION_ID,
      mode: "direct",
      useRealtime: "1",
      limit: "15",
      coordOutputFormat: "WGS84[DD.ddddd]",
    });
    expect(requested.searchParams.get("itdDate")).toMatch(/^\d{8}$/);
    expect(requested.searchParams.get("itdTime")).toMatch(/^\d{4}$/);
  });

  it("maps EFA's serving lines, dates and delays into departures", async () => {
    stubFetch({
      departureList: [
        {
          dateTime: vrrDateTime("2026", "12", "19", "17", "45"),
          servingLine: {
            number: "603",
            direction: "Wuppertal Hbf",
            motType: "5",
            name: "Bus",
            delay: "3",
            realtime: "1",
          },
          platform: "1",
        },
        {
          dateTime: vrrDateTime("2026", "12", "19", "17", "50"),
          servingLine: {
            number: "S 9",
            direction: "Haltern",
            motType: "1",
            name: "S-Bahn",
          },
          realtimeStatus: "DEPARTURE_CANCELLED",
        },
        {
          dateTime: vrrDateTime("2026", "12", "19", "18", "0"),
          servingLine: {
            number: "IC 2048 InterCity",
            trainType: "IC",
            trainNum: "2048",
            name: "Zug",
            motType: "15",
            direction: "Berlin Hbf",
            delay: "-9999",
          },
        },
        {
          dateTime: vrrDateTime("2026", "12", "19", "18", "5"),
          servingLine: {
            number: "",
            name: "Schwebebahn",
            motType: "11",
            direction: "W-Vohwinkel Schwebebahn",
          },
          platform: "S1",
        },
      ],
    });

    const departures = await new VrrDepartureRepository().getDepartures(
      STATION_ID,
    );

    expect(departures).toHaveLength(4);

    expect(departures[0]).toMatchObject({
      line: "603",
      destination: "Wuppertal Hbf",
      transportType: "Bus",
      platform: "1",
      delaySeconds: 180,
      isRealtime: true,
      isCancelled: false,
    });
    expect(departures[0]!.plannedTime).toEqual(new Date(2026, 11, 19, 17, 45));
    expect(departures[0]!.time).toEqual(new Date(2026, 11, 19, 17, 48));

    expect(departures[1]).toMatchObject({
      line: "S 9",
      transportType: "S-Bahn",
      isCancelled: true,
    });

    expect(departures[2]).toMatchObject({
      line: "IC 2048",
      transportType: "Express",
      delaySeconds: null,
      isRealtime: false,
    });

    expect(departures[3]).toMatchObject({
      line: "Schwebebahn",
      destination: "W-Vohwinkel Schwebebahn",
      transportType: "Bahn",
      platform: "S1",
    });
  });

  it("keeps the serving line's hints as messages", async () => {
    stubFetch({
      departureList: [
        {
          dateTime: vrrDateTime("2026", "12", "19", "17", "45"),
          servingLine: {
            number: "603",
            name: "Bus",
            motType: "5",
            direction: "Wuppertal Hbf",
            hints: [{ content: "Halt entfällt" }, "Ersatzverkehr"],
          },
        },
      ],
    });

    const [departure] = await new VrrDepartureRepository().getDepartures(
      STATION_ID,
    );

    expect(departure.messages).toEqual(["Halt entfällt", "Ersatzverkehr"]);
  });

  it("reads a single departure the EFA JSON wrapper sends as an object", async () => {
    stubFetch({
      departureList: {
        dateTime: vrrDateTime("2026", "12", "19", "17", "45"),
        servingLine: {
          number: "RE 7",
          name: "Regionalzug",
          motType: "13",
          direction: "Köln Hbf",
        },
      },
    });

    const departures = await new VrrDepartureRepository().getDepartures(
      STATION_ID,
    );

    expect(departures.map((departure) => departure.line)).toEqual(["RE 7"]);
    expect(departures[0]!.transportType).toBe("Regional");
  });

  it("maps the remaining transport types and platform names", async () => {
    stubFetch({
      departureList: [
        {
          dateTime: vrrDateTime("2026", "12", "19", "17", "45"),
          servingLine: { number: "U1", name: "U-Bahn", motType: "2" },
          platformName: "Gleis 2",
        },
        {
          dateTime: vrrDateTime("2026", "12", "19", "17", "46"),
          servingLine: {
            number: "Stadtbahn",
            name: "Stadtbahn",
            motType: "11",
          },
        },
        {
          dateTime: vrrDateTime("2026", "12", "19", "17", "47"),
          servingLine: {
            number: "RE 1",
            name: "Zug",
            trainType: "RE",
            trainNum: "1",
            hints: [{}, { content: " " }, { content: "Halt" }],
          },
        },
      ],
    });

    const departures = await new VrrDepartureRepository().getDepartures(
      STATION_ID,
    );

    expect(departures[0]).toMatchObject({
      transportType: "U-Bahn",
      platform: "Gleis 2",
    });
    expect(departures[1]).toMatchObject({ transportType: "Tram" });
    expect(departures[2]).toMatchObject({
      transportType: "Bahn",
      messages: ["Halt"],
    });
  });

  it("reports a failing API so callers can retry and surface it", async () => {
    stubFetch({}, false, 500);

    await expect(
      new VrrDepartureRepository().getDepartures(STATION_ID),
    ).rejects.toThrow("VRR API error: 500 Internal Server Error");
  });
});
