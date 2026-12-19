import type { DepartureRepository } from "../../domain/ports/departure-repository.js";
import type { Departure } from "../../domain/models/departure.js";
import { createDeparture } from "../../domain/models/departure.js";
import { fetchWithTimeout } from "../../utils/http.js";
import { MVG_API_BASE } from "../provider-endpoints.js";
import type { MvgApiDeparture } from "./mvg-api-types.js";

export class MvgDepartureRepository implements DepartureRepository {
  private readonly baseUrl = `${MVG_API_BASE}/departures`;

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
    const transportTypes = "UBAHN,TRAM,SBAHN,BUS,REGIONAL_BUS,BAHN";
    const url = `${this.baseUrl}?globalId=${encodeURIComponent(stationId)}&limit=${limit}&transportTypes=${transportTypes}`;

    console.log(`[MVG API] Fetching: ${url}`);
    const response = await fetchWithTimeout(url, {
      headers: {
        accept: "application/json",
        "user-agent": "Mozilla/5.0",
      },
    });

    if (!response.ok) {
      throw new Error(
        `MVG API error: ${response.status} ${response.statusText}`,
      );
    }

    const results = await response.json();
    if (!Array.isArray(results)) {
      console.log(`[MVG API] Response is not an array for ${stationId}`);
      return [];
    }

    console.log(
      `[MVG API] Received ${results.length} departures for ${stationId}`,
    );
    return results.map((result) => this.parseDeparture(result));
  }

  private parseDeparture(result: MvgApiDeparture): Departure {
    // Match Python version exactly:
    // time = datetime.fromtimestamp(result["realtimeDepartureTime"] / 1000, tz=UTC)
    // Python always uses realtimeDepartureTime (no fallback)
    // Handle undefined case: if realtimeDepartureTime is missing, fall back to plannedDepartureTime
    if (result.realtimeDepartureTime === undefined) {
      throw new Error("realtimeDepartureTime is required but was undefined");
    }
    const time = new Date(result.realtimeDepartureTime);
    // planned_time = datetime.fromtimestamp(result["plannedDepartureTime"] / 1000, tz=UTC)
    const plannedTime = new Date(result.plannedDepartureTime);
    // delay_seconds = result.get("delayInMinutes", 0) * 60 if result.get("delayInMinutes") else 0
    // Match Python: if delayInMinutes exists, convert to seconds, otherwise None (not 0)
    const delaySeconds =
      result.delayInMinutes != null ? result.delayInMinutes * 60 : null;

    const transportTypeEnum = result.transportType ?? "";
    const lineName = result.label ?? "";

    // Infer transport type from line name if misclassified
    // Regional trains (RB, RE, etc.) are sometimes returned as BUS by MVG API
    let inferredTransportType = transportTypeEnum;
    if (transportTypeEnum === "BUS" || transportTypeEnum === "REGIONAL_BUS") {
      const lineUpper = lineName.toUpperCase();
      if (lineUpper.match(/^(RB|RE|IC|ICE|EC)\s*\d+/)) {
        // This is a train, not a bus
        inferredTransportType = "BAHN";
      }
    }

    const transportTypeMap: Record<string, string> = {
      UBAHN: "U-Bahn",
      SBAHN: "S-Bahn",
      BUS: "Bus",
      TRAM: "Tram",
      BAHN: "Bahn",
      REGIONAL_BUS: "Regionalbus",
    };
    const transportType =
      transportTypeMap[inferredTransportType] ?? inferredTransportType;

    const iconMap: Record<string, string> = {
      UBAHN: "mdi:subway",
      SBAHN: "mdi:subway-variant",
      BUS: "mdi:bus",
      TRAM: "mdi:tram",
      BAHN: "mdi:train",
      REGIONAL_BUS: "mdi:bus",
    };
    const icon = iconMap[inferredTransportType] ?? "";

    // Match Python: platform = result.get("platform")
    // Python model is int | None, but we store as string for display (Python converts to str when rendering)
    const platform = result.platform != null ? String(result.platform) : null;
    // Bus and tram departures have no platform: the station numbers their stands
    // instead, which is what the MVG app prints as "Bus stand N".
    const stopPosition =
      result.stopPositionNumber != null
        ? String(result.stopPositionNumber)
        : null;

    return createDeparture({
      time,
      plannedTime,
      delaySeconds,
      platform,
      stopPosition,
      platformChanged: result.platformChanged ?? false,
      isRealtime: result.realtime ?? false,
      line: result.label ?? "",
      destination: result.destination ?? "",
      transportType,
      icon,
      isCancelled: result.cancelled ?? false,
      messages: collectMessages(result),
      stopPointGlobalId: result.stopPointGlobalId ?? null,
    });
  }
}

/** Direct departure messages and incident infos, without duplicates. */
function collectMessages(result: MvgApiDeparture): string[] {
  const texts = [
    ...(result.messages ?? []),
    ...(result.infos ?? []).map((info) => info?.message),
  ];
  const seen = new Set<string>();
  const messages: string[] = [];

  for (const text of texts) {
    const message = typeof text === "string" ? text.trim() : "";
    if (message !== "" && !seen.has(message)) {
      seen.add(message);
      messages.push(message);
    }
  }

  return messages;
}
