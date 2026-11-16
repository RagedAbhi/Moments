import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { ForgotPasswordForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Forgot your password?"
      intro="Enter your username or email. If your account has a confirmed email, we will send a reset link to it."
      footer={
        <p>
          <TextLink href="/sign-in" standalone>
            Back to sign in
          </TextLink>
        </p>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
