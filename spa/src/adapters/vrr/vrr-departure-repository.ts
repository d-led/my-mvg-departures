import type { DepartureRepository } from "../../domain/ports/departure-repository.js";
import type { Departure } from "../../domain/models/departure.js";
import { createDeparture } from "../../domain/models/departure.js";
import { fetchWithTimeout } from "../../utils/http.js";
import { vrrApiBase } from "../provider-endpoints.js";
import {
  asArray,
  type VrrApiDeparture,
  type VrrDateTime,
  type VrrDepartureMonitorResponse,
  type VrrServingLine,
} from "./vrr-api-types.js";

/**
 * Departures from a VRR HAFAS EFA departure monitor. The API sends no CORS
 * header, so the request goes through the CORS proxy (`/vrr`).
 */
export class VrrDepartureRepository implements DepartureRepository {
  constructor(private readonly proxyUrl?: string) {}

  async getDepartures(
    stationId: string,
    options?: {
      limit?: number;
      offsetMinutes?: number;
      transportTypes?: string[];
      durationMinutes?: number;
    },
  ): Promise<Departure[]> {
    const limit = options?.limit ?? 20;
    const url = new URL(`${vrrApiBase(this.proxyUrl)}/XML_DM_REQUEST`);
    url.searchParams.set("outputFormat", "JSON");
    url.searchParams.set("language", "de");
    url.searchParams.set("type_dm", "any");
    url.searchParams.set("name_dm", stationId);
    url.searchParams.set("mode", "direct");
    url.searchParams.set("useRealtime", "1");
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("coordOutputFormat", "WGS84[DD.ddddd]");

    const offsetMinutes = options?.offsetMinutes ?? 0;
    if (offsetMinutes > 0) {
      const when = new Date(Date.now() + offsetMinutes * 60_000);
      url.searchParams.set(
        "itdDate",
        `${when.getFullYear()}${pad2(when.getMonth() + 1)}${pad2(when.getDate())}`,
      );
      url.searchParams.set(
        "itdTime",
        `${pad2(when.getHours())}${pad2(when.getMinutes())}`,
      );
    }

    console.log(`[VRR API] Fetching: ${url.toString()}`);
    const response = await fetchWithTimeout(url.toString(), {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
    });

    if (!response.ok) {
      throw new Error(
        `VRR API error: ${response.status} ${response.statusText}`,
      );
    }

    const data = (await response.json()) as VrrDepartureMonitorResponse;
    const departures = asArray(data.departureList);
    console.log(
      `[VRR API] Received ${departures.length} departures for ${stationId}`,
    );

    return departures.flatMap((departure) => {
      const parsed = this.parseDeparture(departure);
      return parsed ? [parsed] : [];
    });
  }

  private parseDeparture(item: VrrApiDeparture): Departure | null {
    const plannedTime = this.parseDateTime(item.dateTime);
    if (!plannedTime) {
      return null;
    }

    const line = item.servingLine ?? {};
    const delaySeconds = delaySecondsOf(line);
    const time = new Date(plannedTime.getTime() + (delaySeconds ?? 0) * 1000);

    return createDeparture({
      time,
      plannedTime,
      delaySeconds,
      platform: platformOf(item),
      isRealtime: line.realtime === "1" || delaySeconds !== null,
      line: lineName(line),
      destination: line.direction ?? "",
      transportType: transportTypeOf(line),
      isCancelled: item.realtimeStatus === "DEPARTURE_CANCELLED",
      messages: hintMessages(line),
      stopPointGlobalId: null,
    });
  }

  private parseDateTime(dateTime: VrrDateTime | undefined): Date | null {
    if (!dateTime) {
      return null;
    }
    const year = Number(dateTime.year);
    const month = Number(dateTime.month);
    const day = Number(dateTime.day);
    const hour = Number(dateTime.hour);
    const minute = Number(dateTime.minute);
    if (![year, month, day, hour, minute].every(Number.isFinite)) {
      return null;
    }
    return new Date(year, month - 1, day, hour, minute);
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** EFA sometimes appends the train's descriptive name ("IC 2048 InterCity"). */
function lineName(line: VrrServingLine): string {
  const number = (line.number ?? "").trim();
  const trainType = (line.trainType ?? "").trim();
  const trainNum = (line.trainNum ?? "").trim();
  if (trainType !== "" && trainNum !== "") {
    return `${trainType} ${trainNum}`;
  }
  return numberName(number, trainType) ?? (line.name ?? "").trim();
}

function numberName(number: string, trainType: string): string | null {
  const match = /^([A-Z]+)\s+(\d+)\b/.exec(number);
  if (match && trainType !== "") {
    return `${match[1]} ${match[2]}`;
  }
  return number !== "" ? number : null;
}

function delaySecondsOf(line: VrrServingLine): number | null {
  const minutes = Number(line.delay);
  const usable = Number.isFinite(minutes) && minutes > 0 && minutes < 9999;
  return usable ? minutes * 60 : null;
}

function platformOf(item: VrrApiDeparture): string | null {
  const platform = (item.platform ?? item.platformName ?? "").trim();
  return platform === "" ? null : platform;
}

function hintMessages(line: VrrServingLine): string[] {
  return asArray(line.hints)
    .map((hint) => (typeof hint === "string" ? hint : hint?.content))
    .map((content) => content?.trim() ?? "")
    .filter((content) => content !== "");
}

function isBusLine(name: string, mot: string): boolean {
  return name === "bus" || name === "regionalbus" || mot === "5";
}

function isSbahnLine(name: string, mot: string): boolean {
  return name === "s-bahn" || mot === "1";
}

function isUbahnLine(name: string, mot: string): boolean {
  return name === "u-bahn" || mot === "2";
}

function isTramLine(name: string, mot: string): boolean {
  return (
    name.includes("tram") ||
    name.includes("stadtbahn") ||
    name === "straßenbahn" ||
    mot === "3" ||
    mot === "4"
  );
}

function isRegionalLine(name: string): boolean {
  return name === "regionalzug" || name === "regional";
}

function isExpressTrain(trainType: string): boolean {
  return /^(IC|ICE|EC|ECE|TGV|RJ|RJX)/.test(trainType);
}

function transportTypeOf(line: VrrServingLine): string {
  const name = (line.name ?? "").toLowerCase();
  const mot = line.motType ?? "";
  const rules: Array<[boolean, string]> = [
    [isBusLine(name, mot), "Bus"],
    [isSbahnLine(name, mot), "S-Bahn"],
    [isUbahnLine(name, mot), "U-Bahn"],
    [isTramLine(name, mot), "Tram"],
    [isRegionalLine(name), "Regional"],
  ];
  for (const [matches, type] of rules) {
    if (matches) {
      return type;
    }
  }
  if (name === "zug") {
    const trainType = (line.trainType ?? "").toUpperCase();
    return isExpressTrain(trainType) ? "Express" : "Bahn";
  }
  return "Bahn";
}
