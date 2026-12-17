import { describe, expect, it } from "vitest";
import { BASE_THEMES, contrast, DEFAULT_THEME, dominantColor, inkOn, PALETTES, themeStyle } from "../src/lib/menu-theme";

describe("styles du menu client", () => {
  it("chaque style a un texte lisible sur son fond (contraste ≥ 7)", () => {
    for (const key of BASE_THEMES) {
      const p = PALETTES[key];
      expect(contrast(p.fg, p.ink), key).toBeGreaterThanOrEqual(7);
      expect(contrast(p.muted, p.ink), `${key} secondaire`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("le texte posé sur la couleur principale est noir ou blanc, le plus lisible", () => {
    expect(inkOn("#E8A33D")).toBe("#111111");
    expect(inkOn("#1F4E3D")).toBe("#FFFFFF");
    for (const key of BASE_THEMES) {
      const c = PALETTES[key].defaultColor;
      expect(contrast(c, inkOn(c)), key).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("une couleur peu lisible sur le fond : les textes en couleur prennent la couleur du texte", () => {
    const style = themeStyle({ ...DEFAULT_THEME, baseTheme: "modern_glass", primaryColor: "#F4F4F0" }) as Record<string, string>;
    expect(style["--accent-text"]).toBe(PALETTES.modern_glass.fg);
    const ok = themeStyle({ ...DEFAULT_THEME, baseTheme: "modern_glass", primaryColor: "#0F766E" }) as Record<string, string>;
    expect(ok["--accent-text"]).toBe("#0F766E");
  });

  it("une couleur invalide revient à celle du style", () => {
    const style = themeStyle({ ...DEFAULT_THEME, baseTheme: "retro", primaryColor: "rouge" }) as Record<string, string>;
    expect(style["--crema"]).toBe(PALETTES.retro.defaultColor);
  });

  it("couleur du logo : la plus présente, sans le blanc, le noir ni la transparence", () => {
    const px = (r: number, g: number, b: number, a = 255) => [r, g, b, a];
    const data = new Uint8ClampedArray([
      ...Array(30).fill(px(255, 255, 255)).flat(),
      ...Array(20).fill(px(0, 0, 0)).flat(),
      ...Array(40).fill(px(200, 30, 30, 0)).flat(),
      ...Array(12).fill(px(30, 110, 90)).flat(),
      ...Array(4).fill(px(220, 160, 40)).flat(),
    ]);
    expect(dominantColor(data)).toBe("#1E6E5A");
    expect(dominantColor(new Uint8ClampedArray(px(255, 255, 255)))).toBeNull();
  });
});
