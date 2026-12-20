import { parse } from "toml";
import type { TomlData } from "./toml-types.js";

/**
 * The SPA configuration schema. Every edit of the TOML goes through this: the
 * text is parsed by the TOML parser and the resulting model is checked before
 * anything reads it or writes it back.
 */
export class ConfigSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigSchemaError";
  }
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): UnknownRecord {
  if (!isRecord(value)) {
    throw new ConfigSchemaError(`${path} must be a table`);
  }
  return value;
}

function optionalString(value: unknown, path: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ConfigSchemaError(`${path} must be a string`);
  }
  return value;
}

function optionalNumber(value: unknown, path: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ConfigSchemaError(`${path} must be a number`);
  }
  return value;
}

function optionalBoolean(value: unknown, path: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    throw new ConfigSchemaError(`${path} must be a boolean`);
  }
  return value;
}

function optionalStringArray(
  value: unknown,
  path: string,
): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new ConfigSchemaError(`${path} must be a list of strings`);
  }
  return value;
}

function validateDisplay(value: unknown, path: string): void {
  if (value === undefined) return;
  const display = record(value, path);

  for (const key of [
    "title",
    "theme",
    "route_icon_display",
    "font_size_route_number",
    "font_size_destination",
    "font_size_platform",
    "font_size_time",
    "font_size_stop_header",
    "font_size_direction_header",
    "font_size_pagination_indicator",
    "font_size_countdown_text",
    "font_size_delay_amount",
    "font_size_no_departures",
    "font_size_status_header",
  ]) {
    optionalString(display[key], `${path}.${key}`);
  }
  for (const key of [
    "time_format_toggle_seconds",
    "font_scaling_factor_when_filling",
    "header_background_brightness",
    "refresh_interval_seconds",
    "fetch_retry_attempts",
    "fetch_retry_delay_ms",
  ]) {
    optionalNumber(display[key], `${path}.${key}`);
  }
  for (const key of [
    "fill_vertical_space",
    "random_header_colors",
    "split_show_delay",
  ]) {
    optionalBoolean(display[key], `${path}.${key}`);
  }

  if (display.word_replacements !== undefined) {
    const replacements = record(
      display.word_replacements,
      `${path}.word_replacements`,
    );
    for (const [key, replacement] of Object.entries(replacements)) {
      if (typeof replacement !== "string") {
        throw new ConfigSchemaError(
          `${path}.word_replacements.${key} must be a string`,
        );
      }
    }
  }
}

function validateDirectionMappings(value: unknown, path: string): void {
  if (value === undefined) return;
  const mappings = record(value, path);
  for (const [direction, patterns] of Object.entries(mappings)) {
    if (typeof patterns === "string") continue;
    if (
      !Array.isArray(patterns) ||
      patterns.some((pattern) => typeof pattern !== "string")
    ) {
      throw new ConfigSchemaError(
        `${path}.${direction} must be a string or a list of strings`,
      );
    }
  }
}

function validateStop(value: unknown, path: string): void {
  const stop = record(value, path);

  for (const key of [
    "station_id",
    "station_name",
    "ungrouped_title",
    "api_provider",
  ]) {
    optionalString(stop[key], `${path}.${key}`);
  }
  for (const key of [
    "max_departures_per_stop",
    "max_departures_per_route",
    "max_departures_fetch",
    "fetch_max_minutes_in_advance",
    "departure_leeway_minutes",
    "max_hours_in_advance",
    "header_background_brightness",
    "random_color_salt",
  ]) {
    optionalNumber(stop[key], `${path}.${key}`);
  }
  for (const key of ["show_ungrouped", "random_header_colors"]) {
    optionalBoolean(stop[key], `${path}.${key}`);
  }
  for (const key of [
    "exclude_destinations",
    "exclude_transport_types",
    "platform_filter_routes",
  ]) {
    optionalStringArray(stop[key], `${path}.${key}`);
  }
  for (const key of ["platform_filter", "stop_position_filter"]) {
    const filter = stop[key];
    if (
      filter !== undefined &&
      typeof filter !== "number" &&
      typeof filter !== "string"
    ) {
      throw new ConfigSchemaError(
        `${path}.${key} must be a string or a number`,
      );
    }
  }
  validateDirectionMappings(
    stop.direction_mappings,
    `${path}.direction_mappings`,
  );
}

function validateStops(value: unknown, path: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    throw new ConfigSchemaError(`${path} must be a list of stops`);
  }
  value.forEach((stop, index) => validateStop(stop, `${path}[${index}]`));
}

function validateRoute(value: unknown, path: string): void {
  const route = record(value, path);
  optionalString(route.path, `${path}.path`);
  optionalNumber(
    route.refresh_interval_seconds,
    `${path}.refresh_interval_seconds`,
  );
  validateStops(route.stops, `${path}.stops`);

  if (Array.isArray(route.display)) {
    route.display.forEach((display, index) =>
      validateDisplay(display, `${path}.display[${index}]`),
    );
  } else {
    validateDisplay(route.display, `${path}.display`);
  }
}

function validateOnTheRun(value: unknown, path: string): void {
  if (value === undefined) return;
  const entries = Array.isArray(value) ? value : [value];
  entries.forEach((entry, index) => {
    const item = record(entry, `${path}[${index}]`);
    for (const key of [
      "radius_meters",
      "max_departures_per_stop",
      "max_departures_per_route",
      "refresh_interval_seconds",
      "update_location_interval_seconds",
    ]) {
      optionalNumber(item[key], `${path}[${index}].${key}`);
    }
    for (const key of [
      "update_location_on_every_poll",
      "use_precise_location",
      "smart_sub_stops",
      "random_header_colors",
    ]) {
      optionalBoolean(item[key], `${path}[${index}].${key}`);
    }
    optionalStringArray(item.use_adapters, `${path}[${index}].use_adapters`);
    optionalStringArray(
      item.exclude_transport_types,
      `${path}[${index}].exclude_transport_types`,
    );
  });
}

function validateConfigData(value: unknown): TomlData {
  const data = record(value, "config");
  validateDisplay(data.display, "display");

  if (data.proxy !== undefined) {
    const proxy = record(data.proxy, "proxy");
    optionalString(proxy.url, "proxy.url");
  }

  if (data.routes !== undefined) {
    if (!Array.isArray(data.routes)) {
      throw new ConfigSchemaError("routes must be a list of routes");
    }
    data.routes.forEach((route, index) =>
      validateRoute(route, `routes[${index}]`),
    );
  }

  validateStops(data.stops, "stops");
  validateOnTheRun(data.on_the_run, "on_the_run");
  return data as TomlData;
}

/** Parses and schema-checks a config document; throws on invalid TOML or shape. */
export function parseConfigToml(toml: string): TomlData {
  let raw: unknown;
  try {
    raw = parse(toml);
  } catch (error) {
    throw new ConfigSchemaError(
      `Invalid TOML: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return validateConfigData(raw);
}
