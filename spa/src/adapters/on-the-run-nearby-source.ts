import type { NearbyStationRepository } from "../domain/ports/nearby-station-repository.js";
import { BvgStationRepository } from "./bvg/bvg-station-repository.js";
import { MvgStationRepository } from "./mvg/mvg-station-repository.js";
import { UnsupportedNearbyStationRepository } from "./unsupported-nearby-station-repository.js";
import { VbbStationRepository } from "./vbb/vbb-station-repository.js";
import { VrrStationRepository } from "./vrr/vrr-station-repository.js";
import { adapterForCoordinates } from "./region-provider.js";

/**
 * Where the stops around the user come from, and therefore which API answers
 * for their departures: a stop id only means something to its own adapter.
 */
export interface NearbySource {
  readonly adapter: string;
  readonly repository: NearbyStationRepository;
}

/** The source for one position; the Next to me page asks it on every poll. */
export type NearbySourceResolver = (
  latitude: number,
  longitude: number,
) => NearbySource;

interface Coordinates {
  latitude: number;
  longitude: number;
}

/** Adapters that can find stops near a coordinate. MVG is the default network. */
const NEARBY_FINDERS: Record<
  string,
  (proxyUrl?: string) => NearbyStationRepository
> = {
  mvg: () => new MvgStationRepository(),
  vbb: () => new VbbStationRepository(),
  bvg: (proxyUrl) => new BvgStationRepository(proxyUrl),
  vrr: (proxyUrl) => new VrrStationRepository(proxyUrl),
};

/** "auto" asks the position to choose; an empty list means the same. */
const AUTOMATIC = "auto";

function sourceFor(adapter: string, proxyUrl?: string): NearbySource {
  return { adapter, repository: NEARBY_FINDERS[adapter](proxyUrl) };
}

/**
 * The first configured adapter that can look stops up grounds the page; the
 * rest of `use_adapters` is irrelevant here because the stops it finds are
 * fetched from that same API.
 *
 * With no adapter named, or with "auto", the position decides: Brandenburg
 * (including Berlin) is VBB and Bavaria is MVG; anywhere else falls back to
 * MVG, the default network.
 */
export function nearbySourceFor(
  useAdapters: readonly string[] | undefined,
  position?: Coordinates,
  proxyUrl?: string,
): NearbySource {
  const requested = (useAdapters ?? []).map((adapter) => adapter.toLowerCase());
  const named = requested.filter((name) => name !== AUTOMATIC);
  const wantsAutomatic =
    requested.length === 0 || requested.includes(AUTOMATIC);

  if (wantsAutomatic && position) {
    const regional = adapterForCoordinates(
      position.latitude,
      position.longitude,
    );
    if (regional) {
      return sourceFor(regional, proxyUrl);
    }
  }

  const adapter = named.find((name) => name in NEARBY_FINDERS);
  if (adapter) {
    return sourceFor(adapter, proxyUrl);
  }

  if (named.length > 0) {
    return {
      adapter: named[0],
      repository: new UnsupportedNearbyStationRepository(
        named,
        Object.keys(NEARBY_FINDERS),
      ),
    };
  }

  return sourceFor("mvg", proxyUrl);
}

/** Resolves the source for the position the browser reports on each poll. */
export function nearbySourceResolver(
  useAdapters: readonly string[] | undefined,
  proxyUrl?: string,
): NearbySourceResolver {
  return (latitude, longitude) =>
    nearbySourceFor(useAdapters, { latitude, longitude }, proxyUrl);
}
