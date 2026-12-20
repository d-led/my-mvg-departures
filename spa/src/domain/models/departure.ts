export interface Departure {
  time: Date;
  plannedTime: Date;
  delaySeconds: number | null; // Match Python: delay_seconds: int | None
  platform: string | null;
  /** Bus stand / stop position, where the station has one (rail uses `platform`). */
  stopPosition: string | null;
  /** The platform or stand differs from the planned one. */
  platformChanged: boolean;
  isRealtime: boolean;
  line: string;
  destination: string;
  transportType: string;
  icon: string;
  isCancelled: boolean;
  messages: string[];
  stopPointGlobalId: string | null;
}

type DepartureInput = {
  time: Date | number;
  plannedTime: Date | number;
  delaySeconds?: number | null;
  platform?: string | null;
  stopPosition?: string | null;
  platformChanged?: boolean;
  isRealtime?: boolean;
  line: string;
  destination: string;
  transportType: string;
  icon?: string;
  isCancelled?: boolean;
  messages?: string[];
  stopPointGlobalId?: string | null;
};

function asDate(value: Date | number): Date {
  return value instanceof Date ? value : new Date(value);
}

function departureFlags(data: DepartureInput) {
  return {
    delaySeconds: data.delaySeconds ?? null, // Match Python: defaults to None, not 0
    platformChanged: data.platformChanged ?? false,
    isRealtime: data.isRealtime ?? false,
    icon: data.icon ?? "",
    isCancelled: data.isCancelled ?? false,
    messages: data.messages ?? [],
  };
}

export function createDeparture(data: DepartureInput): Departure {
  return {
    time: asDate(data.time),
    plannedTime: asDate(data.plannedTime),
    platform: data.platform ?? null,
    stopPosition: data.stopPosition ?? null,
    ...departureFlags(data),
    line: data.line,
    destination: data.destination,
    transportType: data.transportType,
    stopPointGlobalId: data.stopPointGlobalId ?? null,
  };
}
