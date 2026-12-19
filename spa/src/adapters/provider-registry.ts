import type { DepartureRepository } from "../domain/ports/departure-repository.js";
import type { StationSearchRepository } from "../domain/ports/station-search-repository.js";
import { BvgStationRepository } from "./bvg/bvg-station-repository.js";
import { MvgDepartureRepository } from "./mvg/mvg-departure-repository.js";
import { MvgStationRepository } from "./mvg/mvg-station-repository.js";
import { VbbDepartureRepository } from "./vbb/vbb-departure-repository.js";
import { VbbStationRepository } from "./vbb/vbb-station-repository.js";
import { VrrDepartureRepository } from "./vrr/vrr-departure-repository.js";
import { VrrStationRepository } from "./vrr/vrr-station-repository.js";

export type ApiProvider = "mvg" | "vbb" | "bvg" | "vrr";

/** The providers the wizard and configurator can search and add stops from. */
export const API_PROVIDERS: readonly { id: ApiProvider; label: string }[] = [
  { id: "mvg", label: "MVG (München/Bayern)" },
  { id: "vbb", label: "VBB (Berlin/Brandenburg)" },
  { id: "bvg", label: "BVG (Berlin, official search)" },
  { id: "vrr", label: "VRR (Wuppertal/NRW)" },
];

/** The stop search an API provider answers with. */
export function stationSearchFor(
  provider: string,
  proxyUrl?: string,
): StationSearchRepository {
  switch (provider.toLowerCase()) {
    case "vbb":
      return new VbbStationRepository();
    case "bvg":
      return new BvgStationRepository(proxyUrl);
    case "vrr":
      return new VrrStationRepository(proxyUrl);
    default:
      return new MvgStationRepository();
  }
}

/** The departure source an API provider answers with. */
export function departureRepositoryFor(
  provider: string,
  proxyUrl?: string,
): DepartureRepository {
  switch (provider.toLowerCase()) {
    case "vbb":
    case "bvg":
      // BVG's own stop ids are IBNRs, which the VBB departure endpoint reads.
      return new VbbDepartureRepository();
    case "vrr":
      return new VrrDepartureRepository(proxyUrl);
    default:
      return new MvgDepartureRepository();
  }
}
