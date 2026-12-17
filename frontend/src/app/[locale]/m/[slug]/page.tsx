import { Suspense } from "react";
import { ClientMenu, MenuSkeleton, MenuUnavailable, UnknownCafe } from "@/components/client-menu/client-menu";
import { getPublicMenu } from "@/lib/public-menu";

/**
 * Menu du café, ouvert par le client après le scan du QR : /fr/m/<adresse>.
 * La coquille s'affiche tout de suite, puis le menu (mis en cache par café).
 */
export async function generateStaticParams() {
  // Aucun café connu au moment du build : chaque menu est préparé à sa première visite, puis gardé en cache
  return [{ slug: "_" }];
}

export default function MenuPage(props: PageProps<"/[locale]/m/[slug]">) {
  return (
    <Suspense fallback={<MenuSkeleton />}>
      <MenuContent params={props.params} />
    </Suspense>
  );
}

async function MenuContent({ params }: Pick<PageProps<"/[locale]/m/[slug]">, "params">) {
  const { slug } = await params;
  const result = await getPublicMenu(slug);
  if (result.status === "not_found") return <UnknownCafe />;
  if (result.status === "unavailable") return <MenuUnavailable />;
  return <ClientMenu cafe={result.cafe} categories={result.categories} />;
}
