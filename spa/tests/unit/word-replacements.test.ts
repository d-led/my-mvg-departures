import { describe, it, expect } from "vitest";
import { replaceWords } from "../../src/utils/word-replacements.js";

describe("word replacements", () => {
  it("strips the configured word case-insensitively and collapses spaces", () => {
    const replacements = { "\\s*schwebebahn\\s*": "" };

    expect(replaceWords("Schwebebahn", replacements)).toBe("");
    expect(replaceWords("W-Vohwinkel Schwebebahn", replacements)).toBe(
      "W-Vohwinkel",
    );
    expect(replaceWords("SCHWEBEBAHN W-Oberbarmen", replacements)).toBe(
      "W-Oberbarmen",
    );
  });

  it("applies rules in order and supports regex groups", () => {
    const replacements = {
      "\\b(Wuppertal) Hbf\\b": "$1",
      "Hauptstr\\.": "Hauptstraße",
    };

    expect(replaceWords("Wuppertal Hbf", replacements)).toBe("Wuppertal");
    expect(replaceWords("Wuppertal Hbf Hauptstr.", replacements)).toBe(
      "Wuppertal Hauptstraße",
    );
  });

  it("ignores an invalid regex instead of failing the board", () => {
    expect(
      replaceWords("W-Vohwinkel Schwebebahn", {
        "(": "broken",
        "\\s*Schwebebahn\\s*": "",
      }),
    ).toBe("W-Vohwinkel");
  });

  it("leaves text alone when no replacements are configured", () => {
    expect(replaceWords("W-Vohwinkel Schwebebahn", {})).toBe(
      "W-Vohwinkel Schwebebahn",
    );
    expect(replaceWords("W-Vohwinkel Schwebebahn")).toBe(
      "W-Vohwinkel Schwebebahn",
    );
  });
});
