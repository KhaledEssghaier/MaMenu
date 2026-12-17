"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { session } from "@/lib/session";
import { ProHeader } from "./pro-header";
import { useApiErrorMessage } from "./use-api-error";
import { useOwner } from "./use-owner";

interface Cafe {
  id: string;
  name: string;
  slug: string;
  city: string | null;
}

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

export function ProHome() {
  const t = useTranslations("proHome");
  const tMenu = useTranslations("menuPage");
  const tTables = useTranslations("tablesPage");
  const { ready, email, call, logout } = useOwner();
  const message = useApiErrorMessage();
  const [cafes, setCafes] = useState<Cafe[] | null>(null);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    call<{ establishments: Cafe[] }>("/establishments/mine")
      .then((res) => setCafes(res.establishments))
      .catch((err) => setError(message(err)))
      .finally(() => {
        clearTimeout(timer);
        setSlow(false);
      });
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cafe = await call<Cafe>("/establishments/", {
        method: "POST",
        body: { name, city: city || undefined, slug: slug || undefined },
      });
      setCafes((list) => [...(list ?? []), cafe]);
      session.setCafe(cafe.id);
      setNotice(t("created"));
      setShowForm(false);
      setName("");
      setCity("");
      setSlug("");
      setSlugEdited(false);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const formVisible = showForm || (cafes !== null && cafes.length === 0);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <ProHeader email={email} onLogout={logout} />
      <h1 className="text-3xl font-bold">{t("title")}</h1>

      {cafes === null && !error && (
        <p className="text-stone-600" aria-live="polite">
          {slow ? t("wakeUp") : t("loading")}
        </p>
      )}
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

      {cafes && cafes.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {cafes.map((cafe) => (
            <li key={cafe.id} className="card-3d flex flex-col gap-3 p-5">
              <div>
                <p className="text-lg font-semibold">{cafe.name}</p>
                <p className="text-sm text-stone-500" dir="ltr">
                  mamenu.tn/m/{cafe.slug}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/pro/menu" onClick={() => session.setCafe(cafe.id)} className="btn-primary">
                  {tMenu("nav")}
                </Link>
                <Link href="/pro/tables" onClick={() => session.setCafe(cafe.id)} className="btn-ghost">
                  {tTables("nav")}
                </Link>
                <Link href="/pro/equipe" onClick={() => session.setCafe(cafe.id)} className="btn-ghost">
                  {t("manageTeam")}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      {cafes && cafes.length > 0 && !showForm && (
        <button type="button" className="btn-ghost self-start" onClick={() => setShowForm(true)}>
          + {t("addAnother")}
        </button>
      )}

      {cafes !== null && formVisible && (
        <form onSubmit={create} className="card-3d flex flex-col gap-4 p-5">
          <h2 className="text-xl font-bold">{t("createTitle")}</h2>
          {cafes.length === 0 && <p className="text-stone-600">{t("empty")}</p>}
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
            <p id="slug-help" className="mt-1 text-sm text-stone-500">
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
      )}
    </main>
  );
}
