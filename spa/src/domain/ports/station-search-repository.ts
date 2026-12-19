/** A stop found by name, with its provider's own id and position. */
export interface StationLocation {
  id: string;
  name: string;
  place: string;
  latitude: number;
  longitude: number;
}

/** Looking stops up by name, for the wizard and the configurator. */
export interface StationSearchRepository {
  searchStations(query: string): Promise<StationLocation[]>;
}
