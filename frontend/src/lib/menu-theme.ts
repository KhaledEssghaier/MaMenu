import type { CSSProperties } from "react";

/**
 * Styles du menu client. Chaque style redéfinit les mêmes variables que
 * l'interface (--ink, --surface, --fg, --crema…) sur le menu seulement :
 * tous les composants suivent sans changer leurs classes.
 */
export const BASE_THEMES = ["dark_luxury", "modern_glass", "classic_paper", "retro", "editorial"] as const;
export type BaseTheme = (typeof BASE_THEMES)[number];
export type CoverType = "background" | "dish_of_day" | "plain";

export interface MenuTheme {
  baseTheme: BaseTheme;
  primaryColor: string;
  showCover: boolean;
  coverType: CoverType;
  backgroundUrl: string | null;
  backgroundDim: number;
}

export interface CafeInfo {
  logoUrl: string | null;
  address: string;
  city: string;
  phone: string;
  instagram: string;
  facebook: string;
  wifiName: string;
  wifiPassword: string;
}

interface Palette {
  ink: string;
  surface: string;
  raised: string;
  line: string;
  lineStrong: string;
  fg: string;
  muted: string;
  faint: string;
  scheme: "dark" | "light";
  heading: string;
  headingWeight: number;
  /** Produits présentés en cartes (sinon en liste) */
  cards: boolean;
  /** Couleur proposée quand le patron choisit ce style */
  defaultColor: string;
}

const READEX = `"Readex Pro Variable", system-ui, sans-serif`;

export const PALETTES: Record<BaseTheme, Palette> = {
  // Sombre chic : le comptoir du soir, accent crema
  dark_luxury: {
    ink: "#16181B",
    surface: "#1E2125",
    raised: "#272B30",
    line: "#343A40",
    lineStrong: "#4A5158",
    fg: "#EEE8DF",
    muted: "#A7ACB2",
    faint: "#737A81",
    scheme: "dark",
    heading: READEX,
    headingWeight: 600,
    cards: false,
    defaultColor: "#E8A33D",
  },
  // Clair moderne : cartes blanches sur gris très clair
  modern_glass: {
    ink: "#F2F3F5",
    surface: "#FFFFFF",
    raised: "#EEF0F3",
    line: "#E1E4E8",
    lineStrong: "#C8CDD3",
    fg: "#15171A",
    muted: "#59606A",
    faint: "#8A9099",
    scheme: "light",
    heading: READEX,
    headingWeight: 600,
    cards: true,
    defaultColor: "#0F766E",
  },
  // Papier classique : carte de brasserie, titres à empattements (Amiri, latin et arabe)
  classic_paper: {
    ink: "#F3EDE2",
    surface: "#FBF7F0",
    raised: "#EDE5D7",
    line: "#DDD1BD",
    lineStrong: "#C6B79F",
    fg: "#2B241B",
    muted: "#6B5F50",
    faint: "#988B78",
    scheme: "light",
    heading: `"Amiri", Georgia, serif`,
    headingWeight: 700,
    cards: false,
    defaultColor: "#8C2F1C",
  },
  // Rétro : vert bouteille et moutarde, titres Lalezar
  retro: {
    ink: "#1D3832",
    surface: "#24443C",
    raised: "#2C5148",
    line: "#3C6157",
    lineStrong: "#56796E",
    fg: "#F4EAD5",
    muted: "#C3D1C6",
    faint: "#8DA59A",
    scheme: "dark",
    heading: `"Lalezar", ${READEX}`,
    headingWeight: 400,
    cards: true,
    defaultColor: "#F2B134",
  },
  // Éditorial : blanc, noir, grands titres serrés, une couleur vive
  editorial: {
    ink: "#FFFFFF",
    surface: "#FFFFFF",
    raised: "#F2F2F2",
    line: "#DADADA",
    lineStrong: "#111111",
    fg: "#111111",
    muted: "#555555",
    faint: "#8A8A8A",
    scheme: "light",
    heading: READEX,
    headingWeight: 700,
    cards: false,
    defaultColor: "#C8281D",
  },
};

export const DEFAULT_THEME: MenuTheme = {
  baseTheme: "dark_luxury",
  primaryColor: "#E8A33D",
  showCover: true,
  coverType: "background",
  backgroundUrl: null,
  backgroundDim: 55,
};

export const EMPTY_INFO: CafeInfo = {
  logoUrl: null,
  address: "",
  city: "",
  phone: "",
  instagram: "",
  facebook: "",
  wifiName: "",
  wifiPassword: "",
};

// ---------------------------------------------------------------------------
// Couleurs : luminance et contraste (WCAG)
// ---------------------------------------------------------------------------
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Texte posé sur la couleur principale : noir ou blanc, le plus lisible. */
export function inkOn(color: string): string {
  return contrast(color, "#111111") >= contrast(color, "#FFFFFF") ? "#111111" : "#FFFFFF";
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** Variables CSS du style choisi, à poser sur l'élément qui contient le menu. */
export function themeStyle(theme: MenuTheme): CSSProperties {
  const p = PALETTES[theme.baseTheme] ?? PALETTES.dark_luxury;
  const accent = HEX.test(theme.primaryColor) ? theme.primaryColor : p.defaultColor;
  // Si la couleur se lit mal sur le fond, les textes en couleur passent au texte principal
  const accentText = contrast(accent, p.ink) >= 3 ? accent : p.fg;
  return {
    "--ink": p.ink,
    "--surface": p.surface,
    "--raised": p.raised,
    "--line": p.line,
    "--line-strong": p.lineStrong,
    "--fg": p.fg,
    "--muted": p.muted,
    "--faint": p.faint,
    "--crema": accent,
    "--crema-strong": `color-mix(in srgb, ${accent} 85%, ${p.scheme === "dark" ? "#fff" : "#000"})`,
    "--crema-ink": inkOn(accent),
    "--crema-soft": `color-mix(in srgb, ${accent} ${p.scheme === "dark" ? 16 : 12}%, transparent)`,
    "--accent-text": accentText,
    "--menu-heading": p.heading,
    "--menu-heading-weight": String(p.headingWeight),
    colorScheme: p.scheme,
  } as CSSProperties;
}

/** Couleur la plus présente et la plus vive d'une image (logo), ou null. */
export function dominantColor(data: Uint8ClampedArray): string | null {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number; s: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    // Ni blanc, ni noir, ni gris
    if (max < 40 || (min > 225 && sat < 0.1) || sat < 0.25) continue;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const cur = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0, s: 0 };
    cur.n++;
    cur.r += r;
    cur.g += g;
    cur.b += b;
    cur.s += sat;
    buckets.set(key, cur);
  }
  let best: { n: number; r: number; g: number; b: number; s: number } | null = null;
  for (const v of buckets.values()) {
    if (!best || v.n * (0.5 + v.s / v.n) > best.n * (0.5 + best.s / best.n)) best = v;
  }
  if (!best) return null;
  const hex = (x: number) =>
    Math.round(x / best!.n)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`.toUpperCase();
}
