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
    const output = removeHeadingsFromLines(
      this.toml.split("\n"),
      normalizePath(routePath),
      deletionsByStop(candidates, selections),
    );
    return this.verified(output.join("\n").trim());
  }
}

interface LineState {
  output: string[];
  routePath: string | null;
  insideRoute: boolean;
  stopLines: string[] | null;
  stopIsRouteStop: boolean;
}

type LineKind = "route" | "path" | "stop" | "boundary" | "stop-line" | "other";

function lineKind(line: string, state: LineState): LineKind {
  if (line.startsWith("[[routes]]")) {
    return "route";
  }
  if (line.startsWith("path =") && state.insideRoute) {
    return "path";
  }
  if (line.startsWith("[[routes.stops]]") || line.startsWith("[[stops]]")) {
    return "stop";
  }
  if (state.stopLines && isTableBoundary(line)) {
    return "boundary";
  }
  if (state.stopLines) {
    return "stop-line";
  }
  return "other";
}

function isTableBoundary(line: string): boolean {
  if (line.startsWith("[[")) {
    return true;
  }
  if (!line.startsWith("[")) {
    return false;
  }
  return (
    !line.startsWith("[stops.direction_mappings]") &&
    !line.startsWith("[routes.stops.direction_mappings]")
  );
}

function leavesRoute(line: string): boolean {
  return (
    line.startsWith("[") &&
    !line.startsWith("[routes") &&
    !line.startsWith("[[routes")
  );
}

function absorbLine(
  state: LineState,
  line: string,
  currentPath: string,
  deletions: Map<string, StopDeletion>,
): void {
  const kind = lineKind(line, state);
  if (kind === "route") {
    flushStop(state, currentPath, deletions);
    state.insideRoute = true;
    state.routePath = null;
    state.output.push(line);
    return;
  }
  if (kind === "path") {
    rememberRoutePath(state, line);
    state.output.push(line);
    return;
  }
  if (kind === "stop") {
    flushStop(state, currentPath, deletions);
    state.stopLines = [line];
    state.stopIsRouteStop = line.startsWith("[[routes.stops]]");
    return;
  }
  if (kind === "boundary") {
    flushStop(state, currentPath, deletions);
    state.output.push(line);
    return;
  }
  if (kind === "stop-line") {
    state.stopLines!.push(line);
    return;
  }
  if (leavesRoute(line)) {
    state.insideRoute = false;
    state.routePath = null;
  }
  state.output.push(line);
}

function rememberRoutePath(state: LineState, line: string): void {
  const match = line.match(/path\s*=\s*"([^"]+)"/);
  if (match) {
    state.routePath = match[1];
  }
}

function flushStop(
  state: LineState,
  currentPath: string,
  deletions: Map<string, StopDeletion>,
): void {
  if (!state.stopLines) {
    return;
  }
  const block = state.stopLines.join("\n");
  const deletion = stopDeletionFor(block, state, currentPath, deletions);
  if (!deletion) {
    state.output.push(block);
  } else {
    const modified = applyStopDeletions(block, deletion);
    if (modified.keep) {
      state.output.push(modified.block);
    }
  }
  state.stopLines = null;
  state.stopIsRouteStop = false;
}

function stopDeletionFor(
  block: string,
  state: LineState,
  currentPath: string,
  deletions: Map<string, StopDeletion>,
): StopDeletion | null {
  const key = stopKeyFromBlock(block);
  if (!key) {
    return null;
  }
  const deletion = deletions.get(key);
  if (!deletion) {
    return null;
  }
  const inTarget = state.stopIsRouteStop
    ? state.routePath === currentPath
    : currentPath === "/";
  return inTarget ? deletion : null;
}

function stopKeyFromBlock(block: string): string | null {
  const stopId = extractStationIdFromBlock(block);
  const stopName = extractStationNameFromBlock(block);
  return stopId && stopName ? `${stopId}::${stopName}` : null;
}

function deletionsByStop(
  candidates: DeleteCandidate[],
  selections: Set<string>,
): Map<string, StopDeletion> {
  const byStop = new Map<string, StopDeletion>();
  for (const candidate of candidates) {
    if (!selections.has(candidate.id)) {
      continue;
    }
    const stopKey = `${candidate.stopId}::${candidate.stopName}`;
    const entry = byStop.get(stopKey) ?? {
      directions: new Set<string>(),
      removeUngrouped: false,
    };
    if (candidate.kind === "direction" && candidate.directionName) {
      entry.directions.add(candidate.directionName);
    }
    if (candidate.kind === "ungrouped") {
      entry.removeUngrouped = true;
    }
    byStop.set(stopKey, entry);
  }
  return byStop;
}

function removeHeadingsFromLines(
  lines: string[],
  currentPath: string,
  deletions: Map<string, StopDeletion>,
): string[] {
  const state: LineState = {
    output: [],
    routePath: null,
    insideRoute: false,
    stopLines: null,
    stopIsRouteStop: false,
  };
  for (const line of lines) {
    absorbLine(state, line, currentPath, deletions);
  }
  flushStop(state, currentPath, deletions);
  return state.output;
}

function extractStationIdFromBlock(block: string): string | null {
  const match = block.match(/station_id\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
}

function extractStationNameFromBlock(block: string): string | null {
  const match = block.match(/station_name\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
}

function isDirectionHeader(line: string): boolean {
  return (
    line.startsWith("[stops.direction_mappings]") ||
    line.startsWith("[routes.stops.direction_mappings]")
  );
}

function splitDirectionBlock(lines: string[]): {
  before: string[];
  header: string | null;
  mappingLines: string[];
} {
  const headerAt = lines.findIndex(isDirectionHeader);
  if (headerAt === -1) {
    return { before: lines, header: null, mappingLines: [] };
  }
  return {
    before: lines.slice(0, headerAt),
    header: lines[headerAt],
    mappingLines: lines.slice(headerAt + 1),
  };
}

function bracketDepth(value: string): number {
  let depth = 0;
  for (const ch of value) {
    if (ch === "[") {
      depth += 1;
    }
    if (ch === "]") {
      depth -= 1;
    }
  }
  return depth;
}

function isCommentOrBlank(trimmed: string): boolean {
  return trimmed.startsWith("#") || trimmed === "";
}

function keptDirectionLines(
  lines: string[],
  deletion: StopDeletion,
): { lines: string[]; hasMappingLines: boolean } {
  const kept: string[] = [];
  let skipDepth = 0;
  let hasMappingLines = false;
  for (const line of lines) {
    if (skipDepth > 0) {
      skipDepth = Math.max(0, skipDepth + bracketDepth(line));
      continue;
    }
    if (isCommentOrBlank(line.trim())) {
      kept.push(line);
      continue;
    }
    const match = line.match(/^"([^"]+)"\s*=/);
    if (match && deletion.directions.has(match[1])) {
      skipDepth = Math.max(0, bracketDepth(line));
      continue;
    }
    kept.push(line);
    hasMappingLines = true;
  }
  return { lines: kept, hasMappingLines };
}

function stripUngrouped(lines: string[], deletion: StopDeletion): string[] {
  if (!deletion.removeUngrouped) {
    return lines;
  }
  return lines.flatMap((line) => {
    if (line.startsWith("show_ungrouped")) {
      return ["show_ungrouped = false"];
    }
    return line.startsWith("ungrouped_title") ? [] : [line];
  });
}

function keepsStop(cleaned: string[], hasDirections: boolean): boolean {
  const showUngrouped =
    cleaned
      .find((line) => line.startsWith("show_ungrouped"))
      ?.includes("true") ?? false;
  return showUngrouped || hasDirections;
}

function applyStopDeletions(
  block: string,
  deletion: StopDeletion,
): { keep: boolean; block: string } {
  const { before, header, mappingLines } = splitDirectionBlock(
    block.split("\n"),
  );
  const kept = keptDirectionLines(mappingLines, deletion);
  const cleaned = stripUngrouped(before, deletion);
  if (header && kept.lines.length > 0) {
    cleaned.push(header, ...kept.lines);
  }
  return keepsStop(cleaned, kept.hasMappingLines)
    ? { keep: true, block: cleaned.join("\n") }
    : { keep: false, block: "" };
}
