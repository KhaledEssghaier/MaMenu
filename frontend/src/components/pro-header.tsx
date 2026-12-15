"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function ProHeader({ email, onLogout }: { email: string; onLogout: () => void }) {
  const t = useTranslations();
  return (
    <header className="flex items-center gap-3">
      <Link href="/pro" className="text-lg font-bold tracking-tight">
        Ma<span className="text-accent">Menu</span>
      </Link>
      <span className="text-sm text-stone-500">{t("pro.space")}</span>
      <span className="ms-auto hidden truncate text-sm text-stone-600 sm:block" dir="ltr">
        {email}
      </span>
      <button type="button" onClick={onLogout} className="btn-ghost ms-auto sm:ms-0">
        {t("auth.logout")}
      </button>
    </header>
  );
}
