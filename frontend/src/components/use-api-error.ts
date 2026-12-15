"use client";

import { useTranslations } from "next-intl";
import { ApiError } from "@/lib/api";

/** Transforme une erreur de l'API en message traduit pour l'utilisateur. */
export function useApiErrorMessage() {
  const t = useTranslations("apiErrors");
  return (err: unknown): string => {
    const code = err instanceof ApiError ? err.code : "generic";
    return t.has(code) ? t(code) : t("generic");
  };
}
