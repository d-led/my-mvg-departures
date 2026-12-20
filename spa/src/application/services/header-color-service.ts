import type { GroupedDepartures } from "../../domain/models/grouped-departures.js";
import type { DisplayConfiguration } from "../../domain/models/route-configuration.js";
import { generatePastelColorFromText } from "../../utils/color-from-hash.js";

function usesRandomColors(
  group: GroupedDepartures,
  routeDisplay?: DisplayConfiguration,
): boolean {
  if (group.randomHeaderColors != null) {
    return group.randomHeaderColors;
  }
  return routeDisplay?.randomHeaderColors ?? false;
}

function brightnessOf(
  group: GroupedDepartures,
  routeDisplay?: DisplayConfiguration,
): number {
  if (group.headerBackgroundBrightness != null) {
    return group.headerBackgroundBrightness;
  }
  return routeDisplay?.headerBackgroundBrightness ?? 0.7;
}

function headerTextOf(group: GroupedDepartures): string {
  const directionClean = String(group.directionName ?? "").replace(/^->/, "");
  return `${group.stopName} → ${directionClean}`;
}

export function generateHeaderColors(
  groups: GroupedDepartures[],
  routeDisplay?: DisplayConfiguration,
): void {
  console.log(
    `[header-colors] Generating colors for ${groups.length} groups, routeDisplay.randomHeaderColors=${routeDisplay?.randomHeaderColors}, routeDisplay.headerBackgroundBrightness=${routeDisplay?.headerBackgroundBrightness}`,
  );

  for (let i = 1; i < groups.length; i++) {
    const group = groups[i];
    const useRandomColors = usesRandomColors(group, routeDisplay);
    const brightness = brightnessOf(group, routeDisplay);
    const salt = group.randomColorSalt ?? 0;

    console.log(
      `[header-colors] Group ${i} (${group.stopName} [${group.stationId}] → ${group.directionName}): group.randomHeaderColors=${group.randomHeaderColors}, useRandomColors=${useRandomColors}, brightness=${brightness}, salt=${salt}`,
    );

    if (useRandomColors) {
      group.headerColor = generatePastelColorFromText(
        headerTextOf(group),
        brightness,
        salt,
      );
      console.log(
        `[header-colors] Generated color for group ${i}: ${group.headerColor}`,
      );
    } else {
      group.headerColor = undefined;
      console.log(
        `[header-colors] Not generating color for group ${i} (random_header_colors disabled)`,
      );
    }
  }
}
