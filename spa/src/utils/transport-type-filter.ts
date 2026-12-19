import type { Departure } from "../domain/models/departure.js";

/** Keeps only departures whose transport type is not in the configured list. */
export function withoutExcludedTransportTypes(
  departures: Departure[],
  excludedTypes?: readonly string[],
): Departure[] {
  const excluded = new Set(
    (excludedTypes ?? [])
      .map((type) => type.trim().toLowerCase())
      .filter((type) => type !== ""),
  );
  if (excluded.size === 0) {
    return departures;
  }

  return departures.filter(
    (departure) => !excluded.has(departure.transportType.trim().toLowerCase()),
  );
}
