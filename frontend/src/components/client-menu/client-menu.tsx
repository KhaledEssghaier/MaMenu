"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Clock, Globe, RotateCw, UtensilsCrossed, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type { Localized, PublicCafe, PublicCategory, PublicProduct } from "@/lib/public-menu";

/** Texte dans la langue du client, en français à défaut. */
export function pick(value: Partial<Localized> | undefined, locale: string): string {
  if (!value) return "";
  return (value[locale as keyof Localized] || value.fr || "").trim();
}

export function formatPrice(n: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-TN" : `${locale}-TN`, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(n);
}

/** Table scannée (gardée par la page /t/<jeton>), si elle est de ce café. */
function useScannedTable(slug: string): { tableName: string; kind: string } | null {
  const raw = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      return () => window.removeEventListener("storage", onChange);
    },
    () => {
      try {
        return sessionStorage.getItem("mamenu.table");
      } catch {
        return null;
      }
    },
    () => null,
  );
  return useMemo(() => {
    if (!raw) return null;
    try {
      const table = JSON.parse(raw) as { slug: string; tableName: string; kind: string };
      return table.slug === slug ? table : null;
    } catch {
      return null;
    }
  }, [raw, slug]);
}

export function ClientMenu({ cafe, categories }: { cafe: PublicCafe; categories: PublicCategory[] }) {
  const t = useTranslations("clientMenu");
  const tBadges = useTranslations("badges");
  const locale = useLocale();
  const table = useScannedTable(cafe.slug);
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const [open, setOpen] = useState<PublicProduct | null>(null);
  const chips = useRef<HTMLDivElement>(null);
  /** Après un clic sur une catégorie, on garde son surlignage le temps du défilement */
  const lockedUntil = useRef(0);

  // Catégorie visible à l'écran : surlignée dans la barre du haut
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0] && Date.now() > lockedUntil.current) setActive(visible[0].target.id.replace("cat-", ""));
      },
      { rootMargin: "-120px 0px -55% 0px" },
    );
    document.querySelectorAll("section[id^='cat-']").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    chips.current
      ?.querySelector(`[data-cat="${active}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
      <header className="flex items-start gap-3 px-5 pb-5 pt-7">
        <div className="min-w-0 flex-1">
          {table && (
            <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-crema-soft px-3 py-1 text-sm font-medium text-crema">
              <UtensilsCrossed aria-hidden className="size-3.5" />
              {table.kind === "takeaway" ? t("takeaway") : table.tableName}
            </p>
          )}
          <h1 className="text-[30px] font-semibold leading-tight">{cafe.name}</h1>
          {cafe.city && <p className="mt-1 text-muted">{cafe.city}</p>}
        </div>
        <LanguageSwitch />
      </header>

      {categories.length === 0 ? (
        <p className="card mx-5 p-6 text-muted">{t("empty")}</p>
      ) : (
        <>
          <nav
            aria-label={t("categories")}
            className="sticky top-0 z-20 border-b border-line bg-ink/92 backdrop-blur supports-[backdrop-filter]:bg-ink/80"
          >
            <div ref={chips} className="flex gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none]">
              {categories.map((c) => (
                <a
                  key={c.id}
                  data-cat={c.id}
                  href={`#cat-${c.id}`}
                  aria-current={active === c.id ? "true" : undefined}
                  onClick={() => {
                    lockedUntil.current = Date.now() + 1200;
                    setActive(c.id);
                  }}
                  className={`shrink-0 rounded-full px-4 py-2 text-[15px] ${
                    active === c.id ? "bg-crema font-medium text-crema-ink" : "border border-line text-muted"
                  }`}
                >
                  {pick(c.name, locale)}
                </a>
              ))}
            </div>
          </nav>

          <main className="flex flex-col gap-9 px-5 pb-16 pt-6">
            {categories.map((c) => (
              <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-20">
                <h2 id={`h-${c.id}`} className="mb-2 text-xl font-semibold">
                  {pick(c.name, locale)}
                </h2>
                <ul className="flex flex-col">
                  {c.products.map((p) => (
                    <li key={p.id} className="border-t border-line first:border-t-0">
                      <button
                        type="button"
                        onClick={() => setOpen(p)}
                        className={`flex w-full items-center gap-4 py-4 text-start ${p.available ? "" : "opacity-55"}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-[17px] font-medium">{pick(p.name, locale)}</span>
                          {pick(p.description, locale) && (
                            <span className="mt-0.5 line-clamp-2 block text-[15px] text-muted">
                              {pick(p.description, locale)}
                            </span>
                          )}
                          <span className="mt-2 flex flex-wrap items-center gap-2">
                            <span dir="ltr" className="num font-semibold">
                              {formatPrice(p.price, locale)} DT
                            </span>
                            {!p.available && <span className="badge">{t("soldOut")}</span>}
                            {p.available &&
                              p.badges.map((b) => (
                                <span key={b} className="badge badge-crema">
                                  {tBadges(b as "new")}
                                </span>
                              ))}
                          </span>
                        </span>
                        {p.photoUrl && (
                          // Photo déjà compressée à l'envoi (Supabase Storage)
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.photoUrl}
                            alt=""
                            width={104}
                            height={104}
                            loading="lazy"
                            decoding="async"
                            className={`size-[104px] shrink-0 rounded-2xl object-cover ${p.available ? "" : "grayscale"}`}
                          />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </main>
        </>
      )}

      <footer className="mt-auto border-t border-line px-5 py-6 text-center text-sm text-faint">
        {t("poweredBy")}{" "}
        <Link href="/" className="font-medium text-muted">
          Ma<span className="text-crema">Menu</span>
        </Link>
      </footer>

      {open && <ProductDialog product={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Fiche d'un produit : grande photo, description, options. */
function ProductDialog({ product, onClose }: { product: PublicProduct; onClose: () => void }) {
  const t = useTranslations("clientMenu");
  const tBadges = useTranslations("badges");
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);

  const groupHelp = (min: number, max: number) =>
    min > 0 ? t("required", { count: Math.max(min, 1) }) : max > 1 ? t("upTo", { count: max }) : t("optional");

  return (
    <dialog
      ref={dialog}
      className="bottom-sheet"
      aria-labelledby="product-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="relative shrink-0">
          {product.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.photoUrl}
              alt={pick(product.name, locale)}
              className={`aspect-[4/3] w-full object-cover ${product.available ? "" : "grayscale"}`}
            />
          ) : (
            <div className="h-14" />
          )}
          <button
            type="button"
            onClick={onClose}
            className="absolute end-3 top-3 grid size-10 place-items-center rounded-full bg-ink/80 text-fg backdrop-blur"
          >
            <X aria-hidden className="size-5" />
            <span className="sr-only">{t("close")}</span>
          </button>
        </div>
        <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-5">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {!product.available && <span className="badge">{t("soldOut")}</span>}
              {product.available &&
                product.badges.map((b) => (
                  <span key={b} className="badge badge-crema">
                    {tBadges(b as "new")}
                  </span>
                ))}
            </div>
            <h2 id="product-title" className="text-2xl font-semibold">
              {pick(product.name, locale)}
            </h2>
            {pick(product.description, locale) && <p className="text-muted">{pick(product.description, locale)}</p>}
            <p className="flex items-center gap-4">
              <span dir="ltr" className="num text-xl font-semibold">
                {formatPrice(product.price, locale)} DT
              </span>
              {product.prepMinutes > 0 && (
                <span className="flex items-center gap-1.5 text-sm text-muted">
                  <Clock aria-hidden className="size-4" />
                  {t("prep", { count: product.prepMinutes })}
                </span>
              )}
            </p>
          </div>

          {product.optionGroups.map((g) => (
            <div key={g.id} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold">{pick(g.name, locale)}</h3>
                <p className="text-sm text-faint">{groupHelp(g.minSelect, g.maxSelect)}</p>
              </div>
              <ul className="flex flex-col">
                {g.options.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0">
                    <span>{pick(o.name, locale)}</span>
                    {o.priceDelta !== 0 && (
                      <span dir="ltr" className="num text-muted">
                        {o.priceDelta > 0 ? "+" : "−"}
                        {formatPrice(Math.abs(o.priceDelta), locale)} DT
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <p className="alert-info text-[15px]">{t("orderSoon")}</p>
        </div>
      </div>
    </dialog>
  );
}

/** Choix de la langue du menu (garde la même page). */
function LanguageSwitch() {
  const t = useTranslations("clientMenu");
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <details className="relative">
      <summary className="btn-quiet btn-icon cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <Globe aria-hidden className="size-5" />
        <span className="sr-only">{t("language")}</span>
      </summary>
      <div className="card absolute end-0 top-12 z-30 flex min-w-36 flex-col p-1.5">
        {routing.locales.map((l) => (
          <Link
            key={l}
            href={pathname}
            locale={l}
            lang={l}
            aria-current={l === locale ? "true" : undefined}
            className={`rounded-lg px-3 py-2 text-[15px] ${l === locale ? "bg-raised text-fg" : "text-muted hover:text-fg"}`}
          >
            {t(`languages.${l}`)}
          </Link>
        ))}
      </div>
    </details>
  );
}

export function MenuSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-5 pt-8" aria-busy="true">
      <div className="skeleton h-9 w-2/3" />
      <div className="flex gap-2">
        <div className="skeleton h-10 w-24 rounded-full" />
        <div className="skeleton h-10 w-28 rounded-full" />
        <div className="skeleton h-10 w-20 rounded-full" />
      </div>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="flex flex-1 flex-col gap-2">
            <div className="skeleton h-5 w-1/2" />
            <div className="skeleton h-4 w-3/4" />
            <div className="skeleton h-4 w-16" />
          </div>
          <div className="skeleton size-[104px] rounded-2xl" />
        </div>
      ))}
    </div>
  );
}

export function UnknownCafe() {
  const t = useTranslations("clientMenu");
  return (
    <main className="flex flex-1 items-center justify-center px-5 py-16">
      <div className="card flex max-w-md flex-col gap-3 p-7 text-center">
        <h1 className="text-2xl font-semibold">{t("unknownTitle")}</h1>
        <p className="text-muted">{t("unknownText")}</p>
      </div>
    </main>
  );
}

export function MenuUnavailable() {
  const t = useTranslations("clientMenu");
  return (
    <main className="flex flex-1 items-center justify-center px-5 py-16">
      <div className="card flex max-w-md flex-col items-center gap-4 p-7 text-center">
        <h1 className="text-2xl font-semibold">{t("unavailableTitle")}</h1>
        <p className="text-muted">{t("unavailableText")}</p>
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          <RotateCw aria-hidden className="size-4" />
          {t("retry")}
        </button>
      </div>
    </main>
  );
}
