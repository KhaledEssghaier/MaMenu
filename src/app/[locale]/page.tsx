import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

// Page d'accueil provisoire : vérifie les 3 langues et le sens d'écriture.
export default async function Home() {
  const t = await getTranslations("site");
  const tLang = await getTranslations("languages");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-16">
      <span className="self-start rounded-full bg-orange-50 px-3 py-1 text-sm font-semibold text-orange-800">
        {t("heroBadge")}
      </span>
      <h1 className="text-4xl font-bold leading-tight">{t("heroTitle")}</h1>
      <p className="text-lg text-stone-600">{t("heroText")}</p>
      <nav aria-label="Langue" className="flex gap-3">
        {routing.locales.map((locale) => (
          <Link key={locale} href="/" locale={locale} className="rounded-lg border px-3 py-2 text-sm">
            {tLang(locale)}
          </Link>
        ))}
      </nav>
    </main>
  );
}
