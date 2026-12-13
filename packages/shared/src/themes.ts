// Les 6 thèmes du menu client, décrits uniquement par des variables.
// Un nouveau thème = un nouvel objet ici, sans toucher aux composants.

export type ThemeId =
  | "modern_glass"
  | "retro"
  | "classic_paper"
  | "dark_luxury"
  | "editorial"
  | "generated";

export type CardStyle = "glass" | "solid" | "minimal";

export interface ThemeTokens {
  id: ThemeId;
  /** Fond de page (sous la photo éventuelle) */
  background: string;
  /** Texte principal */
  ink: string;
  /** Texte secondaire */
  muted: string;
  /** Fond des cartes en style "plein" */
  surface: string;
  /** Fond des cartes en style "verre" */
  glass: string;
  /** Bordures et séparateurs */
  line: string;
  /** Couleur principale par défaut (le patron peut la remplacer) */
  accent: string;
  /** Texte posé sur la couleur principale */
  onAccent: string;
  /** Police des titres (la police du texte reste celle de l'app) */
  headingFont: string;
  /** Arrondi des cartes en px */
  radius: number;
  /** Le thème prévoit une photo de fond assombrie */
  usesBackgroundPhoto: boolean;
  /** Style de cartes proposé par défaut */
  defaultCardStyle: CardStyle;
}

export const THEMES: Record<ThemeId, ThemeTokens> = {
  modern_glass: {
    id: "modern_glass",
    background: "#2A1E17",
    ink: "#FFFFFF",
    muted: "#E7E5E4",
    surface: "#4A372B",
    glass: "rgba(255,255,255,0.12)",
    line: "rgba(255,255,255,0.26)",
    accent: "#C2410C",
    onAccent: "#FFFFFF",
    headingFont: "'Bricolage Grotesque', system-ui, sans-serif",
    radius: 20,
    usesBackgroundPhoto: true,
    defaultCardStyle: "glass",
  },
  retro: {
    id: "retro",
    background: "#F4E4C1",
    ink: "#2B2118",
    muted: "#5C4A3A",
    surface: "#FFF8E7",
    glass: "rgba(255,248,231,0.7)",
    line: "#2B2118",
    accent: "#B91C2E",
    onAccent: "#FFFFFF",
    headingFont: "'Abril Fatface', Georgia, serif",
    radius: 6,
    usesBackgroundPhoto: false,
    defaultCardStyle: "solid",
  },
  classic_paper: {
    id: "classic_paper",
    background: "#F7F3EC",
    ink: "#2D2A26",
    muted: "#5E5850",
    surface: "#FFFFFF",
    glass: "rgba(255,255,255,0.6)",
    line: "#CFC6B8",
    accent: "#8B5E34",
    onAccent: "#FFFFFF",
    headingFont: "'Playfair Display', Georgia, serif",
    radius: 2,
    usesBackgroundPhoto: false,
    defaultCardStyle: "minimal",
  },
  dark_luxury: {
    id: "dark_luxury",
    background: "#141414",
    ink: "#F5F0E6",
    muted: "#BDB5A6",
    surface: "#1F1F1F",
    glass: "rgba(255,255,255,0.06)",
    line: "#3A352C",
    accent: "#C9A45C",
    onAccent: "#1C1917",
    headingFont: "'Cormorant Garamond', Georgia, serif",
    radius: 12,
    usesBackgroundPhoto: true,
    defaultCardStyle: "solid",
  },
  editorial: {
    id: "editorial",
    background: "#F2EEE8",
    ink: "#111111",
    muted: "#4A4A4A",
    surface: "#FFFFFF",
    glass: "rgba(255,255,255,0.7)",
    line: "#DDD6CC",
    accent: "#C81E1E",
    onAccent: "#FFFFFF",
    headingFont: "'DM Serif Display', Georgia, serif",
    radius: 16,
    usesBackgroundPhoto: false,
    defaultCardStyle: "solid",
  },
  generated: {
    id: "generated",
    background: "#0F3D3E",
    ink: "#FFFFFF",
    muted: "#CDE3DF",
    surface: "#155152",
    glass: "rgba(255,255,255,0.1)",
    line: "rgba(255,255,255,0.24)",
    accent: "#F2A541",
    onAccent: "#1C1917",
    headingFont: "'Bricolage Grotesque', system-ui, sans-serif",
    radius: 20,
    usesBackgroundPhoto: true,
    defaultCardStyle: "glass",
  },
};

/** Réglages du patron (table public.themes) appliqués par-dessus un thème */
export interface ThemeOverrides {
  accent?: string;
  cardStyle?: CardStyle;
  backgroundDim?: number; // 0 à 90 (%)
}

/** Transforme un thème en variables CSS à poser sur la racine du menu client */
export function themeToCssVariables(
  theme: ThemeTokens,
  overrides: ThemeOverrides = {},
): Record<string, string> {
  const cardStyle = overrides.cardStyle ?? theme.defaultCardStyle;
  const cardBackground =
    cardStyle === "glass" ? theme.glass : cardStyle === "solid" ? theme.surface : "transparent";
  return {
    "--menu-bg": theme.background,
    "--menu-ink": theme.ink,
    "--menu-muted": theme.muted,
    "--menu-surface": theme.surface,
    "--menu-card-bg": cardBackground,
    "--menu-card-blur": cardStyle === "glass" ? "18px" : "0px",
    "--menu-line": theme.line,
    "--menu-accent": overrides.accent ?? theme.accent,
    "--menu-on-accent": theme.onAccent,
    "--menu-heading-font": theme.headingFont,
    "--menu-radius": `${cardStyle === "minimal" ? 0 : theme.radius}px`,
    "--menu-bg-dim": `${(overrides.backgroundDim ?? 55) / 100}`,
  };
}
