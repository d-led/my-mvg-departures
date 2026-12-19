/** Regex -> replacement pairs applied to displayed route and destination text. */
export type WordReplacements = Record<string, string>;

/**
 * Applies the configured regex replacements in order, case-insensitively.
 * Invalid patterns are ignored so a typo in one rule never breaks the board.
 */
export function replaceWords(
  text: string,
  replacements?: WordReplacements,
): string {
  if (!replacements || Object.keys(replacements).length === 0) {
    return text;
  }

  let result = text;
  for (const [pattern, replacement] of Object.entries(replacements)) {
    if (pattern === "") {
      continue;
    }
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, "gi");
    } catch {
      continue;
    }
    result = result.replace(regex, replacement);
  }
  return result.replace(/\s+/g, " ").trim();
}
