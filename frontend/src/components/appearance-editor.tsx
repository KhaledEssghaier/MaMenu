"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Eye, ImagePlus, Sparkles, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { refreshPublicMenu } from "@/app/actions/public-menu";
import { Link } from "@/i18n/navigation";
import {
  BASE_THEMES,
  contrast,
  dominantColor,
  PALETTES,
  type BaseTheme,
  type CafeInfo,
  type CoverType,
  type MenuTheme,
} from "@/lib/menu-theme";
import { compressPhoto, PhotoError } from "@/lib/photo";
import type { PublicCategory } from "@/lib/public-menu";
import { ClientMenu } from "./client-menu/client-menu";
import { usePro, useAction } from "./pro/shell";
import { NoCafe } from "./tables-manager";
import { PageHeader, Section, SkeletonRows } from "./ui/page-header";
import { Sheet } from "./ui/sheet";
import { useToast } from "./ui/toast";

interface Branding {
  theme: MenuTheme;
  info: CafeInfo;
}

/** Couleurs proposées pour chaque style (la première est celle du style) */
const SWATCHES: Record<BaseTheme, string[]> = {
  dark_luxury: ["#E8A33D", "#D9734E", "#C9A66B", "#7DBE8C", "#6FA8DC", "#E06C9F"],
  modern_glass: ["#0F766E", "#1D4ED8", "#C2410C", "#B91C1C", "#7C3AED", "#15171A"],
  classic_paper: ["#8C2F1C", "#1F4E3D", "#22395C", "#7A5A1E", "#5B2C4E", "#2B241B"],
  retro: ["#F2B134", "#E8704A", "#F4EAD5", "#7FC8B8", "#E9A0B1", "#C9D96F"],
  editorial: ["#C8281D", "#111111", "#1D4ED8", "#0F766E", "#F59E0B", "#9333EA"],
};

/** Menu de l'éditeur → ce que voit le client (catégories visibles, non vides). */
interface ProCategory {
  id: string;
  name: PublicCategory["name"];
  active: boolean;
  products: (PublicCategory["products"][number] & { newUntil?: string | null })[];
}
function toPublic(categories: ProCategory[]): PublicCategory[] {
  const today = new Date().toISOString().slice(0, 10);
  return categories
    .filter((c) => c.active && c.products.length > 0)
    .map((c) => ({
      id: c.id,
      name: c.name,
      products: c.products.map((p) => ({
        ...p,
        badges: p.badges.filter((b) => b !== "new" || !p.newUntil || p.newUntil >= today),
      })),
    }));
}

export function AppearanceEditor() {
  const t = useTranslations("appearance");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("apiErrors");
  const { cafe, cafes, call, token } = usePro();
  const { busy, run } = useAction();
  const toast = useToast();

  const [saved, setSaved] = useState<Branding | null>(null);
  const [draft, setDraft] = useState<Branding | null>(null);
  const [menu, setMenu] = useState<PublicCategory[]>([]);
  const [uploading, setUploading] = useState<"logo" | "cover" | null>(null);
  const [logoColor, setLogoColor] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (!cafe) return;
    void run(async () => {
      const [branding, pro] = await Promise.all([
        call<Branding>(`/establishments/${cafe.id}/branding`),
        call<{ categories: ProCategory[] }>(`/menu/pro?establishmentId=${cafe.id}`),
      ]);
      setSaved(branding);
      setDraft(branding);
      setMenu(toPublic(pro.categories));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cafe?.id]);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const hasDishOfDay = menu.some((c) => c.products.some((p) => p.badges.includes("dish_of_day")));

  if (cafes !== null && !cafe) return <NoCafe />;
  if (!draft || !cafe) {
    return (
      <>
        <PageHeader title={t("title")} description={t("subtitle")} />
        <SkeletonRows rows={5} />
      </>
    );
  }

  const theme = draft.theme;
  const info = draft.info;
  const setTheme = (patch: Partial<MenuTheme>) => setDraft((d) => d && { ...d, theme: { ...d.theme, ...patch } });
  const setInfo = (patch: Partial<CafeInfo>) => setDraft((d) => d && { ...d, info: { ...d.info, ...patch } });
  const palette = PALETTES[theme.baseTheme];
  const readable = contrast(theme.primaryColor, palette.ink) >= 3;

  const upload = async (kind: "logo" | "cover", file: File | undefined) => {
    if (!file) return;
    setUploading(kind);
    try {
      const blob = await compressPhoto(file, kind === "logo" ? { maxSide: 512, keepAlpha: true } : { maxSide: 1600 });
      if (kind === "logo") setLogoColor(await colorOf(blob));
      const { url } = await call<{ url: string }>(`/menu/media/${cafe.id}/${kind}`, { method: "PUT", body: blob });
      if (kind === "logo") setInfo({ logoUrl: url });
      else setTheme({ backgroundUrl: url, showCover: true, coverType: "background" });
    } catch (err) {
      toast(err instanceof PhotoError ? tErrors(err.code) : tErrors("generic"), "error");
    } finally {
      setUploading(null);
    }
  };

  const save = () =>
    void run(async () => {
      const result = await call<Branding>(`/establishments/${cafe.id}/branding`, { method: "PUT", body: draft });
      setSaved(result);
      setDraft(result);
      if (token) await refreshPublicMenu(cafe.slug, token).catch(() => false);
    }, t("saved"));

  const preview = <ClientMenu preview cafe={{ name: cafe.name, slug: cafe.slug, theme, info }} categories={menu} />;

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <>
            <a
              href={`/m/${cafe.slug}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary hidden sm:inline-flex"
            >
              <Eye aria-hidden className="size-4" />
              {t("openMenu")}
            </a>
            <button type="button" className="btn-primary" disabled={busy || !dirty} onClick={save}>
              {dirty ? tCommon("save") : t("upToDate")}
            </button>
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* Style */}
          <Section title={t("styleTitle")} description={t("styleHelp")} id="style-title">
            <div role="radiogroup" aria-labelledby="style-title" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {BASE_THEMES.map((key) => {
                const p = PALETTES[key];
                const selected = theme.baseTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme({ baseTheme: key, primaryColor: p.defaultColor })}
                    className={`flex flex-col overflow-hidden rounded-xl border text-start ${
                      selected ? "border-crema ring-2 ring-crema/40" : "border-line hover:border-line-strong"
                    }`}
                  >
                    <span
                      className="flex h-20 flex-col justify-end gap-1.5 p-3"
                      style={{ background: p.ink, color: p.fg }}
                    >
                      <span
                        style={{ fontFamily: p.heading, fontWeight: p.headingWeight }}
                        className="text-lg leading-none"
                      >
                        {t(`styles.${key}.sample`)}
                      </span>
                      <span className="flex gap-1.5">
                        <span className="h-2 w-10 rounded-full" style={{ background: p.defaultColor }} />
                        <span className="h-2 w-6 rounded-full" style={{ background: p.line }} />
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-2 bg-surface px-3 py-2.5 text-[15px]">
                      {t(`styles.${key}.name`)}
                      {selected && <Check aria-hidden className="size-4 text-crema" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>

          {/* Couleur */}
          <Section title={t("colorTitle")} description={t("colorHelp")} id="color-title">
            <div className="flex flex-wrap items-center gap-2.5">
              {[...new Set([...(logoColor ? [logoColor] : []), ...SWATCHES[theme.baseTheme]])].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setTheme({ primaryColor: c })}
                  aria-label={c === logoColor ? t("logoColor", { color: c }) : c}
                  aria-pressed={theme.primaryColor.toUpperCase() === c.toUpperCase()}
                  className={`relative size-10 rounded-full border border-line-strong ${
                    theme.primaryColor.toUpperCase() === c.toUpperCase()
                      ? "ring-2 ring-fg ring-offset-2 ring-offset-surface"
                      : ""
                  }`}
                  style={{ background: c }}
                >
                  {c === logoColor && (
                    <Sparkles
                      aria-hidden
                      className="absolute -end-1 -top-1 size-4 rounded-full bg-surface p-0.5 text-fg"
                    />
                  )}
                </button>
              ))}
              <label className="flex items-center gap-2 rounded-full border border-line px-2 py-1">
                <input
                  type="color"
                  value={theme.primaryColor}
                  onChange={(e) => setTheme({ primaryColor: e.target.value.toUpperCase() })}
                  className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  aria-label={t("customColor")}
                />
                <span className="num pe-2 text-sm text-muted" dir="ltr">
                  {theme.primaryColor.toUpperCase()}
                </span>
              </label>
            </div>
            {logoColor && <p className="help">{t("logoColorHelp")}</p>}
            {!readable && (
              <p className="flex items-center gap-2 text-sm text-crema">
                <TriangleAlert aria-hidden className="size-4 shrink-0" />
                {t("lowContrast")}
              </p>
            )}
          </Section>

          {/* Logo */}
          <Section title={t("logoTitle")} description={t("logoHelp")} id="logo-title">
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid size-20 place-items-center overflow-hidden rounded-2xl border border-dashed border-line-strong bg-raised">
                {info.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={info.logoUrl} alt={t("logoTitle")} className="size-full object-contain p-1.5" />
                ) : (
                  <ImagePlus aria-hidden className="size-6 text-faint" />
                )}
              </span>
              <FileButton
                label={info.logoUrl ? t("changeLogo") : t("addLogo")}
                busy={uploading === "logo"}
                busyLabel={t("uploading")}
                onFile={(f) => void upload("logo", f)}
              />
              {info.logoUrl && (
                <button type="button" className="btn-quiet" onClick={() => setInfo({ logoUrl: null })}>
                  {t("removeLogo")}
                </button>
              )}
            </div>
          </Section>

          {/* Couverture */}
          <Section title={t("coverTitle")} description={t("coverHelp")} id="cover-title">
            <div role="radiogroup" aria-labelledby="cover-title" className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["background", t("coverPhoto")],
                  ["dish_of_day", t("coverDish")],
                  ["plain", t("coverNone")],
                ] as [CoverType, string][]
              ).map(([value, label]) => {
                const selected =
                  value === "plain"
                    ? !theme.showCover || theme.coverType === "plain"
                    : theme.showCover && theme.coverType === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme({ coverType: value, showCover: value !== "plain" })}
                    className={`min-h-11 rounded-xl border px-3 text-[15px] ${
                      selected
                        ? "border-crema bg-crema-soft text-crema"
                        : "border-line text-muted hover:border-line-strong"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {theme.showCover && theme.coverType === "background" && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="grid h-20 w-32 place-items-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-raised">
                    {theme.backgroundUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={theme.backgroundUrl} alt={t("coverTitle")} className="size-full object-cover" />
                    ) : (
                      <ImagePlus aria-hidden className="size-6 text-faint" />
                    )}
                  </span>
                  <FileButton
                    label={theme.backgroundUrl ? t("changeCover") : t("addCover")}
                    busy={uploading === "cover"}
                    busyLabel={t("uploading")}
                    onFile={(f) => void upload("cover", f)}
                  />
                  {theme.backgroundUrl && (
                    <button type="button" className="btn-quiet" onClick={() => setTheme({ backgroundUrl: null })}>
                      {t("removeCover")}
                    </button>
                  )}
                </div>
                {theme.backgroundUrl && (
                  <div>
                    <label htmlFor="dim" className="label">
                      {t("dim", { value: theme.backgroundDim })}
                    </label>
                    <input
                      id="dim"
                      type="range"
                      min={0}
                      max={90}
                      step={5}
                      value={theme.backgroundDim}
                      onChange={(e) => setTheme({ backgroundDim: Number(e.target.value) })}
                      className="w-full max-w-sm accent-[var(--crema)]"
                    />
                  </div>
                )}
                {!theme.backgroundUrl && <p className="help">{t("noCoverYet")}</p>}
              </div>
            )}
            {theme.showCover && theme.coverType === "dish_of_day" && !hasDishOfDay && (
              <p className="help">{t("noDishOfDay")}</p>
            )}
          </Section>

          {/* Infos */}
          <Section title={t("infoTitle")} description={t("infoHelp")} id="info-title">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="i-phone"
                label={t("phone")}
                value={info.phone}
                onChange={(v) => setInfo({ phone: v })}
                dir="ltr"
                type="tel"
                placeholder="+216 71 000 000"
              />
              <Field id="i-city" label={t("city")} value={info.city} onChange={(v) => setInfo({ city: v })} max={80} />
              <div className="sm:col-span-2">
                <Field
                  id="i-address"
                  label={t("address")}
                  value={info.address}
                  onChange={(v) => setInfo({ address: v })}
                  max={120}
                />
              </div>
              <Field
                id="i-instagram"
                label="Instagram"
                value={info.instagram}
                onChange={(v) => setInfo({ instagram: v })}
                dir="ltr"
                placeholder="@moncafe"
                max={120}
              />
              <Field
                id="i-facebook"
                label="Facebook"
                value={info.facebook}
                onChange={(v) => setInfo({ facebook: v })}
                dir="ltr"
                placeholder="facebook.com/moncafe"
                max={160}
              />
              <Field
                id="i-wifi"
                label={t("wifiName")}
                value={info.wifiName}
                onChange={(v) => setInfo({ wifiName: v })}
                dir="ltr"
                max={64}
              />
              <Field
                id="i-wifi-pass"
                label={t("wifiPassword")}
                value={info.wifiPassword}
                onChange={(v) => setInfo({ wifiPassword: v })}
                dir="ltr"
                max={64}
              />
              <p className="help sm:col-span-2">
                {t("wifiHelp")}{" "}
                <Link href="/pro/tables/wifi" className="text-crema underline-offset-2 hover:underline">
                  {t("wifiPosterLink")}
                </Link>
              </p>
            </div>
          </Section>
        </div>

        {/* Aperçu en direct (ordinateur) */}
        <aside className="sticky top-6 hidden flex-col items-center gap-3 xl:flex" aria-label={t("preview")}>
          <PhoneFrame>{preview}</PhoneFrame>
          <p className="text-sm text-faint">{dirty ? t("previewDirty") : t("previewSaved")}</p>
        </aside>
      </div>

      {/* Téléphone et tablette : aperçu en plein écran, barre d'enregistrement */}
      <div className="no-print fixed inset-x-0 bottom-16 z-20 flex justify-center gap-2 px-4 pb-[env(safe-area-inset-bottom)] xl:hidden lg:bottom-6">
        <button
          type="button"
          className="btn-secondary shadow-[0_8px_30px_rgba(0,0,0,.4)]"
          onClick={() => setShowPreview(true)}
        >
          <Eye aria-hidden className="size-4" />
          {t("preview")}
        </button>
        {dirty && (
          <button
            type="button"
            className="btn-primary shadow-[0_8px_30px_rgba(0,0,0,.4)]"
            disabled={busy}
            onClick={save}
          >
            {tCommon("save")}
          </button>
        )}
      </div>
      {showPreview && (
        <Sheet title={t("preview")} onClose={() => setShowPreview(false)}>
          <div className="-mx-5 -my-5 flex-1">{preview}</div>
        </Sheet>
      )}
    </>
  );
}

/** Couleur dominante d'une image (logo), lue dans un petit canevas. */
async function colorOf(blob: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, 48, 48);
    bitmap.close();
    return dominantColor(ctx.getImageData(0, 0, 48, 48).data);
  } catch {
    return null;
  }
}

function PhoneFrame({ children }: { children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <div className="w-[375px] max-w-full rounded-[44px] border border-line-strong bg-[#0d0e10] p-3 shadow-[0_30px_80px_-30px_rgba(0,0,0,.9)]">
      <div
        ref={scroller}
        className="flex h-[700px] flex-col overflow-y-auto overflow-x-hidden rounded-[34px] [scrollbar-width:none]"
      >
        {children}
      </div>
    </div>
  );
}

function FileButton(props: {
  label: string;
  busy: boolean;
  busyLabel: string;
  onFile: (file: File | undefined) => void;
}) {
  return (
    <label
      className={`btn-secondary cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-crema ${
        props.busy ? "pointer-events-none opacity-60" : ""
      }`}
    >
      {props.busy ? props.busyLabel : props.label}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        disabled={props.busy}
        onChange={(e) => {
          props.onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function Field(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  dir?: "ltr";
  type?: string;
  placeholder?: string;
  max?: number;
}) {
  return (
    <div>
      <label htmlFor={props.id} className="label">
        {props.label}
      </label>
      <input
        id={props.id}
        className="field"
        dir={props.dir}
        type={props.type ?? "text"}
        maxLength={props.max ?? 40}
        placeholder={props.placeholder}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  );
}
