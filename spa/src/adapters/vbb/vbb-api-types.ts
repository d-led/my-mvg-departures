// Types for VBB API responses (v6.bvg.transport.rest)

export interface VbbApiLine {
  name?: string;
  id?: string;
  product?: string;
}

export interface VbbApiDestination {
  name?: string;
}

export interface VbbApiRemark {
  type?: string;
  summary?: string;
  text?: string;
}

export interface VbbApiDeparture {
  when?: string; // ISO 8601 datetime string
  plannedWhen?: string; // ISO 8601 datetime string
  line?: VbbApiLine;
  direction?: string;
  destination?: VbbApiDestination;
  platform?: string | number;
  plannedPlatform?: string | number;
  cancelled?: boolean;
  realtime?: boolean;
  remarks?: (VbbApiRemark | string)[];
}

export interface VbbApiResponse {
  departures?: VbbApiDeparture[];
}

export interface VbbApiLocation {
  /** `stop` for a platform or station, `location` for an address, `poi` for a place. */
  type?: string;
  id?: string;
  name?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
  /** Metres from the searched coordinate. */
  distance?: number;
}
