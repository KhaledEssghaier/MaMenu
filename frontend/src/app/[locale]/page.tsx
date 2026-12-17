import { ChefHat, Languages, MonitorSmartphone, QrCode, Smartphone, Store } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OrderTicket } from "@/components/order-ticket";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/** Page de présentation de MaMenu. */
export default async function Home() {
  const t = await getTranslations("site");
  const tL = await getTranslations("landing");
  const tLang = await getTranslations("languages");

  const audiences = [
    { icon: Smartphone, title: t("forCustomers"), text: t("featureMenu") },
    { icon: ChefHat, title: t("forTeam"), text: t("featureCounter") },
    { icon: Store, title: t("forYou"), text: t("featurePro") },
  ];
  const steps = [
    { title: t("step1Title"), text: t("step1") },
    { title: t("step2Title"), text: t("step2") },
    { title: t("step3Title"), text: t("step3") },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-4 px-5 py-5 sm:px-8">
        <Link href="/" className="text-xl font-semibold tracking-tight">
          Ma<span className="text-crema">Menu</span>
        </Link>
        <nav aria-label={tLang("fr")} className="ms-auto hidden items-center gap-1 sm:flex">
          {routing.locales.map((l) => (
            <Link key={l} href="/" locale={l} lang={l} className="btn-quiet btn-sm">
              {tLang(l)}
            </Link>
          ))}
        </nav>
        <Link href="/connexion" className="btn-secondary btn-sm ms-auto sm:ms-2">
          {t("nav.login")}
        </Link>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Accueil : la promesse, et le ticket qui arrive au comptoir */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-14 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:pt-16">
          <div className="flex flex-col items-start gap-7">
            <p className="badge badge-crema">{t("heroBadge")}</p>
            <h1 className="max-w-[16ch] text-[40px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[56px] rtl:tracking-normal">
              {t("heroTitle")}
            </h1>
            <p className="max-w-[56ch] text-lg text-muted">{t("heroText")}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/inscription" className="btn-primary min-h-12 px-6 text-base">
                {tL("createCafe")}
              </Link>
              <Link href="/connexion" className="btn-secondary min-h-12 px-6 text-base">
                {t("nav.login")}
              </Link>
            </div>
            <p className="text-sm text-faint">{t("freeTrial")}</p>
          </div>

          <div className="flex items-end justify-center py-6 max-sm:[zoom:0.72]" aria-hidden>
            <PhoneMenu />
            <OrderTicket className="relative z-10 -mb-8 -ms-28 shrink-0 rotate-3" />
          </div>
        </section>

        {/* Trois écrans */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
            <h2 className="max-w-[24ch] text-[30px] font-semibold sm:text-[36px]">{t("featuresTitle")}</h2>
            <div className="mt-12 grid gap-10 md:grid-cols-3">
              {audiences.map(({ icon: Icon, title, text }) => (
                <div key={title} className="flex flex-col gap-3">
                  <Icon aria-hidden className="size-7 text-crema" strokeWidth={1.6} />
                  <h3 className="text-xl font-semibold">{title}</h3>
                  <p className="text-muted">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Mise en place : une vraie suite d'étapes */}
        <section className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
          <h2 className="text-[30px] font-semibold sm:text-[36px]">{t("stepsTitle")}</h2>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.title} className="flex flex-col gap-3 bg-ink p-7">
                <span className="num text-[44px] font-light leading-none text-crema">{i + 1}</span>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Langues et QR */}
        <section className="mx-auto grid w-full max-w-6xl gap-6 px-5 pb-20 sm:px-8 md:grid-cols-2">
          <div className="card flex flex-col gap-3 p-7">
            <Languages aria-hidden className="size-6 text-crema" strokeWidth={1.6} />
            <h3 className="text-xl font-semibold">{tL("languagesTitle")}</h3>
            <p className="text-muted">{tL("languagesText")}</p>
            <p className="mt-2 flex flex-wrap gap-2" aria-hidden>
              <span className="badge" lang="fr">
                Café crème
              </span>
              <span className="badge" lang="ar" dir="rtl">
                قهوة بالحليب
              </span>
              <span className="badge" lang="en">
                Café au lait
              </span>
            </p>
          </div>
          <div className="card flex flex-col gap-3 p-7">
            <QrCode aria-hidden className="size-6 text-crema" strokeWidth={1.6} />
            <h3 className="text-xl font-semibold">{tL("qrTitle")}</h3>
            <p className="text-muted">{tL("qrText")}</p>
          </div>
        </section>

        {/* Dernier appel */}
        <section className="mx-auto w-full max-w-6xl px-5 pb-24 sm:px-8">
          <div className="flex flex-col items-start gap-6 rounded-3xl bg-crema px-8 py-12 text-crema-ink sm:px-12 md:flex-row md:items-center">
            <div className="me-auto">
              <h2 className="text-[28px] font-semibold sm:text-[34px]">{tL("ctaTitle")}</h2>
              <p className="mt-2 text-[17px] opacity-80">{tL("ctaText")}</p>
            </div>
            <Link
              href="/inscription"
              className="inline-flex min-h-12 items-center rounded-xl bg-crema-ink px-6 font-semibold text-[#F3EEE6] hover:bg-black"
            >
              {tL("createCafe")}
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-8 text-sm text-faint sm:px-8">
          <p>
            Ma<span className="text-crema">Menu</span> · {tL("madeIn")}
          </p>
          <nav aria-label={tL("footerNav")} className="flex flex-wrap gap-x-5 gap-y-2 sm:ms-auto">
            <Link href="/connexion" className="hover:text-fg">
              {t("nav.login")}
            </Link>
            <Link href="/comptoir" className="hover:text-fg">
              <MonitorSmartphone aria-hidden className="me-1 inline size-4 align-[-3px]" />
              {tL("counter")}
            </Link>
            <Link href="/statut" className="hover:text-fg">
              {tL("status")}
            </Link>
            {routing.locales.map((l) => (
              <Link key={l} href="/" locale={l} lang={l} className="hover:text-fg sm:hidden">
                {tLang(l)}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** Téléphone du client : le menu du café, avec photos et prix. */
async function PhoneMenu() {
  const t = await getTranslations("landing.phone");
  const items = [
    { name: t("item1"), price: "1,800", tone: "from-[#5b3a24] to-[#2b1b12]" },
    { name: t("item2"), price: "2,200", tone: "from-[#8a6440] to-[#3a2718]" },
    { name: t("item3"), price: "2,500", tone: "from-[#a2825f] to-[#4a3422]" },
  ];
  return (
    <div className="w-[260px] shrink-0 rounded-[38px] border border-line-strong bg-[#0d0e10] p-2.5 shadow-[0_40px_100px_-30px_rgba(0,0,0,.9)]">
      <div className="overflow-hidden rounded-[30px] bg-surface">
        <div className="bg-[#2a2017] px-5 pb-5 pt-8">
          <p className="text-[12px] text-[#d9c7ad]">{t("table")}</p>
          <p className="mt-0.5 text-[19px] font-semibold text-[#F3EEE6]">{t("cafe")}</p>
        </div>
        <div className="flex gap-2 px-4 pt-4 text-[12px]">
          <span className="rounded-full bg-crema px-3 py-1 font-medium text-crema-ink">{t("category")}</span>
          <span className="rounded-full border border-line px-3 py-1 text-muted">{t("category2")}</span>
        </div>
        <ul className="flex flex-col gap-3 px-4 py-4">
          {items.map((item) => (
            <li key={item.name} className="flex items-center gap-3">
              <span className={`size-12 shrink-0 rounded-xl bg-gradient-to-br ${item.tone}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium">{item.name}</span>
                <span className="num text-[13px] text-muted" dir="ltr">
                  {item.price} DT
                </span>
              </span>
              <span className="grid size-7 place-items-center rounded-full bg-raised text-[16px] text-crema">+</span>
            </li>
          ))}
        </ul>
        <div className="px-4 pb-5">
          <p className="flex items-center justify-between rounded-2xl bg-crema px-4 py-3 text-[13px] font-semibold text-crema-ink">
            <span>{t("cart")}</span>
            <span className="num" dir="ltr">
              6,200 DT
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
