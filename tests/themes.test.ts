import { describe, expect, it } from "vitest";
import { THEMES, themeToCssVariables } from "../src/themes/themes";
import { contrastRatio, fixAccentForText, isReadable } from "../src/lib/contrast";

describe("thèmes", () => {
  it("il y a 6 thèmes", () => {
    expect(Object.keys(THEMES)).toHaveLength(6);
  });

  for (const theme of Object.values(THEMES)) {
    it(`${theme.id} : texte principal lisible sur le fond`, () => {
      expect(isReadable(theme.ink, theme.background)).toBe(true);
    });
    it(`${theme.id} : texte lisible sur la couleur principale`, () => {
      expect(contrastRatio(theme.onAccent, theme.accent)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("transforme un thème en variables CSS avec les choix du patron", () => {
    const vars = themeToCssVariables(THEMES.modern_glass, { accent: "#0F766E", cardStyle: "minimal" });
    expect(vars["--menu-accent"]).toBe("#0F766E");
    expect(vars["--menu-radius"]).toBe("0px");
  });
});

describe("contrôle du contraste", () => {
  it("noir sur blanc = 21", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
  });
  it("corrige une couleur trop claire pour du texte blanc", () => {
    const fixed = fixAccentForText("#FDBA74", "#FFFFFF");
    expect(isReadable("#FFFFFF", fixed)).toBe(true);
  });
});
