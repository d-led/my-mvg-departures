import { describe, it, expect, vi } from "vitest";
import { DepartureGroupingService } from "../../src/application/services/departure-grouping-service.js";
import { createDeparture } from "../../src/domain/models/departure.js";
import { createStopConfiguration } from "../../src/domain/models/stop-configuration.js";
import type { DepartureRepository } from "../../src/domain/ports/departure-repository.js";

describe("DepartureGroupingService", () => {
  const mockRepository: DepartureRepository = {
    getDepartures: vi.fn(),
  };

  const service = new DepartureGroupingService(mockRepository);

  it("asks the repository for the configured fetch window", async () => {
    const getDepartures = vi.fn().mockResolvedValue([]);
    const service = new DepartureGroupingService({ getDepartures });

    await service.getGroupedDepartures(
      createStopConfiguration({
        stationId: "de:09162:1110",
        stationName: "Giesing",
      }),
    );

    expect(getDepartures).toHaveBeenCalledWith("de:09162:1110", {
      limit: 50,
      offsetMinutes: 0,
      durationMinutes: 120,
    });
  });

  it("widens the fetch window so a long hours-in-advance horizon is covered", async () => {
    const getDepartures = vi.fn().mockResolvedValue([]);
    const service = new DepartureGroupingService({ getDepartures });

    await service.getGroupedDepartures(
      createStopConfiguration({
        stationId: "de:09162:1110",
        stationName: "Giesing",
        maxDeparturesFetch: 10,
        fetchMaxMinutesInAdvance: 30,
        departureLeewayMinutes: 5,
        maxHoursInAdvance: 3,
      }),
    );

    expect(getDepartures).toHaveBeenCalledWith("de:09162:1110", {
      limit: 90,
      offsetMinutes: 5,
      durationMinutes: 180,
    });
  });

  it("returns the grouped departures the repository gave it", async () => {
    const now = new Date();
    const departure = createDeparture({
      time: new Date(now.getTime() + 300000),
      plannedTime: new Date(now.getTime() + 300000),
      line: "U6",
      destination: "Garching-Forschungszentrum",
      transportType: "U-Bahn",
    });
    const getDepartures = vi.fn().mockResolvedValue([departure]);
    const service = new DepartureGroupingService({ getDepartures });

    const groups = await service.getGroupedDepartures(
      createStopConfiguration({
        stationId: "de:09162:1110",
        stationName: "Giesing",
        directionMappings: {
          "->Garching": ["U6 Garching-Forschungszentrum"],
        },
      }),
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].departures).toEqual([departure]);
  });

  it("should group departures by direction", () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "U6",
        destination: "Garching-Forschungszentrum",
        transportType: "U-Bahn",
      }),
      createDeparture({
        time: new Date(now.getTime() + 600000),
        plannedTime: new Date(now.getTime() + 600000),
        line: "U6",
        destination: "Garching-Forschungszentrum",
        transportType: "U-Bahn",
      }),
    ];

    const stopConfig = createStopConfiguration({
      stationId: "de:09162:1110",
      stationName: "Giesing",
      directionMappings: {
        "->Garching": ["U6 Garching-Forschungszentrum"],
      },
    });

    const groups = service.groupDepartures(departures, stopConfig);

    expect(groups).toHaveLength(1);
    expect(groups[0].directionName).toBe("->Garching");
    expect(groups[0].departures).toHaveLength(2);
  });

  it("applies word replacements before grouping and matching", () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "Schwebebahn",
        destination: "W-Vohwinkel Schwebebahn",
        transportType: "Bahn",
      }),
    ];
    const stopConfig = createStopConfiguration({
      stationId: "de:05124:11376",
      stationName: "Wuppertal Hbf",
      directionMappings: { "->Vohwinkel": ["Bahn W-Vohwinkel"] },
    });

    const groups = service.groupDepartures(departures, stopConfig, new Date(), {
      "\\s*Schwebebahn\\s*": "",
    });

    expect(groups).toHaveLength(1);
    expect(groups[0].directionName).toBe("->Vohwinkel");
    expect(groups[0].departures[0]).toMatchObject({
      line: "",
      destination: "W-Vohwinkel",
    });
  });

  it("matches a direction when the mode has no line number", () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "",
        destination: "W-Vohwinkel",
        transportType: "Bahn",
      }),
      createDeparture({
        time: new Date(now.getTime() + 600000),
        plannedTime: new Date(now.getTime() + 600000),
        line: "",
        destination: "W-Oberbarmen Bf",
        transportType: "Bahn",
      }),
      createDeparture({
        time: new Date(now.getTime() + 900000),
        plannedTime: new Date(now.getTime() + 900000),
        line: "622",
        destination: "W-Oberbarmen Bf",
        transportType: "Bus",
      }),
    ];
    const stopConfig = createStopConfiguration({
      stationId: "de:05124:11376",
      stationName: "Wuppertal Hbf",
      directionMappings: {
        "->Vohwinkel": ["Bahn W-Vohwinkel"],
        "->Oberbarmen": ["Bahn W-Oberbarmen"],
      },
      showUngrouped: true,
      ungroupedTitle: "Busse",
    });

    const groups = service.groupDepartures(departures, stopConfig);

    expect(
      groups.map((group) => ({
        direction: group.directionName,
        lines: group.departures.map((departure) => departure.destination),
      })),
    ).toEqual([
      { direction: "->Vohwinkel", lines: ["W-Vohwinkel"] },
      { direction: "->Oberbarmen", lines: ["W-Oberbarmen Bf"] },
      { direction: "Busse", lines: ["W-Oberbarmen Bf"] },
    ]);
  });

  it("remembers which API a group's stop belongs to", () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "U2",
        destination: "Pankow",
        transportType: "U-Bahn",
      }),
    ];

    const groups = service.groupDepartures(
      departures,
      createStopConfiguration({
        stationId: "900100003",
        stationName: "Alexanderplatz",
        apiProvider: "vbb",
        showUngrouped: true,
      }),
    );

    expect(groups[0].apiProvider).toBe("vbb");
  });

  it("hides the transport types the stop excludes", () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "ICE 856",
        destination: "Köln Hbf",
        transportType: "Express",
      }),
      createDeparture({
        time: new Date(now.getTime() + 600000),
        plannedTime: new Date(now.getTime() + 600000),
        line: "S 8",
        destination: "Oberbarmen",
        transportType: "S-Bahn",
      }),
    ];
    const stopConfig = createStopConfiguration({
      stationId: "de:05124:11376",
      stationName: "Wuppertal Hbf",
      excludeTransportTypes: ["express"],
      showUngrouped: true,
    });

    const groups = service.groupDepartures(departures, stopConfig);

    expect(
      groups.flatMap((group) => group.departures).map((d) => d.line),
    ).toEqual(["S 8"]);
  });

  it("should filter excluded destinations", () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "54",
        destination: "Münchner Freiheit",
        transportType: "Tram",
      }),
      createDeparture({
        time: new Date(now.getTime() + 600000),
        plannedTime: new Date(now.getTime() + 600000),
        line: "U6",
        destination: "Garching-Forschungszentrum",
        transportType: "U-Bahn",
      }),
    ];

    const stopConfig = createStopConfiguration({
      stationId: "de:09162:1110",
      stationName: "Giesing",
      excludeDestinations: ["54"],
      showUngrouped: true,
    });

    const groups = service.groupDepartures(departures, stopConfig);

    // Should only have ungrouped U6 departure (54 is excluded)
    const allDepartures = groups.flatMap((g) => g.departures);
    expect(allDepartures.find((d) => d.line === "54")).toBeUndefined();
    // U6 should be in ungrouped if showUngrouped is true, or not present if false
    if (stopConfig.showUngrouped) {
      expect(allDepartures.find((d) => d.line === "U6")).toBeDefined();
    }
  });

  describe("platform_filter_routes", () => {
    const baseDepartures = (now: Date) => [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "54",
        destination: "Ostbahnhof",
        transportType: "Bus",
      }),
      createDeparture({
        time: new Date(now.getTime() + 600000),
        plannedTime: new Date(now.getTime() + 600000),
        line: "N44",
        destination: "Giesing",
        transportType: "Bus",
      }),
      createDeparture({
        time: new Date(now.getTime() + 900000),
        plannedTime: new Date(now.getTime() + 900000),
        line: "134",
        destination: "Marienplatz",
        transportType: "Bus",
      }),
    ];

    it("whitelists by line when platform_filter is not set", () => {
      const now = new Date();
      const stopConfig = createStopConfiguration({
        stationId: "de:09162:1129",
        stationName: "Am Harras",
        platformFilterRoutes: ["134", "54"],
        showUngrouped: true,
      });

      const groups = service.groupDepartures(baseDepartures(now), stopConfig);

      const allDepartures = groups.flatMap((g) => g.departures);
      expect(allDepartures.map((d) => d.line)).toEqual(["54", "134"]);
      expect(allDepartures.find((d) => d.line === "N44")).toBeUndefined();
    });

    it("uses exact line match: N44 is separate from 44", () => {
      const now = new Date();
      const departures = [
        ...baseDepartures(now),
        createDeparture({
          time: new Date(now.getTime() + 1200000),
          plannedTime: new Date(now.getTime() + 1200000),
          line: "44",
          destination: "Hauptbahnhof",
          transportType: "Bus",
        }),
      ];
      const stopConfig = createStopConfiguration({
        stationId: "de:09162:1129",
        stationName: "Am Harras",
        platformFilterRoutes: ["44"],
        showUngrouped: true,
      });

      const groups = service.groupDepartures(departures, stopConfig);

      const allDepartures = groups.flatMap((g) => g.departures);
      expect(allDepartures.map((d) => d.line)).toEqual(["44"]);
      expect(allDepartures.find((d) => d.line === "N44")).toBeUndefined();
    });

    it("shows all departures when platform_filter_routes is empty", () => {
      const now = new Date();
      const stopConfig = createStopConfiguration({
        stationId: "de:09162:1129",
        stationName: "Am Harras",
        platformFilterRoutes: [],
        showUngrouped: true,
      });

      const groups = service.groupDepartures(baseDepartures(now), stopConfig);

      const allDepartures = groups.flatMap((g) => g.departures);
      expect(allDepartures.map((d) => d.line)).toEqual(["54", "N44", "134"]);
    });

    it("shows no departures when none match the whitelist", () => {
      const now = new Date();
      const stopConfig = createStopConfiguration({
        stationId: "de:09162:1129",
        stationName: "Am Harras",
        platformFilterRoutes: ["U6", "S1"],
        showUngrouped: true,
      });

      const groups = service.groupDepartures(baseDepartures(now), stopConfig);

      const allDepartures = groups.flatMap((g) => g.departures);
      expect(allDepartures).toHaveLength(0);
    });

    it("filters by the bus or tram stand when the departure has no rail platform", () => {
      const now = new Date();
      const departures = [
        createDeparture({
          time: new Date(now.getTime() + 300000),
          plannedTime: new Date(now.getTime() + 300000),
          line: "143",
          destination: "Neu-Westend, Brixplatz",
          transportType: "Bus",
          stopPosition: "7",
        }),
        createDeparture({
          time: new Date(now.getTime() + 600000),
          plannedTime: new Date(now.getTime() + 600000),
          line: "M43",
          destination: "S Ostkreuz",
          transportType: "Bus",
          stopPosition: "2",
        }),
      ];
      const stopConfig = createStopConfiguration({
        stationId: "900044201",
        stationName: "U Berliner Str.",
        stopPositionFilter: 7,
        showUngrouped: true,
      });
      const platformConfig = createStopConfiguration({
        stationId: "900044201",
        stationName: "U Berliner Str.",
        platformFilter: 7,
        showUngrouped: true,
      });

      const groups = service.groupDepartures(departures, stopConfig);
      const platformGroups = service.groupDepartures(
        departures,
        platformConfig,
      );

      expect(groups.flatMap((g) => g.departures).map((d) => d.line)).toEqual([
        "143",
      ]);
      expect(platformGroups).toEqual([]);
    });

    it("matches string platform labels and whole values only", () => {
      const now = new Date();
      const departures = [
        createDeparture({
          time: new Date(now.getTime() + 300000),
          plannedTime: new Date(now.getTime() + 300000),
          line: "Schwebebahn",
          destination: "W-Oberbarmen Bf",
          transportType: "Bahn",
          platform: "S1",
        }),
        createDeparture({
          time: new Date(now.getTime() + 600000),
          plannedTime: new Date(now.getTime() + 600000),
          line: "S8",
          destination: "Wuppertal Oberbarmen",
          transportType: "S-Bahn",
          platform: "1",
        }),
        createDeparture({
          time: new Date(now.getTime() + 900000),
          plannedTime: new Date(now.getTime() + 900000),
          line: "RE4",
          destination: "Dortmund Hbf",
          transportType: "Regional",
          platform: "11",
        }),
      ];

      const schwebebahn = service.groupDepartures(
        departures,
        createStopConfiguration({
          stationId: "de:05124:11376",
          stationName: "Wuppertal Hbf",
          platformFilter: "S1",
          showUngrouped: true,
        }),
      );
      const platformOne = service.groupDepartures(
        departures,
        createStopConfiguration({
          stationId: "de:05124:11376",
          stationName: "Wuppertal Hbf",
          platformFilter: 1,
          showUngrouped: true,
        }),
      );

      expect(
        schwebebahn.flatMap((g) => g.departures).map((d) => d.line),
      ).toEqual(["Schwebebahn"]);
      expect(
        platformOne.flatMap((g) => g.departures).map((d) => d.line),
      ).toEqual(["S8"]);
    });

    it("applies the platform filter to the rest group as well", () => {
      const now = new Date();
      const departures = [
        createDeparture({
          time: new Date(now.getTime() + 300000),
          plannedTime: new Date(now.getTime() + 300000),
          line: "U7",
          destination: "Rudow",
          transportType: "U-Bahn",
          platform: "1",
        }),
        createDeparture({
          time: new Date(now.getTime() + 600000),
          plannedTime: new Date(now.getTime() + 600000),
          line: "U7",
          destination: "Rathaus Spandau",
          transportType: "U-Bahn",
          platform: "2",
        }),
      ];
      const stopConfig = createStopConfiguration({
        stationId: "900044201",
        stationName: "U Berliner Str.",
        platformFilter: 1,
        directionMappings: { "->Rudow": ["U7 Rudow"] },
        showUngrouped: true,
        ungroupedTitle: "Rest",
      });

      const groups = service.groupDepartures(departures, stopConfig);

      expect(groups.map((g) => g.directionName)).toEqual(["->Rudow"]);
      expect(groups.flatMap((g) => g.departures)).toHaveLength(1);
    });

    it("with platform_filter set: routes not in platform_filter_routes bypass platform check", () => {
      const now = new Date();
      const departures = [
        createDeparture({
          time: new Date(now.getTime() + 300000),
          plannedTime: new Date(now.getTime() + 300000),
          line: "54",
          destination: "Ostbahnhof",
          transportType: "Bus",
          platform: "7",
        }),
        createDeparture({
          time: new Date(now.getTime() + 600000),
          plannedTime: new Date(now.getTime() + 600000),
          line: "N44",
          destination: "Giesing",
          transportType: "Bus",
          platform: "8",
        }),
      ];
      const stopConfig = createStopConfiguration({
        stationId: "de:09162:1129",
        stationName: "Am Harras",
        platformFilter: 7,
        platformFilterRoutes: ["54"],
        showUngrouped: true,
      });

      const groups = service.groupDepartures(departures, stopConfig);

      const allDepartures = groups.flatMap((g) => g.departures);
      expect(allDepartures.map((d) => d.line)).toEqual(["54", "N44"]);
      expect(allDepartures.find((d) => d.line === "54")?.platform).toBe("7");
      expect(allDepartures.find((d) => d.line === "N44")?.platform).toBe("8");
    });
  });

  it("should limit departures per route", () => {
    const now = new Date();
    const departures = Array.from({ length: 5 }, (_, i) =>
      createDeparture({
        time: new Date(now.getTime() + (i + 1) * 300000),
        plannedTime: new Date(now.getTime() + (i + 1) * 300000),
        line: "U6",
        destination: "Garching-Forschungszentrum",
        transportType: "U-Bahn",
      }),
    );

    const stopConfig = createStopConfiguration({
      stationId: "de:09162:1110",
      stationName: "Giesing",
      maxDeparturesPerRoute: 2,
      directionMappings: {
        "->Garching": ["U6 Garching-Forschungszentrum"],
      },
    });

    const groups = service.groupDepartures(departures, stopConfig);

    expect(groups[0].departures).toHaveLength(2);
  });
});
