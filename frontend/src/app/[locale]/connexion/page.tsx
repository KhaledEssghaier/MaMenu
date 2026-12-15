import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { OwnerLoginForm } from "@/components/owner-auth-forms";

export default async function LoginPage() {
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("loginTitle")} subtitle={t("loginSubtitle")}>
      <OwnerLoginForm />
    </AuthShell>
  );
}
