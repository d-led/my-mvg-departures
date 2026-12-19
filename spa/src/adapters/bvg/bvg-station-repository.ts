import type {
  NearbyStation,
  NearbyStationRepository,
} from "../../domain/ports/nearby-station-repository.js";
import type {
  StationLocation,
  StationSearchRepository,
} from "../../domain/ports/station-search-repository.js";
import { fetchWithTimeout } from "../../utils/http.js";
import { bvgSearchBase } from "../provider-endpoints.js";

const DE_SEGMENT = "de";

interface BvgApiLocation {
  name?: string;
  type?: string;
  latitude?: string;
  longitude?: string;
  /** `A=1@O=…@X=…@Y=…@L=<IBNR>@…@`; the IBNR is what departures are addressed by. */
  id?: string;
}

/**
 * Stops from the official BVG search API. `www.bvg.de` sends no CORS header,
 * so this adapter calls it through the CORS proxy (`/bvg`). Stop ids are the
 * IBNR inside the API's location id; the VBB departure endpoint understands
 * those directly.
 */
export class BvgStationRepository
  implements NearbyStationRepository, StationSearchRepository
{
  constructor(private readonly proxyUrl?: string) {}

  async getNearbyStations(
    latitude: number,
    longitude: number,
  ): Promise<NearbyStation[]> {
    const url = new URL(
      `${bvgSearchBase(this.proxyUrl)}/locations/byCoordinates/${DE_SEGMENT}`,
    );
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));

    const locations = await this.fetchLocations(url);
    return locations.flatMap((location) => {
      const station = toStationLocation(location);
      return station
        ? [
            {
              id: station.id,
              name: station.name,
              latitude: station.latitude,
              longitude: station.longitude,
            },
          ]
        : [];
    });
  }

  async searchStations(query: string): Promise<StationLocation[]> {
    const trimmed = query.trim();
    if (trimmed === "") {
      return [];
    }
    const url = new URL(
      `${bvgSearchBase(this.proxyUrl)}/locations/byName/${DE_SEGMENT}`,
    );
    url.searchParams.set("input", trimmed);

    const locations = await this.fetchLocations(url);
    return locations.flatMap((location) => {
      const station = toStationLocation(location);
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

  private async fetchLocations(url: URL): Promise<BvgApiLocation[]> {
    console.log(`[BVG API] Fetching: ${url.toString()}`);
    const response = await fetchWithTimeout(url.toString(), {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
    });
    if (!response.ok) {
      throw new Error(
        `BVG API error: ${response.status} ${response.statusText}`,
      );
    }
    const data = await response.json();
    return Array.isArray(data) ? (data as BvgApiLocation[]) : [];
  }
}

function ibnrOf(id: string | undefined): string | undefined {
  return /@L=(\d+)@/.exec(id ?? "")?.[1];
}

function toStationLocation(raw: BvgApiLocation): StationLocation | null {
  const id = ibnrOf(raw.id);
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (
    !id ||
    !raw.name ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }
  return { id, name: raw.name, place: "", latitude, longitude };
}
