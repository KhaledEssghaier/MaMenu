import { getTranslations } from "next-intl/server";
import { ServicesStatus } from "./services-status";

// Page technique : montre si la gateway et chaque microservice répondent.
export default async function StatusPage() {
  const t = await getTranslations("systemStatus");
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-[32px] font-semibold">{t("title")}</h1>
        <p className="text-muted">{t("intro")}</p>
      </header>
      <ServicesStatus />
    </main>
  );
}
