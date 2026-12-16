"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { compressPhoto, PhotoError } from "@/lib/photo";
import { session } from "@/lib/session";
import { ProHeader } from "./pro-header";
import { useApiErrorMessage } from "./use-api-error";
import { useOwner } from "./use-owner";

type Localized = { fr: string; ar?: string; en?: string };
interface OptionItem {
  name: Localized;
  priceDelta: number;
}
interface OptionGroup {
  name: Localized;
  minSelect: number;
  maxSelect: number;
  options: OptionItem[];
}
interface Product {
  id: string;
  categoryId: string;
  name: Localized;
  description: Partial<Localized>;
  price: number;
  photoUrl: string | null;
  available: boolean;
  prepMinutes: number;
  station: "kitchen" | "bar";
  badges: Badge[];
  optionGroups: OptionGroup[];
}
interface Category {
  id: string;
  name: Localized;
  active: boolean;
  products: Product[];
}
interface Cafe {
  id: string;
  name: string;
}

const BADGES = ["dish_of_day", "new", "spicy", "vegetarian"] as const;
type Badge = (typeof BADGES)[number];

/** Texte dans la langue de l'écran, ou en français à défaut. */
function pick(value: Partial<Localized> | undefined, locale: string): string {
  if (!value) return "";
  return (value[locale as keyof Localized] || value.fr || "").trim();
}

function formatPrice(n: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-TN" : `${locale}-TN`, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(n);
}

export function MenuEditor() {
  const t = useTranslations("menuPage");
  const tEditor = useTranslations("pro.menuEditor");
  const tCommon = useTranslations("common");
  const tBadges = useTranslations("badges");
  const locale = useLocale();
  const { ready, email, call, logout } = useOwner();
  const message = useApiErrorMessage();

  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [menu, setMenu] = useState<Category[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  /** Produit en cours d'édition : existant, ou nouveau dans une catégorie */
  const [editing, setEditing] = useState<{ product: Product | null; categoryId: string } | null>(null);

  const reload = useCallback(
    async (id: string) => {
      const res = await call<{ categories: Category[] }>(`/menu/pro?establishmentId=${id}`);
      setMenu(res.categories);
    },
    [call],
  );

  const act = useCallback(
    async (work: () => Promise<void>, done?: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await work();
        if (done) setNotice(done);
      } catch (err) {
        setError(message(err));
      } finally {
        setBusy(false);
      }
    },
    [message],
  );

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const res = await call<{ establishments: Cafe[] }>("/establishments/mine");
      if (cancelled) return;
      setCafes(res.establishments);
      const stored = session.cafe();
      const chosen = res.establishments.find((c) => c.id === stored)?.id ?? res.establishments[0]?.id ?? null;
      setCafeId(chosen);
      if (chosen) await reload(chosen);
      else setMenu([]);
    })().catch((err) => {
      if (!cancelled) setError(message(err));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!cafeId && menu !== null) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
        <ProHeader email={email} onLogout={logout} />
        <p className="text-stone-600">{tEditor("title")}</p>
      </main>
    );
  }

  const move = (ids: string[], index: number, delta: number) => {
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    return next;
  };

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <ProHeader email={email} onLogout={logout} />

      <div className="flex flex-wrap items-end gap-3">
        <div className="me-auto">
          <h1 className="text-3xl font-bold">{tEditor("title")}</h1>
          <p className="text-stone-600">{tEditor("subtitle")}</p>
        </div>
        {cafes.length > 1 && cafeId && (
          <select
            aria-label={tEditor("title")}
            className="field w-auto"
            value={cafeId}
            onChange={(e) => {
              setCafeId(e.target.value);
              session.setCafe(e.target.value);
              setMenu(null);
              void act(() => reload(e.target.value));
            }}
          >
            {cafes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {error && (
          <p role="alert" className="alert-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="alert-ok">
            {notice}
          </p>
        )}
      </div>

      {menu === null && !error && <p className="text-stone-600">{tCommon("loading")}</p>}

      {menu !== null && menu.length === 0 && cafeId && (
        <section className="card-3d flex flex-col gap-3 p-5">
          <h2 className="text-xl font-bold">{t("empty")}</h2>
          <p className="text-stone-600">{t("demoHelp")}</p>
          <button
            type="button"
            className="btn-primary self-start"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const res = await call<{ categories: number; products: number }>("/menu/demo", {
                  method: "POST",
                  body: { establishmentId: cafeId },
                });
                await reload(cafeId);
                setNotice(t("demoDone", res));
              })
            }
          >
            {t("useDemo")}
          </button>
        </section>
      )}

      {menu?.map((category, index) => (
        <section key={category.id} className="card-3d flex flex-col gap-3 p-5" aria-labelledby={`cat-${category.id}`}>
          <div className="flex flex-wrap items-center gap-2">
            {renaming?.id === category.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    await call(`/menu/categories/${category.id}`, {
                      method: "PATCH",
                      body: { name: { ...category.name, fr: renaming.value } },
                    });
                    setRenaming(null);
                    await reload(cafeId!);
                  });
                }}
              >
                <label htmlFor={`rename-${category.id}`} className="sr-only">
                  {t("categoryName")}
                </label>
                <input
                  id={`rename-${category.id}`}
                  className="field"
                  required
                  maxLength={60}
                  value={renaming.value}
                  onChange={(e) => setRenaming({ id: category.id, value: e.target.value })}
                />
                <button type="submit" className="btn-primary" disabled={busy}>
                  {tCommon("save")}
                </button>
              </form>
            ) : (
              <h2 id={`cat-${category.id}`} className="me-auto text-xl font-bold">
                {pick(category.name, locale)}
                {!category.active && (
                  <span className="ms-2 rounded-full bg-stone-200 px-2 py-0.5 align-middle text-sm font-medium text-stone-600">
                    {t("hidden")}
                  </span>
                )}
              </h2>
            )}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className="btn-ghost"
                aria-label={`${t("moveUp")} : ${pick(category.name, locale)}`}
                disabled={busy || index === 0}
                onClick={() =>
                  void act(async () => {
                    await call("/menu/categories/order", {
                      method: "PUT",
                      body: { establishmentId: cafeId, ids: move(menu.map((c) => c.id), index, -1) },
                    });
                    await reload(cafeId!);
                  })
                }
              >
                ↑
              </button>
              <button
                type="button"
                className="btn-ghost"
                aria-label={`${t("moveDown")} : ${pick(category.name, locale)}`}
                disabled={busy || index === menu.length - 1}
                onClick={() =>
                  void act(async () => {
                    await call("/menu/categories/order", {
                      method: "PUT",
                      body: { establishmentId: cafeId, ids: move(menu.map((c) => c.id), index, 1) },
                    });
                    await reload(cafeId!);
                  })
                }
              >
                ↓
              </button>
              <button type="button" className="btn-ghost" onClick={() => setRenaming({ id: category.id, value: category.name.fr })}>
                {t("rename")}
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    await call(`/menu/categories/${category.id}`, { method: "PATCH", body: { active: !category.active } });
                    await reload(cafeId!);
                  })
                }
              >
                {category.active ? t("hide") : t("show")}
              </button>
              <button
                type="button"
                className="btn-ghost btn-danger"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(t("deleteCategoryConfirm", { name: pick(category.name, locale), count: category.products.length })))
                    return;
                  void act(async () => {
                    await call(`/menu/categories/${category.id}`, { method: "DELETE" });
                    await reload(cafeId!);
                  });
                }}
              >
                {tCommon("delete")}
              </button>
            </div>
          </div>

          {category.products.length === 0 ? (
            <p className="text-stone-500">{t("noProducts")}</p>
          ) : (
            <ul className="divide-y divide-stone-200">
              {category.products.map((product, pIndex) => (
                <li key={product.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-0">
                  <ProductThumb url={product.photoUrl} available={product.available} />
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold ${product.available ? "" : "text-stone-400 line-through"}`}>
                      {pick(product.name, locale)}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 text-sm text-stone-600">
                      <span dir="ltr" className="whitespace-nowrap">{formatPrice(product.price, locale)} DT</span>
                      <span aria-hidden>·</span>
                      <span>{tCommon("minutes", { count: product.prepMinutes })}</span>
                      {product.badges.map((b) => (
                        <span key={b} className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800">
                          {tBadges(b)}
                        </span>
                      ))}
                      {product.optionGroups.length > 0 && (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs">
                          {t("options")} · {product.optionGroups.length}
                        </span>
                      )}
                    </p>
                  </div>
                  </div>
                  <label className="me-auto flex min-h-11 items-center gap-2 text-sm sm:me-0">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--accent)]"
                      checked={product.available}
                      disabled={busy}
                      onChange={(e) => {
                        const available = e.target.checked;
                        // Affichage immédiat, puis enregistrement (retour en arrière en cas d'erreur)
                        setMenu((list) =>
                          list?.map((c) => ({
                            ...c,
                            products: c.products.map((p) => (p.id === product.id ? { ...p, available } : p)),
                          })) ?? null,
                        );
                        void act(async () => {
                          try {
                            await call(`/menu/products/${product.id}/availability`, { method: "PATCH", body: { available } });
                          } catch (err) {
                            await reload(cafeId!);
                            throw err;
                          }
                        });
                      }}
                    />
                    {product.available ? tEditor("available") : t("soldOut")}
                  </label>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`${t("moveUp")} : ${pick(product.name, locale)}`}
                      disabled={busy || pIndex === 0}
                      onClick={() =>
                        void act(async () => {
                          await call("/menu/products/order", {
                            method: "PUT",
                            body: { categoryId: category.id, ids: move(category.products.map((p) => p.id), pIndex, -1) },
                          });
                          await reload(cafeId!);
                        })
                      }
                    >
                      ↑
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setEditing({ product, categoryId: category.id })}>
                      {tCommon("edit")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn-ghost self-start" onClick={() => setEditing({ product: null, categoryId: category.id })}>
            + {tEditor("addProduct")}
          </button>
        </section>
      ))}

      {menu !== null && cafeId && (
        <form
          className="card-3d flex flex-wrap items-end gap-3 p-5"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void act(async () => {
              await call("/menu/categories", { method: "POST", body: { establishmentId: cafeId, name: { fr: newCategory } } });
              setNewCategory("");
              await reload(cafeId);
            });
          }}
        >
          <div className="min-w-48 flex-1">
            <label htmlFor="new-category" className="label">
              {t("newCategory")}
            </label>
            <input
              id="new-category"
              className="field"
              required
              maxLength={60}
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={busy || !newCategory.trim()}>
            {tCommon("add")}
          </button>
        </form>
      )}

      {editing && cafeId && menu && (
        <ProductForm
          key={editing.product?.id ?? `new-${editing.categoryId}`}
          establishmentId={cafeId}
          categories={menu}
          categoryId={editing.categoryId}
          product={editing.product}
          busy={busy}
          onCancel={() => setEditing(null)}
          onDelete={
            editing.product
              ? () => {
                  const p = editing.product!;
                  if (!window.confirm(t("deleteProductConfirm", { name: pick(p.name, locale) }))) return;
                  void act(async () => {
                    await call(`/menu/products/${p.id}`, { method: "DELETE" });
                    setEditing(null);
                    await reload(cafeId);
                  });
                }
              : undefined
          }
          onSave={(payload, groups, photo) =>
            act(async () => {
              let id = editing.product?.id;
              if (id) {
                await call(`/menu/products/${id}`, { method: "PATCH", body: payload });
              } else {
                const res = await call<{ id: string }>("/menu/products", {
                  method: "POST",
                  body: { ...payload, establishmentId: cafeId },
                });
                id = res.id;
              }
              await call(`/menu/products/${id}/options`, { method: "PUT", body: { groups } });
              if (photo?.kind === "set") {
                await call(`/menu/products/${id}/photo`, { method: "PUT", body: photo.blob });
              } else if (photo?.kind === "remove") {
                await call(`/menu/products/${id}/photo`, { method: "DELETE" });
              }
              setEditing(null);
              await reload(cafeId);
            }, t("saved"))
          }
        />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------
// Formulaire d'un produit (ajout ou modification)
// ---------------------------------------------------------------------------
/** Changement de photo demandé dans le formulaire, appliqué à l'enregistrement */
type PhotoChange = { kind: "set"; blob: Blob } | { kind: "remove" } | null;

/** Vignette carrée d'un produit (ou une case vide). */
function ProductThumb({ url, available }: { url: string | null; available: boolean }) {
  return url ? (
    // Photo déjà réduite et compressée à l'envoi, servie par Supabase Storage
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      loading="lazy"
      className={`size-14 shrink-0 rounded-xl object-cover ${available ? "" : "opacity-40 grayscale"}`}
    />
  ) : (
    <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-xl bg-stone-100 text-xl text-stone-400">
      ◻
    </span>
  );
}

interface ProductPayload {
  categoryId: string;
  name: Localized;
  description: Localized;
  price: number;
  prepMinutes: number;
  station: "kitchen" | "bar";
  badges: Badge[];
}

function ProductForm(props: {
  establishmentId: string;
  categories: Category[];
  categoryId: string;
  product: Product | null;
  busy: boolean;
  onCancel: () => void;
  onDelete?: () => void;
  onSave: (payload: ProductPayload, groups: OptionGroup[], photo: PhotoChange) => Promise<void>;
}) {
  const { categories, product, busy, onCancel, onDelete, onSave } = props;
  const t = useTranslations("menuPage");
  const tEditor = useTranslations("pro.menuEditor");
  const tCommon = useTranslations("common");
  const tBadges = useTranslations("badges");
  const tErrors = useTranslations("apiErrors");
  const locale = useLocale();

  const [photo, setPhoto] = useState<PhotoChange>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoState, setPhotoState] = useState<{ working: boolean; error: string | null; size: number | null }>({
    working: false,
    error: null,
    size: null,
  });
  // Libère l'aperçu local quand il change ou que le formulaire se ferme
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const shownPhoto = preview ?? (photo?.kind === "remove" ? null : (product?.photoUrl ?? null));

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoState({ working: true, error: null, size: null });
    try {
      const blob = await compressPhoto(file);
      setPhoto({ kind: "set", blob });
      setPreview(URL.createObjectURL(blob));
      setPhotoState({ working: false, error: null, size: blob.size });
    } catch (err) {
      const code = err instanceof PhotoError ? err.code : "photo_unreadable";
      setPhotoState({ working: false, error: tErrors(code), size: null });
    }
  };

  const [categoryId, setCategoryId] = useState(product?.categoryId ?? props.categoryId);
  const [name, setName] = useState<Localized>({ fr: "", ar: "", en: "", ...product?.name });
  const [description, setDescription] = useState<Localized>({ fr: "", ar: "", en: "", ...product?.description });
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [prepMinutes, setPrepMinutes] = useState(String(product?.prepMinutes ?? 5));
  const [station, setStation] = useState<"kitchen" | "bar">(product?.station ?? "kitchen");
  const [badges, setBadges] = useState<Badge[]>(product?.badges ?? []);
  const [groups, setGroups] = useState<OptionGroup[]>(product?.optionGroups ?? []);
  const [showTranslations, setShowTranslations] = useState(Boolean(product?.name.ar || product?.name.en));

  const updateGroup = (g: number, patch: Partial<OptionGroup>) =>
    setGroups((list) => list.map((group, i) => (i === g ? { ...group, ...patch } : group)));
  const updateOption = (g: number, o: number, patch: Partial<OptionItem>) =>
    setGroups((list) =>
      list.map((group, i) =>
        i === g ? { ...group, options: group.options.map((opt, j) => (j === o ? { ...opt, ...patch } : opt)) } : group,
      ),
    );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onSave(
      {
        categoryId,
        name,
        description,
        price: Number(price.replace(",", ".")),
        prepMinutes: Number(prepMinutes),
        station,
        badges,
      },
      groups.map((g) => ({
        ...g,
        maxSelect: Math.max(1, Math.min(g.maxSelect, g.options.length)),
        minSelect: Math.min(g.minSelect, g.options.length),
        options: g.options.map((o) => ({ ...o, priceDelta: Number(String(o.priceDelta).replace(",", ".")) || 0 })),
      })),
      photo,
    );
  };

  const field = (id: string, label: string, value: string, onChange: (v: string) => void, opts: { dir?: "rtl" | "ltr"; required?: boolean; max?: number; multiline?: boolean } = {}) => (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {opts.multiline ? (
        <textarea
          id={id}
          dir={opts.dir}
          maxLength={opts.max ?? 300}
          rows={2}
          className="field py-2"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          dir={opts.dir}
          required={opts.required}
          maxLength={opts.max ?? 80}
          className="field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40 sm:items-center" role="presentation">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        className="card-3d flex max-h-[92vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-b-none p-5 sm:rounded-b-[20px]"
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
      >
        <h2 id="product-form-title" className="text-xl font-bold">
          {product ? t("editProduct") : t("newProduct")}
        </h2>

        {field("p-name-fr", tEditor("name"), name.fr, (v) => setName({ ...name, fr: v }), { required: true })}

        <div className="flex items-center gap-4">
          {shownPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shownPhoto} alt={t("photo")} className="size-24 shrink-0 rounded-2xl object-cover" />
          ) : (
            <span className="grid size-24 shrink-0 place-items-center rounded-2xl bg-stone-100 text-center text-xs text-stone-500">
              {t("noPhoto")}
            </span>
          )}
          <div className="flex min-w-0 flex-col items-start gap-2">
            <label className="btn-ghost cursor-pointer">
              {shownPhoto ? t("changePhoto") : t("choosePhoto")}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy || photoState.working}
                onChange={(e) => {
                  void choosePhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {shownPhoto && (
              <button
                type="button"
                className="text-sm font-medium text-red-700"
                disabled={busy || photoState.working}
                onClick={() => {
                  setPreview(null);
                  setPhoto(product?.photoUrl ? { kind: "remove" } : null);
                  setPhotoState({ working: false, error: null, size: null });
                }}
              >
                {t("removePhoto")}
              </button>
            )}
            <p className="text-sm text-stone-500" aria-live="polite">
              {photoState.working
                ? t("photoWorking")
                : photoState.size !== null
                  ? t("photoReady", { kb: Math.max(1, Math.round(photoState.size / 1024)) })
                  : t("photoHelp")}
            </p>
            {photoState.error && (
              <p className="alert-error text-sm" role="alert">
                {photoState.error}
              </p>
            )}
          </div>
        </div>
        {field("p-desc-fr", tEditor("description"), description.fr, (v) => setDescription({ ...description, fr: v }), {
          multiline: true,
        })}

        <button
          type="button"
          className="self-start text-sm font-medium text-accent"
          aria-expanded={showTranslations}
          onClick={() => setShowTranslations((s) => !s)}
        >
          {showTranslations ? "−" : "+"} {t("translations")}
        </button>
        {showTranslations && (
          <div className="flex flex-col gap-3 rounded-xl bg-stone-50 p-3">
            <p className="text-sm text-stone-500">{t("translationsHelp")}</p>
            {field("p-name-ar", `${tEditor("name")} · ${t("arLabel")}`, name.ar ?? "", (v) => setName({ ...name, ar: v }), { dir: "rtl" })}
            {field("p-desc-ar", `${tEditor("description")} · ${t("arLabel")}`, description.ar ?? "", (v) => setDescription({ ...description, ar: v }), {
              dir: "rtl",
              multiline: true,
            })}
            {field("p-name-en", `${tEditor("name")} · ${t("enLabel")}`, name.en ?? "", (v) => setName({ ...name, en: v }), { dir: "ltr" })}
            {field("p-desc-en", `${tEditor("description")} · ${t("enLabel")}`, description.en ?? "", (v) => setDescription({ ...description, en: v }), {
              dir: "ltr",
              multiline: true,
            })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="p-price" className="label">
              {t("priceDt")}
            </label>
            <input
              id="p-price"
              dir="ltr"
              inputMode="decimal"
              required
              pattern="[0-9]+([.,][0-9]{1,3})?"
              className="field"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="p-prep" className="label">
              {t("prepMinutes")}
            </label>
            <input
              id="p-prep"
              dir="ltr"
              type="number"
              min={0}
              max={240}
              className="field"
              value={prepMinutes}
              onChange={(e) => setPrepMinutes(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="p-station" className="label">
              {tEditor("station")}
            </label>
            <select id="p-station" className="field" value={station} onChange={(e) => setStation(e.target.value as "kitchen" | "bar")}>
              <option value="kitchen">{t("stations.kitchen")}</option>
              <option value="bar">{t("stations.bar")}</option>
            </select>
          </div>
          <div>
            <label htmlFor="p-category" className="label">
              {tEditor("addCategory")}
            </label>
            <select id="p-category" className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {pick(c.name, locale)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset>
          <legend className="label">{tEditor("badges")}</legend>
          <div className="flex flex-wrap gap-2">
            {BADGES.map((b) => (
              <label key={b} className="flex min-h-11 items-center gap-2 rounded-xl bg-stone-50 px-3">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--accent)]"
                  checked={badges.includes(b)}
                  onChange={(e) => setBadges(e.target.checked ? [...badges, b] : badges.filter((x) => x !== b))}
                />
                {tBadges(b)}
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-stone-500">{tEditor("badgesHelp")}</p>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="label">{t("options")}</legend>
          <p className="text-sm text-stone-500">{t("optionsHelp")}</p>
          {groups.map((group, g) => (
            <div key={g} className="flex flex-col gap-2 rounded-xl bg-stone-50 p-3">
              <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
                {field(`g-${g}`, t("groupName"), group.name.fr, (v) => updateGroup(g, { name: { ...group.name, fr: v } }), {
                  required: true,
                  max: 40,
                })}
                <div>
                  <label htmlFor={`g-${g}-min`} className="label">
                    {t("minSelect")}
                  </label>
                  <input
                    id={`g-${g}-min`}
                    type="number"
                    min={0}
                    max={20}
                    className="field w-20"
                    value={group.minSelect}
                    onChange={(e) => updateGroup(g, { minSelect: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label htmlFor={`g-${g}-max`} className="label">
                    {t("maxSelect")}
                  </label>
                  <input
                    id={`g-${g}-max`}
                    type="number"
                    min={1}
                    max={20}
                    className="field w-20"
                    value={group.maxSelect}
                    onChange={(e) => updateGroup(g, { maxSelect: Number(e.target.value) })}
                  />
                </div>
              </div>
              {group.options.map((option, o) => (
                <div key={o} className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
                  {field(`g-${g}-o-${o}`, t("optionName"), option.name.fr, (v) => updateOption(g, o, { name: { ...option.name, fr: v } }), {
                    required: true,
                    max: 40,
                  })}
                  <div>
                    <label htmlFor={`g-${g}-o-${o}-p`} className="label">
                      {t("priceDelta")}
                    </label>
                    <input
                      id={`g-${g}-o-${o}-p`}
                      dir="ltr"
                      inputMode="decimal"
                      className="field"
                      value={String(option.priceDelta)}
                      onChange={(e) => updateOption(g, o, { priceDelta: e.target.value as unknown as number })}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-ghost btn-danger"
                    aria-label={t("removeOption")}
                    onClick={() => updateGroup(g, { options: group.options.filter((_, j) => j !== o) })}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => updateGroup(g, { options: [...group.options, { name: { fr: "" }, priceDelta: 0 }] })}
                >
                  + {t("addOption")}
                </button>
                <button type="button" className="btn-ghost btn-danger" onClick={() => setGroups(groups.filter((_, i) => i !== g))}>
                  {t("removeGroup")}
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn-ghost self-start"
            onClick={() =>
              setGroups([...groups, { name: { fr: "" }, minSelect: 0, maxSelect: 1, options: [{ name: { fr: "" }, priceDelta: 0 }] }])
            }
          >
            + {t("addGroup")}
          </button>
        </fieldset>

        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap gap-2 bg-white/95 p-5 pt-3">
          <button type="submit" className="btn-primary" disabled={busy || photoState.working}>
            {tCommon("save")}
          </button>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            {tCommon("cancel")}
          </button>
          {onDelete && (
            <button type="button" className="btn-ghost btn-danger ms-auto" disabled={busy} onClick={onDelete}>
              {tCommon("delete")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
