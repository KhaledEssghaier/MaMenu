import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALES, RTL_LOCALES, type Locale } from "@mamenu/shared";

// Langues de MaMenu : français par défaut, arabe (droite à gauche) et anglais.
// La liste vient du paquet partagé, pour que le backend utilise la même.
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
});

export type AppLocale = Locale;

// Sens d'écriture par langue
export { RTL_LOCALES };
export const directionOf = (locale: AppLocale): "rtl" | "ltr" =>
  RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
