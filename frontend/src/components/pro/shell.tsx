"use client";

import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BookOpen, Globe, House, LogOut, Palette, QrCode, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type { ApiOptions } from "@/lib/api";
import { session } from "@/lib/session";
import { useToast } from "../ui/toast";
import { useApiErrorMessage } from "../use-api-error";
import { useOwner } from "../use-owner";

export interface Cafe {
  id: string;
  name: string;
  slug: string;
  city: string | null;
}

interface ProContextValue {
  email: string;
  /** Jeton du patron (pour les actions serveur, comme rafraîchir le menu public) */
  token: string | null;
  call: <T>(path: string, options?: Omit<ApiOptions, "token">) => Promise<T>;
  logout: () => void;
  /** null pendant le chargement */
  cafes: Cafe[] | null;
  /** Café choisi (une fois pour tout l'Espace Pro) */
  cafe: Cafe | null;
  selectCafe: (id: string) => void;
  addCafe: (cafe: Cafe) => void;
  loadError: string | null;
}

const ProContext = createContext<ProContextValue | null>(null);

export function usePro(): ProContextValue {
  const value = useContext(ProContext);
  if (!value) throw new Error("usePro hors de l'Espace Pro");
  return value;
}

/**
 * Lance une action et l'annonce : message de réussite en bas de l'écran,
 * ou message d'erreur traduit. busy désactive les boutons pendant l'envoi.
 */
export function useAction() {
  const toast = useToast();
  const message = useApiErrorMessage();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (work: () => Promise<void>, success?: string | (() => string | undefined)) => {
      setBusy(true);
      try {
        await work();
        const text = typeof success === "function" ? success() : success;
        if (text) toast(text);
        return true;
      } catch (err) {
        toast(message(err), "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toast, message],
  );
  return { busy, run };
}

const NAV = [
  { href: "/pro", key: "pro.nav.home", icon: House },
  { href: "/pro/menu", key: "menuPage.nav", icon: BookOpen },
  { href: "/pro/tables", key: "tablesPage.nav", icon: QrCode },
  { href: "/pro/apparence", key: "appearance.nav", icon: Palette },
  { href: "/pro/equipe", key: "teamPage.title", icon: Users },
] as const;

/** Espace Pro : barre latérale (ordinateur) ou onglets en bas (téléphone), café choisi une fois. */
export function ProShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const { ready, email, token, call, logout } = useOwner();
  const message = useApiErrorMessage();
  const [cafes, setCafes] = useState<Cafe[] | null>(null);
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const timer = setTimeout(() => setSlow(true), 4000);
    call<{ establishments: Cafe[] }>("/establishments/mine")
      .then((res) => {
        if (cancelled) return;
        setCafes(res.establishments);
        const stored = session.cafe();
        setCafeId(res.establishments.find((c) => c.id === stored)?.id ?? res.establishments[0]?.id ?? null);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(message(err));
      })
      .finally(() => {
        clearTimeout(timer);
        setSlow(false);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const selectCafe = useCallback((id: string) => {
    setCafeId(id);
    session.setCafe(id);
  }, []);
  const addCafe = useCallback((cafe: Cafe) => {
    setCafes((list) => [...(list ?? []), cafe]);
    setCafeId(cafe.id);
    session.setCafe(cafe.id);
  }, []);

  const cafe = cafes?.find((c) => c.id === cafeId) ?? null;
  const value = useMemo(
    () => ({ email, token, call, logout, cafes, cafe, selectCafe, addCafe, loadError }),
    [email, token, call, logout, cafes, cafe, selectCafe, addCafe, loadError],
  );

  const active = (href: string) => (href === "/pro" ? pathname === "/pro" : pathname.startsWith(href));

  const cafeSwitcher = (id: string) =>
    cafes && cafes.length > 1 && cafe ? (
      <select
        id={id}
        aria-label={t("pro.cafe")}
        className="field min-h-10 text-[15px] font-medium"
        value={cafe.id}
        onChange={(e) => selectCafe(e.target.value)}
      >
        {cafes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    ) : cafe ? (
      <p className="truncate px-1 text-[15px] font-medium" title={cafe.name}>
        {cafe.name}
      </p>
    ) : null;

  return (
    <ProContext.Provider value={value}>
      <div className="flex min-h-dvh flex-1">
        {/* Barre latérale (ordinateur) */}
        <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 border-e border-line bg-surface px-4 py-5 lg:flex">
          <Link href="/pro" className="px-1 text-xl font-semibold tracking-tight">
            Ma<span className="text-crema">Menu</span>
          </Link>
          <div className="flex flex-col gap-1">
            <p className="px-1 text-[13px] text-faint">{t("pro.cafe")}</p>
            {cafeSwitcher("cafe-switch-side") ?? <p className="skeleton h-6 w-32" />}
          </div>
          <nav aria-label={t("pro.space")} className="flex flex-col gap-1">
            {NAV.map(({ href, key, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] ${
                  active(href) ? "bg-raised font-medium text-fg" : "text-muted hover:bg-raised/60 hover:text-fg"
                }`}
              >
                <Icon aria-hidden className={`size-5 ${active(href) ? "text-crema" : ""}`} />
                {t(key)}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4">
            <LanguageLinks current={locale} />
            <p className="truncate px-1 text-sm text-faint" dir="ltr" title={email}>
              {email}
            </p>
            <button type="button" className="btn-quiet justify-start" onClick={logout}>
              <LogOut aria-hidden className="size-4 rtl:-scale-x-100" />
              {t("auth.logout")}
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Barre du haut (téléphone) */}
          <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-ink/90 px-4 py-3 backdrop-blur lg:hidden">
            <Link href="/pro" className="text-lg font-semibold tracking-tight">
              Ma<span className="text-crema">Menu</span>
            </Link>
            <div className="ms-auto min-w-0 max-w-[55%]">{cafeSwitcher("cafe-switch-top")}</div>
            <button type="button" className="btn-quiet btn-icon" onClick={logout}>
              <LogOut aria-hidden className="size-5 rtl:-scale-x-100" />
              <span className="sr-only">{t("auth.logout")}</span>
            </button>
          </header>

          <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10 print:block print:max-w-none print:p-0">
            {slow && cafes === null && (
              <p className="alert-info no-print" aria-live="polite">
                {t("proHome.wakeUp")}
              </p>
            )}
            {loadError && (
              <p role="alert" className="alert-error">
                {loadError}
              </p>
            )}
            {/* Changer de café recharge la page (rien de l'ancien café ne reste affiché) */}
            <Fragment key={cafeId ?? "none"}>{children}</Fragment>
          </main>
        </div>

        {/* Onglets en bas (téléphone) */}
        <nav
          aria-label={t("pro.space")}
          className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          {NAV.map(({ href, key, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[12px] ${
                active(href) ? "font-medium text-crema" : "text-muted"
              }`}
            >
              <Icon aria-hidden className="size-[22px]" />
              {t(key)}
            </Link>
          ))}
        </nav>
      </div>
    </ProContext.Provider>
  );
}

/** Choix de la langue (garde la même page). */
export function LanguageLinks({ current }: { current: string }) {
  const t = useTranslations("languages");
  const pathname = usePathname();
  return (
    <div className="flex items-center gap-1 px-1" role="group" aria-label={t(current as "fr")}>
      <Globe aria-hidden className="me-1 size-4 text-faint" />
      {routing.locales.map((l) => (
        <Link
          key={l}
          href={pathname}
          locale={l}
          lang={l}
          aria-current={l === current ? "true" : undefined}
          className={`rounded-md px-2 py-1 text-[13px] ${l === current ? "bg-raised text-fg" : "text-faint hover:text-fg"}`}
        >
          {l === "ar" ? "ع" : l.toUpperCase()}
        </Link>
      ))}
    </div>
  );
}
