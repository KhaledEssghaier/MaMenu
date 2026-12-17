"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AtSign, Check, Clock, Globe, MapPin, Phone, RotateCw, UtensilsCrossed, Wifi, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { PALETTES, themeStyle, type CafeInfo } from "@/lib/menu-theme";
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

export function ClientMenu({
  cafe,
  categories,
  preview = false,
}: {
  cafe: Pick<PublicCafe, "name" | "slug" | "theme" | "info">;
  categories: PublicCategory[];
  /** Aperçu dans l'Espace Pro : pas de table scannée ni de choix de langue */
  preview?: boolean;
}) {
  const t = useTranslations("clientMenu");
  const locale = useLocale();
  const scanned = useScannedTable(cafe.slug);
  const table = preview ? null : scanned;
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const [open, setOpen] = useState<PublicProduct | null>(null);
  const chips = useRef<HTMLDivElement>(null);
  /** Après un clic sur une catégorie, on garde son surlignage le temps du défilement */
  const lockedUntil = useRef(0);
  const { theme, info } = cafe;
  const palette = PALETTES[theme.baseTheme] ?? PALETTES.dark_luxury;
  const coverPhoto = theme.showCover && theme.coverType === "background" ? theme.backgroundUrl : null;
  const dishOfDay =
    theme.showCover && theme.coverType === "dish_of_day"
      ? categories.flatMap((c) => c.products).find((p) => p.available && p.badges.includes("dish_of_day"))
      : undefined;

  // Catégorie visible à l'écran : surlignée dans la barre du haut
  useEffect(() => {
    if (preview) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0] && Date.now() > lockedUntil.current) setActive(visible[0].target.id.replace("cat-", ""));
      },
      { rootMargin: "-120px 0px -55% 0px" },
    );
    document.querySelectorAll("section[id^='cat-']").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [preview]);

  useEffect(() => {
    if (preview) return;
    chips.current
      ?.querySelector(`[data-cat="${active}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active, preview]);

  const logo = info.logoUrl && (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={info.logoUrl}
      alt=""
      width={64}
      height={64}
      className="size-16 shrink-0 rounded-2xl bg-surface object-contain p-1.5 shadow-[0_4px_16px_rgba(0,0,0,.18)]"
    />
  );
  const tableChip = table && (
    <p className="inline-flex items-center gap-1.5 rounded-full bg-crema px-3 py-1 text-sm font-medium text-crema-ink">
      <UtensilsCrossed aria-hidden className="size-3.5" />
      {table.kind === "takeaway" ? t("takeaway") : table.tableName}
    </p>
  );

  return (
    <div style={themeStyle(theme)} className="flex min-h-full flex-1 flex-col bg-ink text-fg">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
        {coverPhoto ? (
          <header className="relative isolate flex min-h-[240px] flex-col justify-end overflow-hidden px-5 pb-6 pt-16 text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverPhoto} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
            <div
              aria-hidden
              className="absolute inset-0 -z-10 bg-gradient-to-t from-black to-black/30"
              style={{ opacity: Math.max(0.35, theme.backgroundDim / 90) }}
            />
            <div className="absolute end-4 top-4 flex items-center gap-2">
              {tableChip}
              {!preview && <LanguageSwitch light />}
            </div>
            <div className="flex items-end gap-4">
              {logo}
              <div className="min-w-0">
                <h1 className="menu-heading text-[32px] leading-tight [text-shadow:0_2px_12px_rgba(0,0,0,.5)]">
                  {cafe.name}
                </h1>
                {info.city && <p className="mt-0.5 text-white/80">{info.city}</p>}
              </div>
            </div>
          </header>
        ) : (
          <header className="flex items-start gap-4 px-5 pb-5 pt-7">
            {logo}
            <div className="min-w-0 flex-1">
              {tableChip && <div className="mb-2">{tableChip}</div>}
              <h1 className="menu-heading text-[30px] leading-tight">{cafe.name}</h1>
              {info.city && <p className="mt-1 text-muted">{info.city}</p>}
            </div>
            {!preview && <LanguageSwitch />}
          </header>
        )}

        {dishOfDay && (
          <button
            type="button"
            onClick={() => setOpen(dishOfDay)}
            className="mx-5 mb-5 flex items-center gap-4 overflow-hidden rounded-2xl border border-line bg-surface text-start"
          >
            {dishOfDay.photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={dishOfDay.photoUrl} alt="" className="h-28 w-32 shrink-0 object-cover" />
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-1 py-4 pe-4 ps-1">
              <span className="badge badge-crema self-start">{t("dishOfDay")}</span>
              <span className="menu-heading truncate text-lg">{pick(dishOfDay.name, locale)}</span>
              <span dir="ltr" className="num font-semibold text-[color:var(--accent-text)] rtl:text-end">
                {formatPrice(dishOfDay.price, locale)} DT
              </span>
            </span>
          </button>
        )}

        {categories.length === 0 ? (
          <p className="card mx-5 p-6 text-muted">{t("empty")}</p>
        ) : (
          <>
            <nav
              aria-label={t("categories")}
              className="sticky top-0 z-20 border-b border-line bg-ink/90 backdrop-blur"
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

            <main className="flex flex-col gap-9 px-5 pb-12 pt-6">
              {categories.map((c) => (
                <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-20">
                  <h2 id={`h-${c.id}`} className="menu-heading mb-2 text-[22px]">
                    {pick(c.name, locale)}
                  </h2>
                  <ul className={palette.cards ? "flex flex-col gap-3 pt-1" : "flex flex-col"}>
                    {c.products.map((p) => (
                      <li
                        key={p.id}
                        className={
                          palette.cards
                            ? "rounded-2xl border border-line bg-surface px-4"
                            : "border-t border-line first:border-t-0"
                        }
                      >
                        <ProductRow product={p} onOpen={() => setOpen(p)} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </main>
          </>
        )}

        <CafeInfoSection info={info} />

        <footer className="mt-auto border-t border-line px-5 py-6 text-center text-sm text-faint">
          {t("poweredBy")}{" "}
          {preview ? (
            <span className="font-medium text-muted">MaMenu</span>
          ) : (
            <Link href="/" className="font-medium text-muted">
              MaMenu
            </Link>
          )}
        </footer>
      </div>

      {open && <ProductDialog product={open} style={themeStyle(theme)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ProductRow({ product: p, onOpen }: { product: PublicProduct; onOpen: () => void }) {
  const t = useTranslations("clientMenu");
  const tBadges = useTranslations("badges");
  const locale = useLocale();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full items-center gap-4 py-4 text-start ${p.available ? "" : "opacity-55"}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-medium">{pick(p.name, locale)}</span>
        {pick(p.description, locale) && (
          <span className="mt-0.5 line-clamp-2 block text-[15px] text-muted">{pick(p.description, locale)}</span>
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
  );
}

/** Téléphone, adresse, réseaux et Wi-Fi du café, en bas du menu. */
function CafeInfoSection({ info }: { info: CafeInfo }) {
  const t = useTranslations("clientMenu");
  const [copied, setCopied] = useState(false);
  const place = [info.address, info.city].filter(Boolean).join(", ");
  const rows = [
    info.phone && { icon: Phone, label: info.phone, href: `tel:${info.phone.replace(/[^+0-9]/g, "")}`, ltr: true },
    info.address && {
      icon: MapPin,
      label: place,
      href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`,
    },
    info.instagram && { icon: AtSign, label: `Instagram · ${handleOf(info.instagram)}`, href: info.instagram },
    info.facebook && { icon: AtSign, label: `Facebook · ${handleOf(info.facebook)}`, href: info.facebook },
  ].filter(Boolean) as { icon: typeof Phone; label: string; href: string; ltr?: boolean }[];
  if (rows.length === 0 && !info.wifiName) return null;

  return (
    <section aria-labelledby="info-title" className="flex flex-col gap-3 border-t border-line px-5 py-8">
      <h2 id="info-title" className="menu-heading text-[22px]">
        {t("infoTitle")}
      </h2>
      {info.wifiName && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-4">
            <Wifi aria-hidden className="size-6 shrink-0 text-[color:var(--accent-text)]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">{t("wifi")}</p>
              <p className="font-medium" dir="ltr">
                {info.wifiName}
              </p>
              {info.wifiPassword && (
                <p className="num text-muted" dir="ltr">
                  {info.wifiPassword}
                </p>
              )}
            </div>
            <button
              type="button"
              className="btn-primary btn-sm"
              aria-expanded={copied}
              onClick={() => {
                const done = () => setCopied(true);
                if (info.wifiPassword && navigator.clipboard) {
                  void navigator.clipboard.writeText(info.wifiPassword).then(done, done);
                } else done();
              }}
            >
              {copied ? <Check aria-hidden className="size-4" /> : <Wifi aria-hidden className="size-4" />}
              {t("wifiConnect")}
            </button>
          </div>
          {copied && (
            <div role="status" className="flex flex-col gap-1.5 border-t border-line pt-3 text-[15px]">
              <p className="font-medium">{info.wifiPassword ? t("wifiCopied") : t("wifiOpen")}</p>
              <p className="text-muted">{t("wifiSteps", { name: info.wifiName })}</p>
              <p className="text-sm text-faint">{t("wifiTip")}</p>
            </div>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <ul className="flex flex-col">
          {rows.map((row) => (
            <li key={row.href} className="border-t border-line first:border-t-0">
              <a
                href={row.href}
                target={row.href.startsWith("tel:") ? undefined : "_blank"}
                rel="noreferrer"
                className="flex min-h-12 items-center gap-3 py-2 text-[15px]"
              >
                <row.icon aria-hidden className="size-5 shrink-0 text-muted" />
                <span dir={row.ltr ? "ltr" : undefined}>{row.label}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** « https://instagram.com/cafe.jasmins » → « @cafe.jasmins » */
function handleOf(url: string): string {
  try {
    return `@${new URL(url).pathname.replace(/^\/+|\/+$/g, "").split("/")[0]}`;
  } catch {
    return url;
  }
}

/** Fiche d'un produit : grande photo, description, options. */
function ProductDialog({
  product,
  style,
  onClose,
}: {
  product: PublicProduct;
  style: React.CSSProperties;
  onClose: () => void;
}) {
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
      style={style}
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
            <h2 id="product-title" className="menu-heading text-2xl">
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
                  <li
                    key={o.id}
                    className="flex items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0"
                  >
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
function LanguageSwitch({ light = false }: { light?: boolean }) {
  const t = useTranslations("clientMenu");
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <details className="relative">
      <summary
        className={`btn-quiet btn-icon cursor-pointer list-none [&::-webkit-details-marker]:hidden ${
          light ? "bg-black/35 !text-white backdrop-blur hover:!bg-black/50" : ""
        }`}
      >
        <Globe aria-hidden className="size-5" />
        <span className="sr-only">{t("language")}</span>
      </summary>
      <div className="card absolute end-0 top-12 z-30 flex min-w-36 flex-col p-1.5 text-fg">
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
