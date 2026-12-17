"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { refreshPublicMenu } from "@/app/actions/public-menu";
import { compressPhoto, PhotoError } from "@/lib/photo";
import { usePro, useAction } from "./pro/shell";
import { IconButton, NoCafe } from "./tables-manager";
import { useConfirm } from "./ui/confirm";
import { PageHeader, Section, SkeletonRows } from "./ui/page-header";
import { Sheet } from "./ui/sheet";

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

const move = (ids: string[], index: number, delta: number) => {
  const next = [...ids];
  const [item] = next.splice(index, 1);
  next.splice(index + delta, 0, item);
  return next;
};

export function MenuEditor() {
  const t = useTranslations("menuPage");
  const tEditor = useTranslations("pro.menuEditor");
  const tCommon = useTranslations("common");
  const tBadges = useTranslations("badges");
  const locale = useLocale();
  const { cafe, cafes, call, token } = usePro();
  const { busy, run } = useAction();
  const confirm = useConfirm();

  const [menu, setMenu] = useState<Category[] | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [renaming, setRenaming] = useState<Category | null>(null);
  /** Produit en cours d'édition : existant, ou nouveau dans une catégorie */
  const [editing, setEditing] = useState<{ product: Product | null; categoryId: string } | null>(null);

  /** Relit le menu ; après une modification, prépare aussi le menu public pour les clients. */
  const reload = useCallback(
    async (id: string, publish = true) => {
      const res = await call<{ categories: Category[] }>(`/menu/pro?establishmentId=${id}`);
      setMenu(res.categories);
      if (publish && cafe && token) void refreshPublicMenu(cafe.slug, token).catch(() => undefined);
    },
    [call, cafe, token],
  );

  useEffect(() => {
    if (!cafe) return;
    void run(() => reload(cafe.id, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cafe?.id]);

  if (cafes !== null && !cafe) return <NoCafe />;
  const cafeId = cafe?.id;
  const productCount = menu?.reduce((n, c) => n + c.products.length, 0) ?? 0;

  const addCategory = (e: FormEvent) => {
    e.preventDefault();
    if (!cafeId) return;
    void run(
      async () => {
        await call("/menu/categories", {
          method: "POST",
          body: { establishmentId: cafeId, name: { fr: newCategory } },
        });
        setNewCategory("");
        await reload(cafeId);
      },
      t("categoryAdded", { name: newCategory }),
    );
  };

  const reorder = (index: number, delta: number) =>
    cafeId &&
    menu &&
    void run(async () => {
      await call("/menu/categories/order", {
        method: "PUT",
        body: {
          establishmentId: cafeId,
          ids: move(
            menu.map((c) => c.id),
            index,
            delta,
          ),
        },
      });
      await reload(cafeId);
    });

  const removeCategory = async (category: Category) => {
    const ok = await confirm({
      title: t("deleteCategoryTitle", { name: pick(category.name, locale) }),
      body: t("deleteCategoryConfirm", { count: category.products.length }),
      confirmLabel: tCommon("delete"),
      danger: true,
    });
    if (ok && cafeId) {
      void run(
        async () => {
          await call(`/menu/categories/${category.id}`, { method: "DELETE" });
          await reload(cafeId);
        },
        t("deleted", { name: pick(category.name, locale) }),
      );
    }
  };

  const setAvailable = (product: Product, available: boolean) => {
    // Affichage immédiat, puis enregistrement (retour en arrière en cas d'erreur)
    setMenu(
      (list) =>
        list?.map((c) => ({
          ...c,
          products: c.products.map((p) => (p.id === product.id ? { ...p, available } : p)),
        })) ?? null,
    );
    void run(
      async () => {
        try {
          await call(`/menu/products/${product.id}/availability`, { method: "PATCH", body: { available } });
          if (cafe && token) void refreshPublicMenu(cafe.slug, token).catch(() => undefined);
        } catch (err) {
          if (cafeId) await reload(cafeId, false);
          throw err;
        }
      },
      available
        ? t("backInStock", { name: pick(product.name, locale) })
        : t("markedSoldOut", { name: pick(product.name, locale) }),
    );
  };

  return (
    <>
      <PageHeader
        title={tEditor("title")}
        description={
          menu && productCount > 0
            ? t("summary", { categories: menu.length, products: productCount })
            : tEditor("subtitle")
        }
        actions={
          menu &&
          menu.length > 0 && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setEditing({ product: null, categoryId: menu[0].id })}
            >
              <Plus aria-hidden className="size-4" />
              {tEditor("addProduct")}
            </button>
          )
        }
      />

      {menu === null || !cafeId ? (
        <SkeletonRows rows={5} />
      ) : (
        <>
          {menu.length === 0 && (
            <Section title={t("empty")} description={t("demoHelp")} id="empty-title">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => {
                    let done = "";
                    void run(
                      async () => {
                        const res = await call<{ categories: number; products: number }>("/menu/demo", {
                          method: "POST",
                          body: { establishmentId: cafeId },
                        });
                        await reload(cafeId);
                        done = t("demoDone", res);
                      },
                      () => done,
                    );
                  }}
                >
                  {t("useDemo")}
                </button>
                <a href="#new-category" className="btn-secondary">
                  {t("startEmpty")}
                </a>
              </div>
            </Section>
          )}

          {menu.map((category, index) => (
            <Section
              key={category.id}
              id={`cat-${category.id}`}
              title={pick(category.name, locale)}
              description={
                category.active
                  ? t("productCount", { count: category.products.length })
                  : `${t("productCount", { count: category.products.length })} · ${t("hiddenHelp")}`
              }
              actions={
                <div className="flex flex-wrap items-center gap-0.5">
                  {!category.active && <span className="badge me-1">{t("hidden")}</span>}
                  <IconButton
                    label={`${t("moveUp")} : ${pick(category.name, locale)}`}
                    onClick={() => reorder(index, -1)}
                    disabled={busy || index === 0}
                  >
                    <ArrowUp className="size-[18px]" />
                  </IconButton>
                  <IconButton
                    label={`${t("moveDown")} : ${pick(category.name, locale)}`}
                    onClick={() => reorder(index, 1)}
                    disabled={busy || index === menu.length - 1}
                  >
                    <ArrowDown className="size-[18px]" />
                  </IconButton>
                  <IconButton label={t("rename")} onClick={() => setRenaming(category)}>
                    <Pencil className="size-[18px]" />
                  </IconButton>
                  <IconButton
                    label={category.active ? t("hide") : t("show")}
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () => {
                          await call(`/menu/categories/${category.id}`, {
                            method: "PATCH",
                            body: { active: !category.active },
                          });
                          await reload(cafeId);
                        },
                        category.active
                          ? t("hiddenDone", { name: pick(category.name, locale) })
                          : t("shownDone", { name: pick(category.name, locale) }),
                      )
                    }
                  >
                    {category.active ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                  </IconButton>
                  <IconButton
                    label={tCommon("delete")}
                    disabled={busy}
                    danger
                    onClick={() => void removeCategory(category)}
                  >
                    <Trash2 className="size-[18px]" />
                  </IconButton>
                </div>
              }
            >
              {category.products.length === 0 ? (
                <p className="text-muted">{t("noProducts")}</p>
              ) : (
                <ul className="flex flex-col">
                  {category.products.map((product, pIndex) => (
                    <li
                      key={product.id}
                      className="flex items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0 sm:gap-4"
                    >
                      <ProductThumb url={product.photoUrl} available={product.available} />
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-start"
                        onClick={() => setEditing({ product, categoryId: category.id })}
                        aria-label={`${tCommon("edit")} : ${pick(product.name, locale)}`}
                      >
                        <span
                          className={`block truncate font-medium ${product.available ? "" : "text-faint line-through"}`}
                        >
                          {pick(product.name, locale)}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                          <span dir="ltr" className="num whitespace-nowrap font-medium text-fg">
                            {formatPrice(product.price, locale)} DT
                          </span>
                          <span className="text-faint">{tCommon("minutes", { count: product.prepMinutes })}</span>
                          {product.badges.map((b) => (
                            <span key={b} className="badge badge-crema">
                              {tBadges(b)}
                            </span>
                          ))}
                          {product.optionGroups.length > 0 && (
                            <span className="badge">
                              {t("options")} · {product.optionGroups.length}
                            </span>
                          )}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <label className="flex items-center gap-2 text-sm text-muted">
                          <span className="hidden sm:inline">
                            {product.available ? tEditor("available") : t("soldOut")}
                          </span>
                          <input
                            type="checkbox"
                            role="switch"
                            className="switch"
                            checked={product.available}
                            disabled={busy}
                            aria-label={t("availableLabel", { name: pick(product.name, locale) })}
                            onChange={(e) => setAvailable(product, e.target.checked)}
                          />
                        </label>
                        <span className="hidden sm:flex">
                          <IconButton
                            label={`${t("moveUp")} : ${pick(product.name, locale)}`}
                            disabled={busy || pIndex === 0}
                            onClick={() =>
                              void run(async () => {
                                await call("/menu/products/order", {
                                  method: "PUT",
                                  body: {
                                    categoryId: category.id,
                                    ids: move(
                                      category.products.map((p) => p.id),
                                      pIndex,
                                      -1,
                                    ),
                                  },
                                });
                                await reload(cafeId);
                              })
                            }
                          >
                            <ArrowUp className="size-[18px]" />
                          </IconButton>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="btn-quiet self-start text-crema hover:!text-crema-strong"
                onClick={() => setEditing({ product: null, categoryId: category.id })}
              >
                <Plus aria-hidden className="size-4" />
                {tEditor("addProduct")}
              </button>
            </Section>
          ))}

          <form className="card flex flex-wrap items-end gap-3 p-5 sm:p-6" onSubmit={addCategory}>
            <div className="min-w-48 flex-1">
              <label htmlFor="new-category" className="label">
                {t("newCategory")}
              </label>
              <input
                id="new-category"
                className="field"
                required
                maxLength={60}
                placeholder={t("newCategoryPlaceholder")}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-secondary" disabled={busy || !newCategory.trim()}>
              <Plus aria-hidden className="size-4" />
              {tCommon("add")}
            </button>
          </form>
        </>
      )}

      {renaming && cafeId && (
        <RenameCategorySheet
          category={renaming}
          onClose={() => setRenaming(null)}
          onSave={(name) =>
            run(async () => {
              await call(`/menu/categories/${renaming.id}`, { method: "PATCH", body: { name } });
              setRenaming(null);
              await reload(cafeId);
            }, t("saved"))
          }
          busy={busy}
        />
      )}

      {editing && cafeId && menu && (
        <ProductForm
          key={editing.product?.id ?? `new-${editing.categoryId}`}
          categories={menu}
          categoryId={editing.categoryId}
          product={editing.product}
          busy={busy}
          onCancel={() => setEditing(null)}
          onDelete={
            editing.product
              ? async () => {
                  const p = editing.product!;
                  const ok = await confirm({
                    title: t("deleteProductTitle", { name: pick(p.name, locale) }),
                    body: t("deleteProductConfirm"),
                    confirmLabel: tCommon("delete"),
                    danger: true,
                  });
                  if (!ok) return;
                  void run(
                    async () => {
                      await call(`/menu/products/${p.id}`, { method: "DELETE" });
                      setEditing(null);
                      await reload(cafeId);
                    },
                    t("deleted", { name: pick(p.name, locale) }),
                  );
                }
              : undefined
          }
          onSave={(payload, groups, photo) => {
            let photoFailed: unknown = null;
            return run(async () => {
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
              // Le produit est enregistré : on ferme le panneau même si la photo échoue (pas de doublon au 2e essai)
              setEditing(null);
              try {
                if (photo?.kind === "set") {
                  await call(`/menu/products/${id}/photo`, { method: "PUT", body: photo.blob });
                } else if (photo?.kind === "remove") {
                  await call(`/menu/products/${id}/photo`, { method: "DELETE" });
                }
              } catch (err) {
                photoFailed = err;
              }
              await reload(cafeId);
              if (photoFailed) throw photoFailed;
            }, t("savedProduct", { name: payload.name.fr }));
          }}
        />
      )}
    </>
  );
}

/** Renommer une catégorie, avec ses traductions. */
function RenameCategorySheet(props: {
  category: Category;
  busy: boolean;
  onClose: () => void;
  onSave: (name: Localized) => Promise<boolean>;
}) {
  const t = useTranslations("menuPage");
  const tCommon = useTranslations("common");
  const [name, setName] = useState<Localized>({ ar: "", en: "", ...props.category.name });
  return (
    <Sheet
      title={t("rename")}
      onClose={props.onClose}
      onSubmit={(e) => {
        e.preventDefault();
        void props.onSave(name);
      }}
      footer={
        <>
          <button type="submit" className="btn-primary" disabled={props.busy || !name.fr.trim()}>
            {tCommon("save")}
          </button>
          <button type="button" className="btn-secondary" onClick={props.onClose}>
            {tCommon("cancel")}
          </button>
        </>
      }
    >
      <div>
        <label htmlFor="rename-fr" className="label">
          {t("categoryName")}
        </label>
        <input
          id="rename-fr"
          className="field"
          required
          maxLength={60}
          value={name.fr}
          onChange={(e) => setName({ ...name, fr: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="rename-ar" className="label">
          {t("categoryName")} · {t("arLabel")}
        </label>
        <input
          id="rename-ar"
          dir="rtl"
          className="field"
          maxLength={60}
          value={name.ar ?? ""}
          onChange={(e) => setName({ ...name, ar: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="rename-en" className="label">
          {t("categoryName")} · {t("enLabel")}
        </label>
        <input
          id="rename-en"
          dir="ltr"
          className="field"
          maxLength={60}
          value={name.en ?? ""}
          onChange={(e) => setName({ ...name, en: e.target.value })}
        />
        <p className="help">{t("translationsHelp")}</p>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Formulaire d'un produit (ajout ou modification), en panneau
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
    <span
      aria-hidden
      className="grid size-14 shrink-0 place-items-center rounded-xl border border-dashed border-line text-faint"
    >
      <ImagePlus className="size-5" />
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
  categories: Category[];
  categoryId: string;
  product: Product | null;
  busy: boolean;
  onCancel: () => void;
  onDelete?: () => void;
  onSave: (payload: ProductPayload, groups: OptionGroup[], photo: PhotoChange) => Promise<boolean>;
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
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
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

  const field = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    opts: { dir?: "rtl" | "ltr"; required?: boolean; max?: number; multiline?: boolean; placeholder?: string } = {},
  ) => (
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
          placeholder={opts.placeholder}
          className="field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          dir={opts.dir}
          required={opts.required}
          maxLength={opts.max ?? 80}
          placeholder={opts.placeholder}
          className="field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );

  return (
    <Sheet
      title={product ? t("editProduct") : t("newProduct")}
      onClose={onCancel}
      onSubmit={submit}
      footer={
        <>
          <button type="submit" className="btn-primary" disabled={busy || photoState.working}>
            {tCommon("save")}
          </button>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            {tCommon("cancel")}
          </button>
          {onDelete && (
            <button type="button" className="btn-danger ms-auto" disabled={busy} onClick={onDelete}>
              <Trash2 aria-hidden className="size-4" />
              {tCommon("delete")}
            </button>
          )}
        </>
      }
    >
      {/* Photo */}
      <div className="flex items-center gap-4">
        {shownPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shownPhoto} alt={t("photo")} className="size-24 shrink-0 rounded-2xl object-cover" />
        ) : (
          <span className="grid size-24 shrink-0 place-items-center rounded-2xl border border-dashed border-line-strong text-center text-xs text-faint">
            <span className="flex flex-col items-center gap-1">
              <ImagePlus aria-hidden className="size-6" />
              {t("noPhoto")}
            </span>
          </span>
        )}
        <div className="flex min-w-0 flex-col items-start gap-2">
          <div className="flex flex-wrap gap-2">
            <label className="btn-secondary btn-sm cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-crema">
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
                className="btn-quiet btn-sm"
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
          </div>
          <p className="text-sm text-faint" aria-live="polite">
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

      {field("p-name-fr", tEditor("name"), name.fr, (v) => setName({ ...name, fr: v }), {
        required: true,
        placeholder: t("namePlaceholder"),
      })}
      {field("p-desc-fr", tEditor("description"), description.fr, (v) => setDescription({ ...description, fr: v }), {
        multiline: true,
        placeholder: t("descriptionPlaceholder"),
      })}

      <div className="flex flex-col gap-3">
        <button
          type="button"
          className="btn-quiet -ms-2.5 self-start text-crema hover:!text-crema-strong"
          aria-expanded={showTranslations}
          onClick={() => setShowTranslations((s) => !s)}
        >
          {showTranslations ? "−" : "+"} {t("translations")}
        </button>
        {showTranslations && (
          <div className="flex flex-col gap-4 rounded-xl border border-line p-4">
            <p className="text-sm text-faint">{t("translationsHelp")}</p>
            {field(
              "p-name-ar",
              `${tEditor("name")} · ${t("arLabel")}`,
              name.ar ?? "",
              (v) => setName({ ...name, ar: v }),
              {
                dir: "rtl",
              },
            )}
            {field(
              "p-desc-ar",
              `${tEditor("description")} · ${t("arLabel")}`,
              description.ar ?? "",
              (v) => setDescription({ ...description, ar: v }),
              { dir: "rtl", multiline: true },
            )}
            {field(
              "p-name-en",
              `${tEditor("name")} · ${t("enLabel")}`,
              name.en ?? "",
              (v) => setName({ ...name, en: v }),
              {
                dir: "ltr",
              },
            )}
            {field(
              "p-desc-en",
              `${tEditor("description")} · ${t("enLabel")}`,
              description.en ?? "",
              (v) => setDescription({ ...description, en: v }),
              { dir: "ltr", multiline: true },
            )}
          </div>
        )}
      </div>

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
            placeholder="2,500"
            className="field num"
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
            className="field num"
            value={prepMinutes}
            onChange={(e) => setPrepMinutes(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="p-station" className="label">
            {tEditor("station")}
          </label>
          <select
            id="p-station"
            className="field"
            value={station}
            onChange={(e) => setStation(e.target.value as "kitchen" | "bar")}
          >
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
            <label
              key={b}
              className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-[15px] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-crema ${
                badges.includes(b)
                  ? "border-crema bg-crema-soft text-crema"
                  : "border-line text-muted hover:border-line-strong"
              }`}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={badges.includes(b)}
                onChange={(e) => setBadges(e.target.checked ? [...badges, b] : badges.filter((x) => x !== b))}
              />
              {tBadges(b)}
            </label>
          ))}
        </div>
        <p className="help">{tEditor("badgesHelp")}</p>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="label">{t("options")}</legend>
        <p className="-mt-1 text-sm text-faint">{t("optionsHelp")}</p>
        {groups.map((group, g) => (
          <div key={g} className="flex flex-col gap-3 rounded-xl border border-line p-4">
            <div className="grid grid-cols-[1fr_4.5rem_4.5rem] items-end gap-2">
              {field(
                `g-${g}`,
                t("groupName"),
                group.name.fr,
                (v) => updateGroup(g, { name: { ...group.name, fr: v } }),
                {
                  required: true,
                  max: 40,
                },
              )}
              <div>
                <label htmlFor={`g-${g}-min`} className="label">
                  {t("minSelect")}
                </label>
                <input
                  id={`g-${g}-min`}
                  type="number"
                  min={0}
                  max={20}
                  className="field num"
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
                  className="field num"
                  value={group.maxSelect}
                  onChange={(e) => updateGroup(g, { maxSelect: Number(e.target.value) })}
                />
              </div>
            </div>
            {group.options.map((option, o) => (
              <div key={o} className="grid grid-cols-[1fr_6.5rem_auto] items-end gap-2">
                {field(
                  `g-${g}-o-${o}`,
                  t("optionName"),
                  option.name.fr,
                  (v) => updateOption(g, o, { name: { ...option.name, fr: v } }),
                  {
                    required: true,
                    max: 40,
                  },
                )}
                <div>
                  <label htmlFor={`g-${g}-o-${o}-p`} className="label">
                    {t("priceDelta")}
                  </label>
                  <input
                    id={`g-${g}-o-${o}-p`}
                    dir="ltr"
                    inputMode="decimal"
                    className="field num"
                    value={String(option.priceDelta)}
                    onChange={(e) => updateOption(g, o, { priceDelta: e.target.value as unknown as number })}
                  />
                </div>
                <button
                  type="button"
                  className="btn-quiet btn-icon mb-0.5"
                  title={t("removeOption")}
                  onClick={() => updateGroup(g, { options: group.options.filter((_, j) => j !== o) })}
                >
                  <X aria-hidden className="size-4" />
                  <span className="sr-only">{t("removeOption")}</span>
                </button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => updateGroup(g, { options: [...group.options, { name: { fr: "" }, priceDelta: 0 }] })}
              >
                + {t("addOption")}
              </button>
              <button
                type="button"
                className="btn-quiet btn-sm"
                onClick={() => setGroups(groups.filter((_, i) => i !== g))}
              >
                {t("removeGroup")}
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn-secondary self-start"
          onClick={() =>
            setGroups([
              ...groups,
              { name: { fr: "" }, minSelect: 0, maxSelect: 1, options: [{ name: { fr: "" }, priceDelta: 0 }] },
            ])
          }
        >
          + {t("addGroup")}
        </button>
      </fieldset>
    </Sheet>
  );
}
