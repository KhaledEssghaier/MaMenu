import { useTranslations } from "next-intl";

/**
 * Ticket de commande, tel qu'il arrive au comptoir : l'objet central de
 * MaMenu. Un papier clair posé sur le fond sombre du comptoir.
 */
export function OrderTicket({ className = "" }: { className?: string }) {
  const t = useTranslations("ticket");
  const lines = [
    { qty: 2, name: t("item1"), note: t("item1Note"), price: "4,400" },
    { qty: 1, name: t("item2"), note: t("item2Note"), price: "6,500" },
    { qty: 1, name: t("item3"), note: "", price: "3,500" },
  ];
  return (
    <figure
      className={`ticket relative w-[300px] rounded-[6px] bg-[#F3EEE6] px-6 pb-6 pt-7 text-[#1A1C1F] shadow-[0_30px_80px_-20px_rgba(0,0,0,.75)] ${className}`}
      aria-label={t("label")}
    >
      <div className="flex items-baseline justify-between">
        <p className="text-[13px] font-semibold tracking-tight">
          Ma<span className="text-[#B86E0E]">Menu</span>
        </p>
        <p className="num text-[13px] text-[#6B665F]">{t("number")}</p>
      </div>
      <p className="mt-4 text-[26px] font-semibold leading-none">{t("table")}</p>
      <p className="num mt-1 text-[13px] text-[#6B665F]">{t("time")}</p>
      <ul className="mt-5 flex flex-col gap-3 border-y border-dashed border-[#C9C2B6] py-4">
        {lines.map((l) => (
          <li key={l.name} className="grid grid-cols-[1.75rem_1fr_auto] gap-x-2 text-[15px]">
            <span className="num font-semibold">{l.qty}×</span>
            <span>
              {l.name}
              {l.note && <span className="block text-[12.5px] text-[#6B665F]">{l.note}</span>}
            </span>
            <span className="num" dir="ltr">
              {l.price}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-baseline justify-between">
        <p className="text-[15px] text-[#6B665F]">{t("total")}</p>
        <p className="num text-[20px] font-semibold" dir="ltr">
          14,400 DT
        </p>
      </div>
      <figcaption className="mt-5 flex items-center gap-2 rounded-full bg-[#1A1C1F] px-3 py-2 text-[13px] text-[#F3EEE6]">
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-[#E8A33D] motion-reduce:animate-none" />
        {t("status")}
      </figcaption>
    </figure>
  );
}
