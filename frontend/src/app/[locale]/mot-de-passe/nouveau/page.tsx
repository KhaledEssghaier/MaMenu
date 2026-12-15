import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { NewPasswordForm } from "@/components/owner-auth-forms";

export default async function NewPasswordPage() {
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("newPasswordTitle")} subtitle={t("newPasswordSubtitle")}>
      <Suspense fallback={null}>
        <NewPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
