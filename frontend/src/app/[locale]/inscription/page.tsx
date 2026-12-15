import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { OwnerSignupForm } from "@/components/owner-auth-forms";

export default async function SignupPage() {
  const t = await getTranslations("auth");
  return (
    <AuthShell title={t("signupTitle")} subtitle={t("signupSubtitle")}>
      <OwnerSignupForm />
    </AuthShell>
  );
}
