import type { StopConfiguration } from "../domain/models/stop-configuration.js";

export interface FetchWindow {
  limit: number;
  offsetMinutes: number;
  durationMinutes: number;
}

/**
 * The API window a stop's board needs: the stop's own settings, widened so
 * that a long `max_hours_in_advance` horizon still has enough departures.
 */
export function fetchWindowFor(stopConfig: StopConfiguration): FetchWindow {
  const hoursInAdvance = stopConfig.maxHoursInAdvance ?? 0;
  const displayLimit = hoursInAdvance >= 1 ? Math.ceil(hoursInAdvance * 30) : 0;
  const displayDuration = hoursInAdvance >= 1 ? hoursInAdvance * 60 : 0;

  return {
    limit: Math.max(stopConfig.maxDeparturesFetch ?? 50, displayLimit),
    offsetMinutes: stopConfig.departureLeewayMinutes ?? 0,
    durationMinutes: Math.max(
      stopConfig.fetchMaxMinutesInAdvance ?? 120,
      displayDuration,
    ),
  };
}
