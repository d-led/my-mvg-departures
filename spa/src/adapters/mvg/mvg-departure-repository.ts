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
    // Match Python version exactly: realtimeDepartureTime is required.
    if (result.realtimeDepartureTime === undefined) {
      throw new Error("realtimeDepartureTime is required but was undefined");
    }
    const delaySeconds =
      result.delayInMinutes != null ? result.delayInMinutes * 60 : null;
    const { transportType, icon } = describeTransport(result);

    return createDeparture({
      time: new Date(result.realtimeDepartureTime),
      plannedTime: new Date(result.plannedDepartureTime),
      delaySeconds,
      platform: optionalText(result.platform),
      // Bus and tram departures have no platform: the station numbers their stands
      // instead, which is what the MVG app prints as "Bus stand N".
      stopPosition: optionalText(result.stopPositionNumber),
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

const TRANSPORT_TYPES: Record<string, string> = {
  UBAHN: "U-Bahn",
  SBAHN: "S-Bahn",
  BUS: "Bus",
  TRAM: "Tram",
  BAHN: "Bahn",
  REGIONAL_BUS: "Regionalbus",
};

const TRANSPORT_ICONS: Record<string, string> = {
  UBAHN: "mdi:subway",
  SBAHN: "mdi:subway-variant",
  BUS: "mdi:bus",
  TRAM: "mdi:tram",
  BAHN: "mdi:train",
  REGIONAL_BUS: "mdi:bus",
};

/** Regional trains are sometimes returned as BUS by the MVG API. */
function inferTransportType(result: MvgApiDeparture): string {
  const raw = result.transportType ?? "";
  const isBus = raw === "BUS" || raw === "REGIONAL_BUS";
  const line = (result.label ?? "").toUpperCase();
  return isBus && /^(RB|RE|IC|ICE|EC)\s*\d+/.test(line) ? "BAHN" : raw;
}

function describeTransport(result: MvgApiDeparture): {
  transportType: string;
  icon: string;
} {
  const inferred = inferTransportType(result);
  return {
    transportType: TRANSPORT_TYPES[inferred] ?? inferred,
    icon: TRANSPORT_ICONS[inferred] ?? "",
  };
}

function optionalText(
  value: string | number | null | undefined,
): string | null {
  return value != null ? String(value) : null;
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
