import { describe, it, expect, vi, beforeEach } from "vitest";
import { VbbDepartureRepository } from "../../src/adapters/vbb/vbb-departure-repository.js";

describe("VbbDepartureRepository", () => {
  let repository: VbbDepartureRepository;

  beforeEach(() => {
    repository = new VbbDepartureRepository();
    vi.clearAllMocks();
  });

  it("should fetch departures from VBB API", async () => {
    const now = new Date();
    const departureTime = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes from now

    const mockResponse = {
      departures: [
        {
          when: departureTime.toISOString(),
          plannedWhen: departureTime.toISOString(),
          line: {
            name: "U5",
            product: "subway",
          },
          direction: "Hauptbahnhof",
          platform: "1",
          cancelled: false,
          realtime: true,
          remarks: [],
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    });

    const departures = await repository.getDepartures("900000009102");

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(
        "v6.bvg.transport.rest/stops/900000009102/departures",
      ),
      expect.any(Object),
    );
    expect(departures).toHaveLength(1);
    expect(departures[0].line).toBe("U5");
    expect(departures[0].transportType).toBe("U-Bahn");
    expect(departures[0].destination).toBe("Hauptbahnhof");
    expect(departures[0].platform).toBe("1");
  });

  it("reports API errors so callers can retry and surface them", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    });

    await expect(repository.getDepartures("900000009102")).rejects.toThrow(
      "VBB API error: 500 Internal Server Error",
    );
  });

  it("should parse delay correctly", async () => {
    const now = new Date();
    const plannedTime = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes from now
    const actualTime = new Date(now.getTime() + 10 * 60 * 1000); // 10 minutes from now (5 min delay)

    const mockResponse = {
      departures: [
        {
          when: actualTime.toISOString(),
          plannedWhen: plannedTime.toISOString(),
          line: {
            name: "S1",
            product: "suburban",
          },
          direction: "Potsdam",
          platform: "2",
          cancelled: false,
          realtime: true,
          remarks: [],
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    });

    const departures = await repository.getDepartures("900000009102");

    expect(departures[0].delaySeconds).toBe(300); // 5 minutes = 300 seconds
    expect(departures[0].transportType).toBe("S-Bahn");
  });

  it("keeps warning remarks as clean text and ignores static hints", async () => {
    const when = new Date().toISOString();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        departures: [
          {
            when,
            plannedWhen: when,
            line: { name: "S5", product: "suburban" },
            direction: "Potsdam",
            platform: "4",
            remarks: [
              { type: "hint", code: "FK", text: "Bicycle conveyance" },
              {
                type: "warning",
                summary: "Disruption.",
                text: 'Following a police operation &amp; delays.\n<a href="https://example.test">Mehr</a>',
              },
            ],
          },
        ],
      }),
    });

    const [departure] = await repository.getDepartures("900100003");

    expect(departure.messages).toEqual([
      "Following a police operation & delays.",
    ]);
  });

  it("notes a platform that differs from the planned platform", async () => {
    const when = new Date().toISOString();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        departures: [
          {
            when,
            plannedWhen: when,
            line: { name: "U5", product: "subway" },
            direction: "Hauptbahnhof",
            platform: "3",
            plannedPlatform: "4",
            remarks: [],
          },
        ],
      }),
    });

    const [departure] = await repository.getDepartures("900100003");

    expect(departure.platformChanged).toBe(true);
    expect(departure.platform).toBe("3");
  });

  it("leaves a matching planned platform unmarked", async () => {
    const when = new Date().toISOString();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        departures: [
          {
            when,
            plannedWhen: when,
            line: { name: "U5", product: "subway" },
            direction: "Hauptbahnhof",
            platform: "2 (U5)",
            plannedPlatform: "2 (U5)",
            remarks: [],
          },
        ],
      }),
    });

    const [departure] = await repository.getDepartures("900100003");

    expect(departure.platformChanged).toBe(false);
  });

  it("falls back to the destination name and unknown products", async () => {
    const when = new Date().toISOString();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        departures: [
          {
            when,
            plannedWhen: when,
            line: { product: "ferry" },
            destination: { name: "Wannsee" },
            remarks: ["Plain reason", "Plain reason", ""],
          },
          {
            when,
            plannedWhen: when,
            line: { name: "X1", product: "regionalExpress" },
            direction: "Airport",
            destination: { name: "Ignored" },
            remarks: [{ type: "warning", summary: "From summary" }, {}],
          },
          {
            when,
            plannedWhen: when,
            remarks: [null],
          },
          { line: { name: "U6" } },
        ],
      }),
    });

    const departures = await repository.getDepartures("900100003");

    expect(departures).toHaveLength(3);
    expect(departures[0]).toMatchObject({
      line: "",
      transportType: "Ferry",
      destination: "Wannsee",
      messages: ["Plain reason"],
    });
    expect(departures[1]).toMatchObject({
      line: "X1",
      transportType: "Regionalexpress",
      destination: "Airport",
      messages: ["From summary"],
    });
    expect(departures[2]).toMatchObject({
      transportType: "",
      destination: "",
      messages: [],
    });
  });

  it("reads a Berlin bus stand as the stand number, not as a platform", async () => {
    const mockResponse = {
      departures: [
        {
          when: new Date().toISOString(),
          plannedWhen: new Date().toISOString(),
          line: { name: "M49", product: "bus" },
          direction: "Staaken, Reimerweg",
          platform: "Pos. 5",
          plannedPlatform: "Pos. 5",
          cancelled: false,
          remarks: [],
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    });

    const [departure] = await repository.getDepartures("900023201");

    expect(departure.platform).toBeNull();
    expect(departure.stopPosition).toBe("5");
  });
});
