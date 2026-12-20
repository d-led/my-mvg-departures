import type { Departure } from "../../domain/models/departure.js";
import type { StopConfiguration } from "../../domain/models/stop-configuration.js";
import type { GroupedDepartures } from "../../domain/models/grouped-departures.js";
import type { DisplayConfiguration } from "../../domain/models/route-configuration.js";
import type { OnTheRunConfiguration } from "../../domain/models/on-the-run-configuration.js";
import type { DepartureCache } from "../../domain/ports/departure-cache.js";
import {
  createStopFetchFailure,
  type StopFetchFailure,
} from "../../domain/models/stop-fetch-failure.js";
import type { PollCycleResult } from "../../domain/models/poll-cycle-result.js";
import type { PollProgress } from "../../domain/models/poll-progress.js";
import {
  DEFAULT_RETRY_POLICY,
  withRetries,
  type RetryPolicy,
} from "../../utils/retry.js";
import { rememberStationCoords } from "../../utils/station-coords.js";
import { fetchWindowFor } from "../../utils/fetch-window.js";
import { withoutExcludedTransportTypes } from "../../utils/transport-type-filter.js";
import { createStopConfiguration } from "../../domain/models/stop-configuration.js";
import { CompositeDepartureRepository } from "../../adapters/composite-departure-repository.js";
import type {
  NearbySource,
  NearbySourceResolver,
} from "../../adapters/on-the-run-nearby-source.js";
import type { NearbyStation } from "../../domain/ports/nearby-station-repository.js";
import { DepartureGroupingService } from "./departure-grouping-service.js";
import { generateHeaderColors } from "./header-color-service.js";
import { LastKnownGroups } from "./last-known-groups.js";
import { PollLoop } from "./poll-loop.js";
import { PollProgressReporter } from "./poll-progress-reporter.js";

export interface OnTheRunPollerCallbacks {
  onUpdate: (result: PollCycleResult, pollerId: string) => void;
  onError: (error: Error, pollerId: string) => void;
  onUnsupportedProviders?: (providers: string[]) => void;
  onStatusUpdate?: (messages: string[], pollerId: string) => void;
  /** How far the running cycle has got, for the screen that has nothing to show yet. */
  onProgress?: (progress: PollProgress, pollerId: string) => void;
}

interface SubStopInfo {
  label: string;
  sortOrder: number;
  sortPlace: string;
  stopPointId?: string;
  placeKey?: string;
}

interface StopPlan {
  config: StopConfiguration;
  departures: Departure[];
}

interface PollBoard {
  groupingService: DepartureGroupingService;
  departureRepository: CompositeDepartureRepository;
  fresh: boolean;
  foldsDuplicates: boolean;
  allGroups: GroupedDepartures[];
  stopsWithDepartures: Set<string>;
  suppressEmptyStopHeaders: Set<string>;
  orderedStopConfigs: StopConfiguration[];
  failures: StopFetchFailure[];
  seenDepartureSets: Set<string>;
}

interface PlaceSubStop {
  label: string;
  placeKey: string;
  sortOrder: number;
  place: string;
  transportType: string;
  rail: boolean;
}

interface GeoPosition {
  coords: {
    latitude: number;
    longitude: number;
  };
}

interface GeoPositionOptions {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
}

export class OnTheRunPoller {
  private readonly pollerId: string;
  private readonly loop: PollLoop;
  private statusMessages: string[] = [];
  private lastLocation: { latitude: number; longitude: number } | null = null;
  /** Coordinates from `?coord=…`; they replace the browser's until cleared. */
  private fixedLocation: { latitude: number; longitude: number } | null = null;
  private readonly progress: PollProgressReporter;
  private readonly lastKnown = new LastKnownGroups();

  constructor(
    private readonly nearbyFor: NearbySourceResolver,
    private readonly cache: DepartureCache,
    private readonly config: OnTheRunConfiguration,
    private readonly callbacks: OnTheRunPollerCallbacks,
    private readonly routeDisplay?: DisplayConfiguration,
    private readonly configuredStops: StopConfiguration[] = [],
    private readonly retryPolicy: RetryPolicy = DEFAULT_RETRY_POLICY,
    private readonly proxyUrl?: string,
  ) {
    this.pollerId = `on-the-run-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    this.progress = new PollProgressReporter((progress) =>
      this.callbacks.onProgress?.(progress, this.pollerId),
    );
    this.loop = new PollLoop(
      (fresh) => this.poll(fresh),
      () => this.getUpdateIntervalSeconds() * 1000,
      (error) => this.callbacks.onError(error, this.pollerId),
    );
    console.log(`[${this.pollerId}] Created OnTheRunPoller`);
  }

  async start(): Promise<void> {
    if (this.loop.isRunning) {
      console.warn(
        `[${this.pollerId}] Poller already running, ignoring start() call`,
      );
      return;
    }

    await this.loop.start();
  }

  stop(): void {
    console.log(`[${this.pollerId}] Stopping poller`);
    this.loop.stop();
  }

  async refreshNow(): Promise<void> {
    await this.loop.refreshNow();
  }

  /** Pin the position; `null` hands it back to the browser's geolocation. */
  setFixedLocation(
    location: { latitude: number; longitude: number } | null,
  ): void {
    this.fixedLocation = location;
  }

  private async poll(fresh: boolean): Promise<void> {
    const located = await this.locate(fresh);
    const nearby = this.nearbyFor(located.latitude, located.longitude);
    const stationsInRange = await this.findStationsInRadius(located, nearby);
    if (stationsInRange.length === 0) {
      console.warn(`[${this.pollerId}] No nearby stations found within radius`);
      this.callbacks.onUpdate(
        { groups: [], successCount: 0, failures: [] },
        this.pollerId,
      );
      return;
    }

    const board = await this.collectBoard(
      nearby.adapter,
      stationsInRange,
      fresh,
    );
    generateHeaderColors(board.allGroups, this.routeDisplay);

    if (!this.loop.isRunning) {
      console.log(
        `[${this.pollerId}] Poller was stopped during poll() - discarding results`,
      );
      return;
    }

    console.log(
      `[${this.pollerId}] Combined ${board.allGroups.length} direction group(s) from ${this.progress.stopsOk} stop(s), ${board.failures.length} error(s)`,
    );
    this.callbacks.onUpdate(
      {
        groups: [...board.allGroups],
        successCount: this.progress.stopsOk,
        failures: board.failures,
      },
      this.pollerId,
    );
  }

  private shouldUpdateLocation(
    fixed: { latitude: number; longitude: number } | null,
    fresh: boolean,
  ): boolean {
    if (fixed) {
      return false;
    }
    return (
      fresh ||
      (this.config.updateLocationOnEveryPoll ?? true) ||
      !this.lastLocation
    );
  }

  private async locate(fresh: boolean): Promise<{
    latitude: number;
    longitude: number;
    label: string;
  }> {
    const fixed = this.fixedLocation;
    const shouldUpdate = this.shouldUpdateLocation(fixed, fresh);
    this.setStatus([locationStatusMessage(fixed !== null, shouldUpdate)]);
    const location =
      fixed ??
      (shouldUpdate ? await this.fetchLocationOrExplain() : this.lastLocation!);
    if (shouldUpdate) {
      this.lastLocation = location;
    }
    const label = locationLabel(fixed !== null, shouldUpdate, location);
    this.setStatus([label, "Finding nearby stops..."]);
    return { ...location, label };
  }

  private async findStationsInRadius(
    located: { latitude: number; longitude: number; label: string },
    nearby: NearbySource,
  ): Promise<NearbyStation[]> {
    const nearbyStations = await this.fetchNearbyStationsOrExplain(
      nearby,
      located,
    );
    const stationsInRange = this.filterStationsByRadius(
      nearbyStations,
      located,
    );
    this.rememberStopPositions(stationsInRange);
    this.announceStations(stationsInRange.length, located.label);
    return stationsInRange;
  }

  private announceStations(count: number, locationLabel: string): void {
    const radius = this.config.radiusMeters ?? 50;
    if (count === 0) {
      this.setStatus([
        locationLabel,
        `Found 0 stops in vicinity of ${radius}m`,
        "Check location settings or increase the radius configuration",
      ]);
      return;
    }
    const stopLabel = count === 1 ? "stop" : "stops";
    this.setStatus([
      locationLabel,
      `Found ${count} ${stopLabel} in vicinity of ${radius}m`,
      "Preparing route config",
    ]);
  }

  private async collectBoard(
    adapter: string,
    stationsInRange: NearbyStation[],
    fresh: boolean,
  ): Promise<PollBoard> {
    const baseStopConfigs = stationsInRange.map((station) =>
      this.createBaseStopConfig(station, adapter),
    );
    const departureRepository = new CompositeDepartureRepository(
      baseStopConfigs,
      this.proxyUrl,
    );
    this.callbacks.onUnsupportedProviders?.(
      departureRepository.getUnsupportedProviders(),
    );
    const board: PollBoard = {
      groupingService: new DepartureGroupingService(departureRepository),
      departureRepository,
      fresh,
      foldsDuplicates: foldsDuplicateNearbyRoutes(adapter),
      allGroups: [],
      stopsWithDepartures: new Set(),
      suppressEmptyStopHeaders: new Set(),
      orderedStopConfigs: [],
      failures: [],
      seenDepartureSets: new Set(),
    };
    this.progress.begin(stationsInRange.length);
    for (const station of stationsInRange) {
      await this.pollStation(board, station, adapter);
    }
    this.appendEmptyStopHeaders(board);
    return board;
  }

  private async pollStation(
    board: PollBoard,
    station: NearbyStation,
    adapter: string,
  ): Promise<void> {
    const baseStopConfig = this.createBaseStopConfig(station, adapter);
    try {
      const departures = await this.loadDepartures(
        baseStopConfig,
        board.departureRepository,
        board.fresh,
      );
      const includedDepartures = withoutExcludedTransportTypes(
        departures,
        this.config.excludeTransportTypes,
      );
      if (this.skipDuplicateRoutes(board, station, includedDepartures)) {
        this.progress.settle(true);
        return;
      }
      this.addStationGroups(board, station, baseStopConfig, includedDepartures);
      this.progress.settle(true);
    } catch (error) {
      const failure = createStopFetchFailure(baseStopConfig, error);
      board.failures.push(failure);
      console.error(
        `[${this.pollerId}] API poll error for ${station.name}: ${failure.message}`,
      );
      // The station keeps what it last delivered, marked as not refreshed,
      // so a hiccup does not blank a stop that is already on the screen.
      this.appendGroups(
        board.allGroups,
        board.stopsWithDepartures,
        this.lastKnown.stale(station.id),
      );
      this.progress.settle(false);
    }
  }

  private skipDuplicateRoutes(
    board: PollBoard,
    station: NearbyStation,
    departures: Departure[],
  ): boolean {
    if (!board.foldsDuplicates || departures.length === 0) {
      return false;
    }
    const signature = departureSignature(departures);
    if (!board.seenDepartureSets.has(signature)) {
      board.seenDepartureSets.add(signature);
      return false;
    }
    console.log(
      `[${this.pollerId}] Skipping ${station.name}: a nearer stop returned the same routes`,
    );
    return true;
  }

  private addStationGroups(
    board: PollBoard,
    station: NearbyStation,
    baseStopConfig: StopConfiguration,
    includedDepartures: Departure[],
  ): void {
    const subStops = this.config.smartSubStops
      ? this.deriveSubStops(includedDepartures)
      : [];
    const useSubStops = subStops.length > 1;
    const stopPlans = this.buildStopPlansForStation(
      station,
      baseStopConfig,
      includedDepartures,
      subStops,
      useSubStops,
    );
    board.orderedStopConfigs.push(...stopPlans.map((plan) => plan.config));
    if (useSubStops && stopPlans[0].departures.length === 0) {
      board.suppressEmptyStopHeaders.add(baseStopConfig.stationId);
    }

    const stationGroups = stopPlans.flatMap((plan) =>
      board.groupingService.groupDepartures(
        plan.departures,
        plan.config,
        new Date(),
        this.routeDisplay?.wordReplacements,
      ),
    );
    this.lastKnown.remember(station.id, stationGroups);
    this.appendGroups(
      board.allGroups,
      board.stopsWithDepartures,
      stationGroups,
    );
  }

  private appendEmptyStopHeaders(board: PollBoard): void {
    const failedStationIds = new Set(
      board.failures.map((failure) => failure.stationId),
    );
    for (const stopConfig of board.orderedStopConfigs) {
      if (
        board.stopsWithDepartures.has(stopConfig.stationId) ||
        board.suppressEmptyStopHeaders.has(stopConfig.stationId)
      ) {
        continue;
      }
      board.allGroups.push({
        directionName: stopConfig.stationName,
        stopName: stopConfig.stationName,
        stationId: stopConfig.stationId,
        departures: [],
        refreshFailed: failedStationIds.has(stopConfig.stationId),
        randomHeaderColors: stopConfig.randomHeaderColors,
        headerBackgroundBrightness: stopConfig.headerBackgroundBrightness,
        randomColorSalt: stopConfig.randomColorSalt,
      });
    }
  }

  /** Adds groups to the board and records which stops now have departures. */
  private appendGroups(
    allGroups: GroupedDepartures[],
    stopsWithDepartures: Set<string>,
    groups: GroupedDepartures[],
  ): void {
    groups.forEach((group) => {
      allGroups.push({ ...group });
      stopsWithDepartures.add(group.stationId);
    });
  }

  private async getCurrentLocation(): Promise<{
    latitude: number;
    longitude: number;
  }> {
    const geolocation = globalThis.navigator?.geolocation;
    if (!geolocation) {
      throw new Error("Geolocation is not supported by this browser");
    }

    const options: GeoPositionOptions = {
      enableHighAccuracy: this.config.usePreciseLocation ?? true,
      timeout: 15000,
      maximumAge: this.getUpdateIntervalSeconds() * 1000,
    };

    const position = await new Promise<GeoPosition>((resolve, reject) =>
      geolocation.getCurrentPosition(resolve, reject, options),
    ).catch((error: unknown) => {
      throw new Error(describeGeolocationError(error), { cause: error });
    });

    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  }

  private getUpdateIntervalSeconds(): number {
    return this.config.updateLocationIntervalSeconds ?? 20;
  }

  /** One parenthetical: optional label + distance from last GPS (e.g. " (45 m)" or " (Platform 2, 45 m)"). */
  private formatLabelAndDistance(
    label: string | undefined,
    meters: number | undefined,
  ): string {
    const hasLabel = label != null && label.trim() !== "";
    const hasDistance = meters != null && Number.isFinite(meters);
    const distStr = hasDistance ? `${Math.round(meters)} m` : "";
    if (hasLabel && hasDistance) return ` (${label.trim()}, ${distStr})`;
    if (hasDistance) return ` (${distStr})`;
    if (hasLabel) return ` (${label.trim()})`;
    return "";
  }

  private createBaseStopConfig(
    station: NearbyStation,
    apiProvider: string,
  ): StopConfiguration {
    const suffix = this.formatLabelAndDistance(
      undefined,
      station.distanceMeters,
    );
    return createStopConfiguration({
      stationId: station.id,
      stationName: `${station.name}${suffix}`,
      maxDeparturesPerStop: this.config.maxDeparturesPerStop,
      maxDeparturesPerRoute: this.config.maxDeparturesPerRoute,
      showUngrouped: true,
      ungroupedTitle: "",
      excludeTransportTypes: this.config.excludeTransportTypes,
      apiProvider,
    });
  }

  private buildStopPlansForStation(
    station: NearbyStation,
    baseStopConfig: StopConfiguration,
    departures: Departure[],
    subStops: SubStopInfo[],
    useSubStops: boolean,
  ): StopPlan[] {
    // MVG departures API returns stopPointGlobalId but no coordinates; use station distance only.
    const baseStopName = useSubStops
      ? `${station.name}${this.formatLabelAndDistance("rest", station.distanceMeters)}`
      : `${station.name}${this.formatLabelAndDistance(undefined, station.distanceMeters)}`;
    const basePlan: StopPlan = {
      config: createStopConfiguration({
        ...baseStopConfig,
        stationName: baseStopName,
      }),
      departures,
    };

    if (!useSubStops) {
      return [basePlan];
    }

    const sortedSubStops = [...subStops].sort((a, b) =>
      this.compareSubStops(a, b),
    );

    if (sortedSubStops.every((subStop) => subStop.stopPointId !== undefined)) {
      const excludedStopPoints = new Set(
        sortedSubStops.map((subStop) => subStop.stopPointId!),
      );
      const baseDepartures = departures.filter(
        (departure) =>
          !excludedStopPoints.has(departure.stopPointGlobalId ?? ""),
      );
      return [
        { ...basePlan, departures: baseDepartures },
        ...sortedSubStops.map((subStop) => {
          const configuredUngroupedTitle = this.resolveSubStopUngroupedTitle(
            subStop.stopPointId!,
          );
          return {
            config: createStopConfiguration({
              stationId: subStop.stopPointId!,
              stationName: `${station.name}${this.formatLabelAndDistance(subStop.label, station.distanceMeters)}`,
              maxDeparturesPerStop: this.config.maxDeparturesPerStop,
              maxDeparturesPerRoute: this.config.maxDeparturesPerRoute,
              showUngrouped: true,
              ungroupedTitle: configuredUngroupedTitle ?? "",
              excludeTransportTypes: this.config.excludeTransportTypes,
              apiProvider: baseStopConfig.apiProvider,
            }),
            departures,
          };
        }),
      ];
    }

    return [
      {
        ...basePlan,
        departures: departures.filter(
          (departure) => this.placeSubStopKey(departure) === null,
        ),
      },
      ...sortedSubStops.map((subStop) => ({
        config: createStopConfiguration({
          stationId: baseStopConfig.stationId,
          stationName: `${station.name}${this.formatLabelAndDistance(subStop.label, station.distanceMeters)}`,
          maxDeparturesPerStop: this.config.maxDeparturesPerStop,
          maxDeparturesPerRoute: this.config.maxDeparturesPerRoute,
          showUngrouped: true,
          ungroupedTitle: "",
          excludeTransportTypes: this.config.excludeTransportTypes,
          apiProvider: baseStopConfig.apiProvider,
        }),
        departures: departures.filter(
          (departure) => this.placeSubStopKey(departure) === subStop.placeKey,
        ),
      })),
    ];
  }

  private compareSubStops(a: SubStopInfo, b: SubStopInfo): number {
    return (
      a.sortOrder - b.sortOrder ||
      this.compareSubStopLabels(a.sortPlace, b.sortPlace) ||
      a.label.localeCompare(b.label)
    );
  }

  private compareSubStopLabels(a: string, b: string): number {
    const aNumber = Number(a);
    const bNumber = Number(b);
    const bothNumeric = Number.isFinite(aNumber) && Number.isFinite(bNumber);
    if (bothNumeric) {
      return aNumber - bNumber;
    }
    return a.localeCompare(b);
  }

  private resolveSubStopUngroupedTitle(stopPointId: string): string | null {
    if (this.configuredStops.length === 0) {
      return null;
    }
    const stopPointVariants = this.buildStopPointVariants(stopPointId);
    const match = this.configuredStops.find(
      (stop) =>
        this.hasConfiguredTitle(stop) &&
        this.stopPointIdsMatch(stop.stationId, stopPointVariants),
    );
    if (!match) {
      return null;
    }
    const title = this.getConfiguredTitle(match);
    if (!title) {
      return null;
    }
    const cleaned = this.stripParentheticalContent(title);
    return cleaned.length > 0 ? cleaned : null;
  }

  private hasConfiguredTitle(stop: StopConfiguration): boolean {
    return Boolean(this.getConfiguredTitle(stop));
  }

  private getConfiguredTitle(stop: StopConfiguration): string | null {
    if (stop.ungroupedTitle && stop.ungroupedTitle.trim().length > 0) {
      return stop.ungroupedTitle;
    }
    const directionKeys = Object.keys(stop.directionMappings ?? {});
    if (directionKeys.length > 0) {
      return directionKeys[0] ?? null;
    }
    return null;
  }

  private stopPointIdsMatch(
    configuredId: string,
    stopPointVariants: Set<string>,
  ): boolean {
    const configuredVariants = this.buildStopPointVariants(configuredId);
    for (const variant of stopPointVariants) {
      if (configuredVariants.has(variant)) {
        return true;
      }
    }
    return false;
  }

  private buildStopPointVariants(stationId: string): Set<string> {
    const variants = new Set<string>([stationId]);
    const parts = stationId.split(":");
    if (
      parts.length >= 5 &&
      parts[parts.length - 1] === parts[parts.length - 2]
    ) {
      const stopNumber = parts[parts.length - 1];
      const baseId = parts.slice(0, -2).join(":");
      variants.add(`${baseId}:${stopNumber}`);
      return variants;
    }
    if (parts.length === 4) {
      const stopNumber = parts[parts.length - 1];
      const baseId = parts.slice(0, -1).join(":");
      variants.add(`${baseId}:${stopNumber}:${stopNumber}`);
    }
    return variants;
  }

  private stripParentheticalContent(title: string): string {
    return title
      .replace(/\s*\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private deriveSubStops(departures: Departure[]): SubStopInfo[] {
    const stopPoints = this.deriveStopPointSubStops(departures);
    if (stopPoints.length > 0) {
      return stopPoints;
    }
    return this.derivePlaceSubStops(departures);
  }

  /** MVG-style sub-stops, identified by the API's stopPointGlobalId. */
  private deriveStopPointSubStops(departures: Departure[]): SubStopInfo[] {
    const entries = stopPointEntries(departures);
    const labelCounts = countLabels(entries);
    return entries.map((entry) => ({
      stopPointId: entry.stopPointId,
      label:
        (labelCounts.get(entry.label) ?? 0) > 1
          ? disambiguateStopPointLabel(entry)
          : entry.label,
      sortOrder: entry.sortOrder,
      sortPlace: entry.sortPlace,
    }));
  }

  /** VBB/VRR-style sub-stops: rail platforms, then tram and bus stands. */
  private derivePlaceSubStops(departures: Departure[]): SubStopInfo[] {
    const places = new Map<string, PlaceSubStop>();

    for (const departure of departures) {
      const place = this.placeSubStop(departure);
      if (place && !places.has(place.placeKey)) {
        places.set(place.placeKey, place);
      }
    }

    const entries = Array.from(places.values());
    const labelCounts = new Map<string, number>();
    for (const entry of entries) {
      labelCounts.set(entry.label, (labelCounts.get(entry.label) ?? 0) + 1);
    }
    return entries.map((place) => ({
      label:
        (labelCounts.get(place.label) ?? 0) > 1
          ? this.disambiguatePlaceLabel(place)
          : place.label,
      placeKey: place.placeKey,
      sortOrder: place.sortOrder,
      sortPlace: place.place,
    }));
  }

  private disambiguatePlaceLabel(place: PlaceSubStop): string {
    return place.rail
      ? shortPlatformLabel(place.transportType, place.place)
      : `${place.label} (${place.transportType})`;
  }

  private placeSubStopKey(departure: Departure): string | null {
    return this.placeSubStop(departure)?.placeKey ?? null;
  }

  private placeSubStop(departure: Departure): PlaceSubStop | null {
    const platform = departure.platform?.trim() ?? "";
    const stopPosition = departure.stopPosition?.trim() ?? "";
    const place = platform || stopPosition;
    if (!place) {
      return null;
    }

    const mode = placeMode(departure.transportType);
    const label = mode.rail
      ? `Platform ${place}`
      : mode.id === "ferry"
        ? `Ferry ${place}`
        : `${mode.label} stand ${place}`;
    return {
      label,
      sortOrder: mode.sortOrder,
      place,
      placeKey: `${mode.id}:${place}`,
      transportType: departure.transportType,
      rail: mode.rail,
    };
  }

  private filterStationsByRadius(
    stations: NearbyStation[],
    location: { latitude: number; longitude: number },
  ): NearbyStation[] {
    const radius = this.config.radiusMeters ?? 50;
    if (radius <= 0) {
      return stations;
    }

    const deduped = new Map<string, NearbyStation>();
    for (const station of stations) {
      if (!deduped.has(station.id)) {
        deduped.set(station.id, station);
      }
    }

    return Array.from(deduped.values())
      .map((station) => ({
        ...station,
        distanceMeters:
          station.distanceMeters ??
          this.calculateDistanceMeters(
            location.latitude,
            location.longitude,
            station.latitude,
            station.longitude,
          ),
      }))
      .filter((station) => (station.distanceMeters ?? 0) <= radius)
      .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
  }

  /** The map links ask for these stops later; this lookup already knows where they are. */
  private rememberStopPositions(stations: NearbyStation[]): void {
    for (const station of stations) {
      rememberStationCoords(station.id, station.latitude, station.longitude);
    }
  }

  private calculateDistanceMeters(
    latitude: number,
    longitude: number,
    stationLatitude: number,
    stationLongitude: number,
  ): number {
    const toRadians = (value: number) => (value * Math.PI) / 180;
    const earthRadiusMeters = 6371000;
    const deltaLat = toRadians(stationLatitude - latitude);
    const deltaLon = toRadians(stationLongitude - longitude);
    const lat1 = toRadians(latitude);
    const lat2 = toRadians(stationLatitude);

    const a =
      Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
      Math.sin(deltaLon / 2) *
        Math.sin(deltaLon / 2) *
        Math.cos(lat1) *
        Math.cos(lat2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return earthRadiusMeters * c;
  }

  private async loadDepartures(
    stopConfig: StopConfiguration,
    departureRepository: CompositeDepartureRepository,
    fresh: boolean,
  ): Promise<Departure[]> {
    if (!fresh) {
      const cached = await this.cachedDepartures(stopConfig);
      if (cached) {
        return cached;
      }
    }

    console.log(
      `[${this.pollerId}] Fetching departures for ${stopConfig.stationName} (${stopConfig.stationId})`,
    );
    const departures = await this.fetchWithRetry(
      stopConfig,
      departureRepository,
    );
    if (departures.length > 0) {
      await this.cache.set(stopConfig.stationId, departures, 60);
    }
    return departures;
  }

  private async cachedDepartures(
    stopConfig: StopConfiguration,
  ): Promise<Departure[] | null> {
    const cached = await this.cache.get(stopConfig.stationId);
    if (!cached || cached.length === 0) {
      return null;
    }
    console.log(
      `[${this.pollerId}] Using cached data for ${stopConfig.stationName} (${cached.length} departures)`,
    );
    return cached;
  }

  private async fetchWithRetry(
    stopConfig: StopConfiguration,
    departureRepository: CompositeDepartureRepository,
  ): Promise<Departure[]> {
    return withRetries(
      () =>
        this.progress.whileAwaiting(stopConfig.stationName, () =>
          departureRepository.getDepartures(
            stopConfig.stationId,
            fetchWindowFor(stopConfig),
          ),
        ),
      this.retryPolicy,
      {
        onFailedAttempt: (failed) =>
          console.warn(
            `[${this.pollerId}] Retrying ${stopConfig.stationName} ` +
              `(attempt ${failed.attempt + 1}/${this.retryPolicy.attempts}): ${failed.error.message}`,
          ),
        onRetryWait: (wait) =>
          this.progress.retryWait(
            stopConfig.stationName,
            wait.attempt + 1,
            wait,
          ),
      },
    );
  }

  private setStatus(messages: string[]): void {
    this.statusMessages = messages;
    this.callbacks.onStatusUpdate?.([...messages], this.pollerId);
  }

  /** A location failure is not a stop failure, so it says so on the empty screen. */
  private async fetchLocationOrExplain(): Promise<{
    latitude: number;
    longitude: number;
  }> {
    try {
      return await this.getCurrentLocation();
    } catch (error) {
      this.setStatus([`Could not get your location: ${messageOf(error)}`]);
      throw error;
    }
  }

  /** Same for the nearby-stops lookup, which runs before any stop is fetched. */
  private async fetchNearbyStationsOrExplain(
    nearby: NearbySource,
    location: { latitude: number; longitude: number },
  ): Promise<NearbyStation[]> {
    try {
      return await nearby.repository.getNearbyStations(
        location.latitude,
        location.longitude,
      );
    } catch (error) {
      this.setStatus([`Could not look up nearby stops: ${messageOf(error)}`]);
      throw error;
    }
  }
}

function isStopPointId(stationId: string): boolean {
  const parts = stationId.split(":");
  return (
    parts.length >= 5 && parts[parts.length - 1] === parts[parts.length - 2]
  );
}

function stopNumber(stopPointId: string): string {
  return stopPointId.split(":").slice(-1)[0] ?? stopPointId;
}

function singleValue(values: Set<string>): string | undefined {
  return values.size === 1 ? values.values().next().value : undefined;
}

function firstValue(values: Set<string>, fallback: string): string {
  return values.values().next().value ?? fallback;
}

function stopPointLabel(
  transportType: string,
  platform: string | undefined,
  stopPosition: string | undefined,
  number: string,
): string {
  if (platform !== undefined) {
    return `Platform ${platform}`;
  }
  if (stopPosition !== undefined) {
    return `${transportType} stand ${stopPosition}`;
  }
  return number;
}

function stopPointEntries(departures: Departure[]) {
  const subStops = new Map<
    string,
    {
      platforms: Set<string>;
      stopPositions: Set<string>;
      transportTypes: Set<string>;
    }
  >();

  for (const departure of departures) {
    const stopPointId = departure.stopPointGlobalId;
    if (!stopPointId || !isStopPointId(stopPointId)) {
      continue;
    }
    const entry = subStops.get(stopPointId) ?? {
      platforms: new Set<string>(),
      stopPositions: new Set<string>(),
      transportTypes: new Set<string>(),
    };
    if (departure.platform) {
      entry.platforms.add(departure.platform);
    }
    if (departure.stopPosition) {
      entry.stopPositions.add(departure.stopPosition);
    }
    if (departure.transportType) {
      entry.transportTypes.add(departure.transportType);
    }
    subStops.set(stopPointId, entry);
  }

  return Array.from(subStops.entries()).map(([stopPointId, entry]) => {
    const transportType = firstValue(entry.transportTypes, "Stop");
    const platform = singleValue(entry.platforms);
    const stopPosition = singleValue(entry.stopPositions);
    const number = stopNumber(stopPointId);
    return {
      stopPointId,
      label: stopPointLabel(transportType, platform, stopPosition, number),
      sortOrder: placeMode(transportType).sortOrder,
      sortPlace: platform ?? stopPosition ?? number,
      transportType,
      platform,
      stopPosition,
    };
  });
}

function countLabels(entries: { label: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.label, (counts.get(entry.label) ?? 0) + 1);
  }
  return counts;
}

function disambiguateStopPointLabel(entry: {
  label: string;
  stopPointId: string;
  transportType: string;
  platform?: string;
  stopPosition?: string;
}): string {
  if (entry.platform !== undefined) {
    return shortPlatformLabel(entry.transportType, entry.platform);
  }
  if (entry.stopPosition !== undefined) {
    return `${entry.transportType} stand ${entry.stopPosition}`;
  }
  return `${entry.label} (${stopNumber(entry.stopPointId)})`;
}

/** "U-Bahn platform 2" takes too much room in a header; "U-Pl. 2" fits. */
function shortPlatformLabel(transportType: string, platform: string): string {
  if (transportType === "U-Bahn") {
    return `U-Pl. ${platform}`;
  }
  if (transportType === "S-Bahn") {
    return `S-Pl. ${platform}`;
  }
  return `${transportType} platform ${platform}`;
}

/**
 * VBB's platform numbers are per line family: a U-Bahn platform 1 and an
 * S-Bahn platform 1 are different places, so the key keeps the mode. The
 * order keeps each mode's platforms together: U-Bahn, then S-Bahn, then the
 * other rail, tram, bus and ferry.
 */
function placeMode(transportType: string): {
  id: string;
  label: string;
  sortOrder: number;
  rail: boolean;
} {
  if (transportType === "Tram") {
    return { id: "tram", label: "Tram", sortOrder: 3, rail: false };
  }
  if (transportType === "Bus" || transportType === "Regionalbus") {
    return {
      id: "bus",
      label: transportType === "Regionalbus" ? "Regional bus" : "Bus",
      sortOrder: 4,
      rail: false,
    };
  }
  if (transportType === "Ferry") {
    return { id: "ferry", label: "Ferry", sortOrder: 5, rail: false };
  }
  if (transportType === "U-Bahn") {
    return { id: "ubahn", label: "U-Bahn", sortOrder: 0, rail: true };
  }
  if (transportType === "S-Bahn") {
    return { id: "sbahn", label: "S-Bahn", sortOrder: 1, rail: true };
  }
  return {
    id: transportType.toLowerCase(),
    label: transportType,
    sortOrder: 2,
    rail: true,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function locationStatusMessage(
  hasFixed: boolean,
  shouldUpdate: boolean,
): string {
  if (hasFixed) {
    return "Using fixed location...";
  }
  return shouldUpdate ? "Fetching location..." : "Using last location...";
}

function locationLabel(
  hasFixed: boolean,
  shouldUpdate: boolean,
  location: { latitude: number; longitude: number },
): string {
  const coords = `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
  if (hasFixed) {
    return `Fixed location: ${coords}`;
  }
  return shouldUpdate
    ? `Fetched location: ${coords}`
    : `Using last location: ${coords}`;
}

/**
 * VBB and the official BVG search answer several nearby stop ids of the same
 * station with the same routes; platform labels and a minute's difference at a
 * different stand are aliases of that station, not another stop to show twice.
 * MVG and VRR return one entry per physical stop, so their nearby stops stay.
 */
function foldsDuplicateNearbyRoutes(adapter: string): boolean {
  return adapter === "vbb" || adapter === "bvg";
}

/** Identifies one stop's service set for the VBB/BVG duplicate-route check. */
function departureSignature(departures: Departure[]): string {
  const routes = new Set(
    departures.map((departure) =>
      [
        departure.transportType,
        departure.line,
        departure.destination,
        departure.stopPointGlobalId ?? "",
      ].join("|"),
    ),
  );
  return [...routes].sort().join(";");
}

/**
 * The browser hands back a plain object with a code and a message, not an
 * Error, so its reason has to be dug out before it can be shown.
 */
function describeGeolocationError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message === "string" && message.length > 0) {
    return message;
  }

  return "the browser did not give a reason";
}
