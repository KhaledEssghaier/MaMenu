// Contrôle automatique du contraste (règle WCAG 2.1) :
// quand le patron choisit une couleur, l'app vérifie que le texte reste lisible.

/** Seuil WCAG AA pour du texte normal */
export const MIN_CONTRAST = 4.5;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`Couleur invalide : ${hex}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Rapport de contraste entre deux couleurs, de 1 à 21 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [light, dark] = la > lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
}

export function isReadable(text: string, background: string, min = MIN_CONTRAST): boolean {
  return contrastRatio(text, background) >= min;
}

/** Choisit le texte (blanc ou presque noir) le plus lisible sur une couleur */
export function bestTextOn(background: string): "#FFFFFF" | "#1C1917" {
  return contrastRatio("#FFFFFF", background) >= contrastRatio("#1C1917", background)
    ? "#FFFFFF"
    : "#1C1917";
}

/**
 * Propose une version corrigée d'une couleur de bouton trop claire ou trop foncée :
 * on l'assombrit (ou l'éclaircit) par petits pas jusqu'à atteindre le seuil
 * avec le texte donné. Retourne la couleur d'origine si elle est déjà lisible.
 */
export function fixAccentForText(accent: string, text: string, min = MIN_CONTRAST): string {
  if (isReadable(text, accent, min)) return accent;
  const darken = relativeLuminance(text) > 0.5;
  let [r, g, b] = hexToRgb(accent);
  for (let i = 0; i < 40; i++) {
    const f = darken ? 0.93 : 1.07;
    [r, g, b] = [r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(darken ? c * f : c + (255 - c) * 0.07)))) as [
      number,
      number,
      number,
    ];
    const candidate = `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    if (isReadable(text, candidate, min)) return candidate;
  }
  return darken ? "#000000" : "#FFFFFF";
}
