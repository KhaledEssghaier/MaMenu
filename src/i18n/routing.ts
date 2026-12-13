import { defineRouting } from "next-intl/routing";

// Langues de MaMenu : français par défaut, arabe (droite à gauche) et anglais.
export const routing = defineRouting({
  locales: ["fr", "ar", "en"],
  defaultLocale: "fr",
});

export type AppLocale = (typeof routing.locales)[number];

// Sens d'écriture par langue
export const RTL_LOCALES: readonly AppLocale[] = ["ar"];
export const directionOf = (locale: AppLocale): "rtl" | "ltr" =>
  RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
