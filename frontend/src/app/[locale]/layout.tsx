import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { UiProviders } from "@/components/ui/providers";
import { directionOf, routing } from "@/i18n/routing";
import "../globals.css";

export const metadata: Metadata = {
  title: "MaMenu",
  description: "Menu QR, commande à table et suivi en direct pour cafés et restaurants",
};

export const viewport: Viewport = {
  themeColor: "#16181b",
  colorScheme: "dark",
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) notFound();

  return (
    <html lang={locale} dir={directionOf(locale)} className="h-full">
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider>
          <UiProviders>{children}</UiProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
