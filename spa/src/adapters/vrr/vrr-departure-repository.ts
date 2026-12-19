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
    const delayMinutes = Number(line.delay);
    const hasDelay =
      Number.isFinite(delayMinutes) && delayMinutes > 0 && delayMinutes < 9999;
    const time = new Date(
      plannedTime.getTime() + (hasDelay ? delayMinutes * 60_000 : 0),
    );
    const platform = (item.platform ?? item.platformName ?? "").trim();

    return createDeparture({
      time,
      plannedTime,
      delaySeconds: hasDelay ? delayMinutes * 60 : null,
      platform: platform === "" ? null : platform,
      isRealtime: line.realtime === "1" || hasDelay,
      line: this.lineName(line),
      destination: line.direction ?? "",
      transportType: this.transportType(line),
      isCancelled: item.realtimeStatus === "DEPARTURE_CANCELLED",
      messages: asArray(line.hints)
        .map((hint) => (typeof hint === "string" ? hint : hint?.content))
        .map((content) => content?.trim() ?? "")
        .filter((content) => content !== ""),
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

  /** EFA sometimes appends the train's descriptive name ("IC 2048 InterCity"). */
  private lineName(line: VrrServingLine): string {
    const number = (line.number ?? "").trim();
    const trainType = (line.trainType ?? "").trim();
    const trainNum = (line.trainNum ?? "").trim();
    if (trainType !== "" && trainNum !== "") {
      return `${trainType} ${trainNum}`;
    }
    const match = /^([A-Z]+)\s+(\d+)\b/.exec(number);
    if (match && trainType !== "") {
      return `${match[1]} ${match[2]}`;
    }
    return number !== "" ? number : (line.name ?? "").trim();
  }

  private transportType(line: VrrServingLine): string {
    const name = (line.name ?? "").toLowerCase();
    const trainType = (line.trainType ?? "").toUpperCase();
    if (name === "bus" || name === "regionalbus" || line.motType === "5") {
      return "Bus";
    }
    if (name === "s-bahn" || line.motType === "1") {
      return "S-Bahn";
    }
    if (name === "u-bahn" || line.motType === "2") {
      return "U-Bahn";
    }
    if (
      name.includes("tram") ||
      name.includes("stadtbahn") ||
      name === "straßenbahn" ||
      line.motType === "3" ||
      line.motType === "4"
    ) {
      return "Tram";
    }
    if (name === "regionalzug" || name === "regional") {
      return "Regional";
    }
    if (name === "zug") {
      return /^(IC|ICE|EC|ECE|TGV|RJ|RJX)/.test(trainType) ? "Express" : "Bahn";
    }
    return "Bahn";
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}
