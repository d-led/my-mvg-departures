// Types for the VRR HAFAS EFA JSON responses (XML_DM_REQUEST / XML_STOPFINDER_REQUEST).
// EFA's XML-to-JSON wrapping returns a single object where a list was expected,
// so every list is read through `asArray`.

export interface VrrDateTime {
  year?: string;
  month?: string;
  day?: string;
  hour?: string;
  minute?: string;
}

export interface VrrServingLine {
  number?: string;
  direction?: string;
  motType?: string;
  trainType?: string;
  trainNum?: string;
  name?: string;
  delay?: string;
  realtime?: string;
  hints?: Array<{ content?: string } | string>;
}

export interface VrrApiDeparture {
  dateTime?: VrrDateTime;
  servingLine?: VrrServingLine;
  platform?: string;
  platformName?: string;
  realtimeStatus?: string;
  stopID?: string;
  stopName?: string;
}

export interface VrrDepartureMonitorResponse {
  departureList?: VrrApiDeparture | VrrApiDeparture[] | null;
}

export interface VrrStopRef {
  id?: string;
  gid?: string;
  place?: string;
  /** `"longitude,latitude"` in WGS84[DD.ddddd]. */
  coords?: string;
}

export interface VrrStopFinderPoint {
  name?: string;
  type?: string;
  ref?: VrrStopRef;
}

export interface VrrAssignedStop {
  stopID?: string;
  gid?: string;
  name?: string;
  nameWithPlace?: string;
  place?: string;
  /** Longitude. */
  x?: string;
  /** Latitude. */
  y?: string;
  /** Metres from the searched coordinate. */
  distance?: string;
}

export interface VrrStopFinderResponse {
  stopFinder?: {
    points?: VrrStopFinderPoint | VrrStopFinderPoint[] | null;
    itdOdvAssignedStops?: VrrAssignedStop | VrrAssignedStop[] | null;
  };
}

export function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}
