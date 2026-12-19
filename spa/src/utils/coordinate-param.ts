export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * Reads `?coord=<latitude>,<longitude>` from a URL query string.
 *
 * Accepts the decimal pair Google Maps copies, e.g.
 * `52.48755504398891, 13.323539264493913`, with optional whitespace around
 * the comma. Anything that is not two valid WGS84 coordinates is ignored.
 */
export function parseCoordinateParam(search: string): GeoCoordinates | null {
  const raw = new globalThis.URLSearchParams(search).get("coord");
  return raw === null ? null : parseCoordinatePair(raw);
}

const DECIMAL_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

export function parseCoordinatePair(raw: string): GeoCoordinates | null {
  const parts = raw.split(",");
  if (parts.length !== 2) {
    return null;
  }

  const latitudeText = parts[0].trim();
  const longitudeText = parts[1].trim();
  if (
    !DECIMAL_NUMBER.test(latitudeText) ||
    !DECIMAL_NUMBER.test(longitudeText)
  ) {
    return null;
  }

  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return null;
  }

  return { latitude, longitude };
}
