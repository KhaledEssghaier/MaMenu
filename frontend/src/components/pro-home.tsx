"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { usePro, useAction, type Cafe } from "./pro/shell";
import { PageHeader, Section, SkeletonRows } from "./ui/page-header";
import { Sheet } from "./ui/sheet";

/** Même règle que le serveur : « Café de la Plage » → « cafe-de-la-plage » */
function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** QR imprimés : retenu dans le navigateur quand le patron ouvre l'impression */
export const printedKey = (cafeId: string) => `mamenu.printed.${cafeId}`;

type StepKey = "menu" | "photos" | "tables" | "print" | "team";
const STEPS: { key: StepKey; href: string }[] = [
  { key: "menu", href: "/pro/menu" },
  { key: "photos", href: "/pro/menu" },
  { key: "tables", href: "/pro/tables" },
  { key: "print", href: "/pro/tables" },
  { key: "team", href: "/pro/equipe" },
];

interface MenuData {
  categories: { products: { photoUrl: string | null }[] }[];
}

export function ProHome() {
  const t = useTranslations("proHome");
  const { cafes, cafe, call, addCafe, selectCafe } = usePro();
  const [done, setDone] = useState<Record<StepKey, boolean> | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!cafe) return;
    let cancelled = false;
    const safe = <T,>(p: Promise<T>) => p.catch(() => null);
    void Promise.all([
      safe(call<MenuData>(`/menu/pro?establishmentId=${cafe.id}`)),
      safe(call<{ tables: { kind: string }[] }>(`/establishments/${cafe.id}/tables`)),
      safe(call<{ staff: unknown[] }>(`/auth/staff?establishmentId=${cafe.id}`)),
    ]).then(([menu, tables, staff]) => {
      if (cancelled) return;
      const products = menu?.categories.flatMap((c) => c.products) ?? [];
      let printed = false;
      try {
        printed = localStorage.getItem(printedKey(cafe.id)) === "1";
      } catch {
        // stockage indisponible
      }
      setDone({
        menu: products.length > 0,
        photos: products.some((p) => p.photoUrl),
        tables: (tables?.tables ?? []).some((x) => x.kind !== "takeaway"),
        print: printed,
        team: (staff?.staff.length ?? 0) > 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [cafe, call]);

  if (cafes === null) return <SkeletonRows rows={4} />;

  if (cafes.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6 py-6">
        <PageHeader title={t("welcomeTitle")} description={t("empty")} />
        <div className="card p-5 sm:p-6">
          <CafeForm onCreated={addCafe} />
        </div>
      </div>
    );
  }

  const count = done ? STEPS.filter((s) => done[s.key]).length : 0;
  const nextStep = done ? STEPS.find((s) => !done[s.key]) : undefined;

  return (
    <>
      <PageHeader
        title={cafe?.name ?? ""}
        description={done && !nextStep ? t("allDone") : t("setupIntro")}
        actions={
          cafe && (
            <span className="badge" dir="ltr">
              mamenu.tn/m/{cafe.slug}
            </span>
          )
        }
      />

      <Section title={t("setupTitle")} id="setup-title">
        {done === null ? (
          <SkeletonRows rows={5} />
        ) : (
          <>
            <div className="flex items-center gap-4">
              <div
                className="h-2 flex-1 overflow-hidden rounded-full bg-raised"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={STEPS.length}
                aria-valuenow={count}
                aria-label={t("setupProgress", { done: count, total: STEPS.length })}
              >
                <div
                  className="h-full rounded-full bg-crema transition-[width]"
                  style={{ width: `${(count / STEPS.length) * 100}%` }}
                />
              </div>
              <p className="num text-sm text-muted">{t("setupProgress", { done: count, total: STEPS.length })}</p>
            </div>
            <ol className="flex flex-col">
              {STEPS.map((step, i) => {
                const isDone = done[step.key];
                const isNext = nextStep?.key === step.key;
                return (
                  <li
                    key={step.key}
                    className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line py-4 first:border-t-0"
                  >
                    <span
                      aria-hidden
                      className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${
                        isDone
                          ? "bg-ok-soft text-ok"
                          : isNext
                            ? "bg-crema text-crema-ink"
                            : "border border-line text-faint"
                      }`}
                    >
                      {isDone ? <Check className="size-4" strokeWidth={3} /> : i + 1}
                    </span>
                    <div className="min-w-0 flex-1 basis-48">
                      <p className={`font-medium ${isDone ? "text-muted" : ""}`}>
                        {t(`steps.${step.key}.title`)}
                        {isDone && <span className="sr-only"> — {t("stepDone")}</span>}
                      </p>
                      {!isDone && <p className="text-[15px] text-muted">{t(`steps.${step.key}.text`)}</p>}
                    </div>
                    {!isDone && (
                      <Link
                        href={step.href}
                        className={isNext ? "btn-primary btn-sm" : "btn-secondary btn-sm hidden sm:inline-flex"}
                      >
                        {t(`steps.${step.key}.action`)}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </Section>

      <Section
        title={t("title")}
        id="cafes-title"
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden className="size-4" />
            {t("addAnother")}
          </button>
        }
      >
        <ul className="flex flex-col">
          {cafes.map((c) => (
            <li key={c.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.name}</p>
                <p className="truncate text-sm text-faint" dir="ltr">
                  mamenu.tn/m/{c.slug}
                  {c.city ? ` · ${c.city}` : ""}
                </p>
              </div>
              {c.id === cafe?.id ? (
                <span className="badge badge-crema">{t("current")}</span>
              ) : (
                <button type="button" className="btn-quiet" onClick={() => selectCafe(c.id)}>
                  {t("switchTo")}
                </button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      {creating && (
        <Sheet title={t("createTitle")} onClose={() => setCreating(false)}>
          <CafeForm
            onCreated={(c) => {
              addCafe(c);
              setCreating(false);
            }}
          />
        </Sheet>
      )}
    </>
  );
}

/** Création d'un café (nom, adresse du menu, ville). */
function CafeForm({ onCreated }: { onCreated: (cafe: Cafe) => void }) {
  const t = useTranslations("proHome");
  const { call } = usePro();
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  const create = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void run(async () => {
      const cafe = await call<Cafe>("/establishments/", {
        method: "POST",
        body: { name, city: city || undefined, slug: slug || undefined },
      });
      onCreated(cafe);
    }, t("created"));
  };

  return (
    <form onSubmit={create} className="flex flex-col gap-5">
      <div>
        <label htmlFor="cafe-name" className="label">
          {t("cafeName")}
        </label>
        <input
          id="cafe-name"
          className="field"
          required
          minLength={2}
          maxLength={80}
          placeholder={t("cafeNamePlaceholder")}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugEdited) setSlug(slugify(e.target.value));
          }}
        />
      </div>
      <div>
        <label htmlFor="cafe-slug" className="label">
          {t("slug")}
        </label>
        <input
          id="cafe-slug"
          className="field"
          dir="ltr"
          required
          pattern="[a-z0-9\-]{3,60}"
          value={slug}
          onChange={(e) => {
            setSlug(e.target.value.toLowerCase());
            setSlugEdited(true);
          }}
          aria-describedby="slug-help"
        />
        <p id="slug-help" className="help">
          {t("slugHelp", { slug: slug || "…" })}
        </p>
      </div>
      <div>
        <label htmlFor="cafe-city" className="label">
          {t("cafeCity")}
        </label>
        <input id="cafe-city" className="field" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />
      </div>
      <button type="submit" className="btn-primary self-start" disabled={busy}>
        {t("create")}
      </button>
    </form>
  );
}
