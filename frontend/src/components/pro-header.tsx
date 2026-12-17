"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

const NAV = [
  { href: "/pro", key: "proHome.title" },
  { href: "/pro/menu", key: "menuPage.nav" },
  { href: "/pro/tables", key: "tablesPage.nav" },
  { href: "/pro/equipe", key: "teamPage.title" },
] as const;

export function ProHeader({ email, onLogout }: { email: string; onLogout: () => void }) {
  const t = useTranslations();
  const pathname = usePathname();
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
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
      </div>
      <nav aria-label={t("pro.space")} className="flex gap-1 rounded-xl bg-[#E3E6EB] p-1 shadow-[inset_0_1px_3px_rgba(17,24,39,.14)]">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex-1 rounded-lg px-3 py-2 text-center text-sm ${
                active ? "bg-white font-semibold text-stone-900 shadow-sm" : "font-medium text-stone-600"
              }`}
            >
              {t(item.key)}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
