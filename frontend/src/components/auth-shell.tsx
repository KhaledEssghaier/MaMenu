import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { OrderTicket } from "./order-ticket";

/** Pages de connexion : formulaire à gauche, ticket de commande à droite (ordinateur). */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const t = useTranslations("site");
  return (
    <main className="grid min-h-dvh flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" className="text-xl font-semibold tracking-tight">
          Ma<span className="text-crema">Menu</span>
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-[28px] font-semibold">{title}</h1>
          {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
      <aside
        aria-hidden
        className="relative hidden flex-col items-center justify-center gap-10 overflow-hidden border-s border-line bg-surface px-10 lg:flex"
      >
        <OrderTicket className="-rotate-2" />
        <p className="max-w-sm text-center text-[19px] leading-snug text-muted">{t("heroTitle")}</p>
      </aside>
    </main>
  );
}
