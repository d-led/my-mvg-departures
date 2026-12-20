import { parseConfigToml } from "../adapters/config/config-schema.js";
import type { TomlData } from "../adapters/config/toml-types.js";
import {
  addConfigPage,
  addConfigStop,
  moveConfigPage,
  moveConfigStop,
  readConfigPages,
  removeConfigPage,
  removeConfigStop,
  updateConfigPage,
  updateConfigStop,
  updateDisplaySettings,
  type ConfigPageEdit,
  type ConfigPageStopEdit,
  type DisplaySettings,
  type NewConfigPage,
  type NewConfigStop,
} from "./config-pages.js";
import { applyWizardConfig, type WizardResult } from "./config-modifier.js";
import { cleanUpConfigToml, type ConfigCleanup } from "./config-cleanup.js";
import {
  addOnTheRunSection,
  updateOnTheRunSettings,
  type OnTheRunSettings,
} from "./on-the-run-section.js";

export interface DeletableRoute {
  id: string;
  label: string;
  path: string;
}

export interface DeleteCandidate {
  id: string;
  stopId: string;
  stopName: string;
  kind: "direction" | "ungrouped";
  directionName?: string;
  label: string;
}

interface StopDeletion {
  directions: Set<string>;
  removeUngrouped: boolean;
}

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function isOnTheRunPath(path: string): boolean {
  return path === "on-the-run" || path === "/on-the-run";
}

/**
 * A schema-checked TOML configuration and every edit of it. No caller builds
 * TOML by hand: an edit returns a new document whose text has been parsed and
 * schema-validated, so an invalid document cannot leave this service.
 */
export class ConfigDocument {
  private constructor(
    readonly toml: string,
    readonly data: TomlData,
  ) {}

  static parse(toml: string): ConfigDocument {
    return new ConfigDocument(toml, parseConfigToml(toml));
  }

  /** Parses the edited text again; a broken edit throws instead of escaping. */
  private verified(toml: string): ConfigDocument {
    return ConfigDocument.parse(toml);
  }

  movePage(from: number, to: number): ConfigDocument {
    return this.verified(moveConfigPage(this.toml, from, to));
  }

  moveStop(pageIndex: number, from: number, to: number): ConfigDocument {
    return this.verified(moveConfigStop(this.toml, pageIndex, from, to));
  }

  removePage(index: number): ConfigDocument {
    return this.verified(removeConfigPage(this.toml, index));
  }

  removeStop(pageIndex: number, stopIndex: number): ConfigDocument {
    return this.verified(removeConfigStop(this.toml, pageIndex, stopIndex));
  }

  updatePage(index: number, edit: ConfigPageEdit): ConfigDocument {
    return this.verified(updateConfigPage(this.toml, index, edit));
  }

  updateStop(
    pageIndex: number,
    stopIndex: number,
    edit: ConfigPageStopEdit,
  ): ConfigDocument {
    return this.verified(
      updateConfigStop(this.toml, pageIndex, stopIndex, edit),
    );
  }

  addPage(page: NewConfigPage): ConfigDocument {
    return this.verified(addConfigPage(this.toml, page));
  }

  addStop(pageIndex: number, stop: NewConfigStop): ConfigDocument {
    return this.verified(addConfigStop(this.toml, pageIndex, stop));
  }

  updateDisplaySettings(
    scope: "global" | number,
    values: DisplaySettings,
  ): ConfigDocument {
    return this.verified(updateDisplaySettings(this.toml, scope, values));
  }

  restoreOnTheRun(): ConfigDocument {
    return this.verified(addOnTheRunSection(this.toml));
  }

  updateOnTheRun(values: OnTheRunSettings): ConfigDocument {
    return this.verified(updateOnTheRunSettings(this.toml, values));
  }

  applyWizard(result: WizardResult): ConfigDocument {
    return this.verified(applyWizardConfig(this.toml, result));
  }

  cleanUp(): ConfigCleanup {
    const cleanup = cleanUpConfigToml(this.toml);
    if (cleanup.changed) {
      this.verified(cleanup.toml);
    }
    return cleanup;
  }

  /** The pages the Remove screen offers, taken from the schema model. */
  deletableRoutes(): DeletableRoute[] {
    return readConfigPages(this.toml)
      .filter((page) => !page.legacy)
      .map((page) => {
        const path = normalizePath(page.path);
        return {
          id: `route::${path}`,
          label: page.title,
          path,
        };
      })
      .filter((item) => !isOnTheRunPath(item.path));
  }

  /** Drops the selected whole routes, one by one, from the file. */
  removeRoutes(selections: Set<string>): ConfigDocument {
    const pages = readConfigPages(this.toml).filter((page) => !page.legacy);
    const removals = pages
      .map((page, index) => ({
        id: `route::${normalizePath(page.path)}`,
        index,
      }))
      .filter(({ id }) => selections.has(id))
      .sort((a, b) => b.index - a.index);

    let next = this.toml;
    for (const { index } of removals) {
      next = removeConfigPage(next, index);
    }
    return this.verified(next);
  }

  /** Drops the ticked direction headings from one route's stops. */
  removeRouteHeadings(
    routePath: string,
    candidates: DeleteCandidate[],
    selections: Set<string>,
  ): ConfigDocument {
    if (selections.size === 0) {
      return this;
    }

    const deletionsByStop = new Map<string, StopDeletion>();
    for (const candidate of candidates) {
      if (!selections.has(candidate.id)) {
        continue;
      }
      const stopKey = `${candidate.stopId}::${candidate.stopName}`;
      if (!deletionsByStop.has(stopKey)) {
        deletionsByStop.set(stopKey, {
          directions: new Set(),
          removeUngrouped: false,
        });
      }
      const entry = deletionsByStop.get(stopKey)!;
      if (candidate.kind === "direction" && candidate.directionName) {
        entry.directions.add(candidate.directionName);
      }
      if (candidate.kind === "ungrouped") {
        entry.removeUngrouped = true;
      }
    }

    const currentPath = normalizePath(routePath);
    const lines = this.toml.split("\n");
    const output: string[] = [];
    let currentRoutePathInBlock: string | null = null;
    let insideRouteBlock = false;
    let currentStopLines: string[] | null = null;
    let currentStopIsRouteStop = false;

    const flushStop = () => {
      if (!currentStopLines) {
        return;
      }

      const block = currentStopLines.join("\n");
      const stopId = extractStationIdFromBlock(block);
      const stopName = extractStationNameFromBlock(block);
      const stopKey = stopId && stopName ? `${stopId}::${stopName}` : null;
      const isDefaultRoute = currentPath === "/";
      const shouldModify =
        stopKey &&
        deletionsByStop.has(stopKey) &&
        ((currentStopIsRouteStop && currentRoutePathInBlock === currentPath) ||
          (!currentStopIsRouteStop && isDefaultRoute));

      if (!shouldModify) {
        output.push(block);
        currentStopLines = null;
        currentStopIsRouteStop = false;
        return;
      }

      const deletion = deletionsByStop.get(stopKey!);
      if (!deletion) {
        output.push(block);
        currentStopLines = null;
        currentStopIsRouteStop = false;
        return;
      }

      const modified = applyStopDeletions(block, deletion);
      if (modified.keep) {
        output.push(modified.block);
      }

      currentStopLines = null;
      currentStopIsRouteStop = false;
    };

    for (const line of lines) {
      if (line.startsWith("[[routes]]")) {
        flushStop();
        insideRouteBlock = true;
        currentRoutePathInBlock = null;
        output.push(line);
        continue;
      }

      if (line.startsWith("path =") && insideRouteBlock) {
        const match = line.match(/path\s*=\s*"([^"]+)"/);
        if (match) {
          currentRoutePathInBlock = match[1];
        }
        output.push(line);
        continue;
      }

      if (line.startsWith("[[routes.stops]]") || line.startsWith("[[stops]]")) {
        flushStop();
        currentStopLines = [line];
        currentStopIsRouteStop = line.startsWith("[[routes.stops]]");
        continue;
      }

      if (
        currentStopLines &&
        (line.startsWith("[[") ||
          (line.startsWith("[") &&
            !line.startsWith("[stops.direction_mappings]") &&
            !line.startsWith("[routes.stops.direction_mappings]")))
      ) {
        flushStop();
        output.push(line);
        continue;
      }

      if (currentStopLines) {
        currentStopLines.push(line);
        continue;
      }

      if (
        line.startsWith("[") &&
        !line.startsWith("[routes") &&
        !line.startsWith("[[routes")
      ) {
        insideRouteBlock = false;
        currentRoutePathInBlock = null;
      }

      output.push(line);
    }

    flushStop();

    return this.verified(output.join("\n").trim());
  }
}

function extractStationIdFromBlock(block: string): string | null {
  const match = block.match(/station_id\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
}

function extractStationNameFromBlock(block: string): string | null {
  const match = block.match(/station_name\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
}

function applyStopDeletions(
  block: string,
  deletion: StopDeletion,
): { keep: boolean; block: string } {
  const lines = block.split("\n");
  const cleaned: string[] = [];
  let directionHeader: string | null = null;
  const directionLines: string[] = [];
  let inDirectionMappings = false;
  let hasMappingLines = false;
  let skipDeletedArrayDepth = 0;
  const countBrackets = (value: string): number => {
    let depth = 0;
    for (const ch of value) {
      if (ch === "[") depth += 1;
      if (ch === "]") depth -= 1;
    }
    return depth;
  };

  for (const line of lines) {
    if (
      line.startsWith("[stops.direction_mappings]") ||
      line.startsWith("[routes.stops.direction_mappings]")
    ) {
      inDirectionMappings = true;
      directionHeader = line;
      continue;
    }

    if (inDirectionMappings) {
      if (skipDeletedArrayDepth > 0) {
        skipDeletedArrayDepth += countBrackets(line);
        if (skipDeletedArrayDepth <= 0) {
          skipDeletedArrayDepth = 0;
        }
        continue;
      }

      const trimmed = line.trim();
      if (trimmed.startsWith("#") || trimmed === "") {
        directionLines.push(line);
        continue;
      }
      const match = line.match(/^"([^"]+)"\s*=/);
      if (match && deletion.directions.has(match[1])) {
        const depth = countBrackets(line);
        if (depth > 0) {
          skipDeletedArrayDepth = depth;
        }
        continue;
      }
      directionLines.push(line);
      hasMappingLines = true;
      continue;
    }

    if (deletion.removeUngrouped) {
      if (line.startsWith("show_ungrouped")) {
        cleaned.push("show_ungrouped = false");
        continue;
      }
      if (line.startsWith("ungrouped_title")) {
        continue;
      }
    }

    cleaned.push(line);
  }

  if (directionHeader && directionLines.length > 0) {
    cleaned.push(directionHeader);
    cleaned.push(...directionLines);
  }

  const showUngroupedMatch = cleaned.find((line) =>
    line.startsWith("show_ungrouped"),
  );
  const showUngrouped = showUngroupedMatch?.includes("true") ?? false;
  const hasDirections = hasMappingLines;

  if (!showUngrouped && !hasDirections) {
    return { keep: false, block: "" };
  }

  return { keep: true, block: cleaned.join("\n") };
}
