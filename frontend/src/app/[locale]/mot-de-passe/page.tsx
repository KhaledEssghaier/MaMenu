import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { PasswordResetForm } from "@/components/owner-auth-forms";

export default async function PasswordResetPage() {
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("resetTitle")} subtitle={t("resetSubtitle")}>
      <PasswordResetForm />
    </AuthShell>
  );
}
