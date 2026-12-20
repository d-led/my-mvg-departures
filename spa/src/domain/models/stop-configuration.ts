export interface StopConfiguration {
  stationId: string;
  stationName: string;
  maxDeparturesPerStop?: number;
  maxDeparturesPerRoute?: number;
  maxDeparturesFetch?: number;
  fetchMaxMinutesInAdvance?: number;
  departureLeewayMinutes?: number;
  maxHoursInAdvance?: number;
  showUngrouped?: boolean;
  ungroupedTitle?: string;
  excludeDestinations?: string[];
  excludeTransportTypes?: string[];
  directionMappings?: Record<string, string[]>;
  platformFilter?: number | string;
  platformFilterRoutes?: string[];
  stopPositionFilter?: number | string;
  apiProvider?: string;
  randomHeaderColors?: boolean;
  headerBackgroundBrightness?: number;
  randomColorSalt?: number;
}

type StopInput = Partial<StopConfiguration> & {
  stationId: string;
  stationName: string;
};

/** The poller's row and time limits, with the defaults the server uses. */
function stopLimits(data: StopInput) {
  return {
    maxDeparturesPerStop: data.maxDeparturesPerStop ?? 20,
    maxDeparturesPerRoute: data.maxDeparturesPerRoute ?? 2,
    maxDeparturesFetch: data.maxDeparturesFetch ?? 50,
    fetchMaxMinutesInAdvance: data.fetchMaxMinutesInAdvance ?? 120,
    departureLeewayMinutes: data.departureLeewayMinutes ?? 0,
    maxHoursInAdvance: data.maxHoursInAdvance,
  };
}

/** The ungrouped rows and filters a stop narrows its board with. */
function stopRows(data: StopInput) {
  return {
    showUngrouped: data.showUngrouped ?? false,
    ungroupedTitle: data.ungroupedTitle,
    excludeDestinations: data.excludeDestinations ?? [],
    excludeTransportTypes: data.excludeTransportTypes ?? [],
    directionMappings: data.directionMappings ?? {},
  };
}

export function createStopConfiguration(data: StopInput): StopConfiguration {
  return {
    stationId: data.stationId,
    stationName: data.stationName,
    ...stopLimits(data),
    ...stopRows(data),
    platformFilter: data.platformFilter,
    platformFilterRoutes: data.platformFilterRoutes ?? [],
    stopPositionFilter: data.stopPositionFilter,
    apiProvider: data.apiProvider ?? "mvg",
    // Don't default randomHeaderColors to false - undefined means inherit from route display config
    // This matches Python: random_header_colors: bool | None = None
    randomHeaderColors: data.randomHeaderColors,
    headerBackgroundBrightness: data.headerBackgroundBrightness,
    // Don't default randomColorSalt to 0 - undefined means inherit from route display config
    // This matches Python: random_color_salt: int | None = None
    randomColorSalt: data.randomColorSalt,
  };
}
