import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ConfirmEmail } from "@/components/owner-auth-forms";

export default async function ConfirmPage() {
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("confirmTitle")} subtitle={t("confirmText")}>
      {/* Le lien de l'e-mail est lu dans le navigateur */}
      <Suspense fallback={null}>
        <ConfirmEmail />
      </Suspense>
    </AuthShell>
  );
}
