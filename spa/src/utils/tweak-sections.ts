/**
 * The scalar `key = value` fields of a TOML file, grouped by section, as the
 * tweak form shows them. Only values the user changed are written back, so
 * closing an unchanged form leaves the text exactly as the file wrote it.
 */
export type TweakEntry = {
  key: string;
  value: string;
  /** The value the file held when the form opened; an edit is anything else. */
  initialValue: string;
  lineIndex: number;
};

export type TweakSection = { heading: string; entries: TweakEntry[] };

const KEY_VALUE = /^\s*([a-z][a-z0-9_]*)\s*=\s*(.*)$/;

/** The index of a header's closing bracket, past quotes and `[[` pairs. */
function closingBracket(text: string, from: number): number {
  let quote: string | null = null;
  for (let at = from; at < text.length; at += 1) {
    const char = text[at];
    if (quote !== null) {
      if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === "]") {
      return text[at + 1] === "]" ? at + 1 : at;
    }
  }
  return -1;
}

/** The `[table]` text of a header line, or null when the line is not one. */
function sectionHeader(line: string): string | null {
  const text = line.trim();
  if (!text.startsWith("[")) {
    return null;
  }
  const end = closingBracket(text, 1);
  if (end === -1) {
    return null;
  }
  const rest = text.slice(end + 1).trim();
  return rest === "" || rest.startsWith("#") ? text.slice(0, end + 1) : null;
}

/** A double-quoted string's text, its escapes unquoted; comment left behind. */
function doubleQuoted(text: string): string {
  for (let at = 1; at < text.length; at += 1) {
    if (text[at] === "\\" && at + 1 < text.length) {
      at += 1;
      continue;
    }
    if (text[at] === '"') {
      return text.slice(1, at).replace(/\\"/g, '"');
    }
  }
  return text;
}

/** A single-quoted literal string's text; TOML gives it no escapes. */
function singleQuoted(text: string): string {
  const end = text.indexOf("'", 1);
  return end === -1 ? text : text.slice(1, end);
}

/** The form's value for one scalar line, or null for arrays and inline tables. */
function readScalar(raw: string): string | null {
  const text = raw.trim();
  if (text.startsWith("[") || text.startsWith("{")) {
    return null;
  }
  if (text.startsWith('"')) {
    return doubleQuoted(text);
  }
  if (text.startsWith("'")) {
    return singleQuoted(text);
  }
  const comment = text.indexOf("#");
  return (comment === -1 ? text : text.slice(0, comment)).trim();
}

export function readTweakSections(tomlText: string): TweakSection[] {
  const lines = tomlText.split("\n");
  const sections: TweakSection[] = [];
  let heading: string | null = null;

  for (let at = 0; at < lines.length; at += 1) {
    const header = sectionHeader(lines[at]);
    if (header !== null) {
      heading = header;
      sections.push({ heading, entries: [] });
      continue;
    }
    if (heading === null) {
      continue;
    }
    const match = lines[at].match(KEY_VALUE);
    if (!match) {
      continue;
    }
    const [, key, raw] = match;
    const value = readScalar(raw);
    if (value !== null) {
      sections[sections.length - 1].entries.push({
        key,
        value,
        initialValue: value,
        lineIndex: at,
      });
    }
  }
  return sections;
}

/** Format a form value for TOML: numbers and booleans bare, strings quoted. */
export function tomlValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "true" || trimmed === "false") {
    return trimmed;
  }
  const number = Number(trimmed);
  if (!Number.isNaN(number) && trimmed !== "") {
    return trimmed;
  }
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    return trimmed;
  }
  return `"${trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** The TOML with the changed entries written; everything else untouched. */
export function applyTweakSections(
  tomlText: string,
  sections: TweakSection[],
): string {
  const lines = tomlText.split("\n");
  const updates = new Map<number, string>();
  for (const section of sections) {
    for (const entry of section.entries) {
      if (entry.value === entry.initialValue) {
        continue;
      }
      if (!KEY_VALUE.test(lines[entry.lineIndex] ?? "")) {
        continue;
      }
      updates.set(entry.lineIndex, `${entry.key} = ${tomlValue(entry.value)}`);
    }
  }
  if (updates.size === 0) {
    return tomlText;
  }
  return lines.map((line, at) => updates.get(at) ?? line).join("\n");
}
