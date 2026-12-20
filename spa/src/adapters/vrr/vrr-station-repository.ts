import type {
  NearbyStation,
  NearbyStationRepository,
} from "../../domain/ports/nearby-station-repository.js";
import type {
  StationLocation,
  StationSearchRepository,
} from "../../domain/ports/station-search-repository.js";
import { fetchWithTimeout } from "../../utils/http.js";
import { vrrApiBase } from "../provider-endpoints.js";
import {
  asArray,
  type VrrAssignedStop,
  type VrrStopFinderPoint,
  type VrrStopFinderResponse,
} from "./vrr-api-types.js";

const COORD_FORMAT = "WGS84[DD.ddddd]";

/**
 * Stops from VRR's HAFAS EFA stop finder (name search and coordinate search).
 * The API sends no CORS header, so requests go through the CORS proxy (`/vrr`).
 */
export class VrrStationRepository
  implements NearbyStationRepository, StationSearchRepository
{
  constructor(private readonly proxyUrl?: string) {}

  async getNearbyStations(
    latitude: number,
    longitude: number,
  ): Promise<NearbyStation[]> {
    const coordinate = `${longitude}:${latitude}:${COORD_FORMAT}`;
    const url = this.stopFinderUrl();
    url.searchParams.set("type_sf", "coord");
    url.searchParams.set("name_sf", coordinate);
    url.searchParams.set("coord", coordinate);
    url.searchParams.set("rMethod", "DISTANCEFROMCENTER");
    url.searchParams.set("anyMaxSizeHitList", "20");

    const data = await this.fetchStopFinder(url);
    return asArray(data.stopFinder?.itdOdvAssignedStops).flatMap((stop) => {
      const station = toNearbyStation(stop);
      return station ? [station] : [];
    });
  }

  async searchStations(query: string): Promise<StationLocation[]> {
    const trimmed = query.trim();
    if (trimmed === "") {
      return [];
    }

    const url = this.stopFinderUrl();
    url.searchParams.set("type_sf", "any");
    url.searchParams.set("name_sf", trimmed);
    url.searchParams.set("anyMaxSizeHitList", "10");

    const data = await this.fetchStopFinder(url);
    const points = asArray(data.stopFinder?.points).flatMap((point) => {
      const station = toStationLocation(point);
      return station ? [station] : [];
    });
    if (points.length > 0) {
      return points;
    }

    // Some EFA deployments answer a coordinate/id lookup only with the
    // assigned stops list; use it when the points list is empty.
    return asArray(data.stopFinder?.itdOdvAssignedStops).flatMap((stop) => {
      const station = toStationLocationFromAssigned(stop);
      return station ? [station] : [];
    });
  }

  async getStationByQuery(
    query: string,
    matchStationId?: string,
  ): Promise<StationLocation | null> {
    const stations = await this.searchStations(matchStationId ?? query);
    return (
      stations.find((station) => station.id === matchStationId) ??
      stations[0] ??
      null
    );
  }

  private stopFinderUrl(): URL {
    const url = new URL(`${vrrApiBase(this.proxyUrl)}/XML_STOPFINDER_REQUEST`);
    url.searchParams.set("outputFormat", "JSON");
    url.searchParams.set("language", "de");
    url.searchParams.set("coordOutputFormat", COORD_FORMAT);
    return url;
  }

  private async fetchStopFinder(url: URL): Promise<VrrStopFinderResponse> {
    const response = await fetchWithTimeout(url.toString(), {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
    });
    if (!response.ok) {
      throw new Error(
        `VRR API error: ${response.status} ${response.statusText}`,
      );
    }
    return (await response.json()) as VrrStopFinderResponse;
  }
}

function parseCoords(
  value: string | undefined,
): { latitude: number; longitude: number } | null {
  if (!value) {
    return null;
  }
  const [longitude, latitude] = value.split(",").map(Number);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return { latitude, longitude };
}

function toStationLocation(point: VrrStopFinderPoint): StationLocation | null {
  const ref = point.ref;
  const id = ref?.gid ?? "";
  const coordinates = parseCoords(ref?.coords);
  if (id === "" || !point.name || !coordinates) {
    return null;
  }
  return {
    id,
    name: point.name,
    place: ref?.place ?? "",
    ...coordinates,
  };
}

function assignedIdentity(
  stop: VrrAssignedStop,
): { id: string; name: string } | null {
  const id = stop.gid || stop.stopID || "";
  const name = stop.nameWithPlace || stop.name || "";
  return id !== "" && name !== "" ? { id, name } : null;
}

function assignedCoordinates(
  stop: VrrAssignedStop,
): { latitude: number; longitude: number } | null {
  const latitude = Number(stop.y);
  const longitude = Number(stop.x);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { latitude, longitude }
    : null;
}

function toNearbyStation(stop: VrrAssignedStop): NearbyStation | null {
  const identity = assignedIdentity(stop);
  const coordinates = assignedCoordinates(stop);
  if (!identity || !coordinates) {
    return null;
  }
  const distance = Number(stop.distance);
  return {
    ...identity,
    ...coordinates,
    distanceMeters: Number.isFinite(distance) ? distance : undefined,
  };
}

function toStationLocationFromAssigned(
  stop: VrrAssignedStop,
): StationLocation | null {
  const identity = assignedIdentity(stop);
  const coordinates = assignedCoordinates(stop);
  if (!identity || !coordinates) {
    return null;
  }
  return { ...identity, place: stop.place ?? "", ...coordinates };
}
