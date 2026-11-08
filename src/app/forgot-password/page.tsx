import type { Metadata } from "next";
import { AuthShell } from "@/components/shell/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { ForgotPasswordForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Forgot your password?"
      intro="Enter your username or email. If your account has a verified email, we will send a reset link to it."
      footer={
        <>
          <p>
            No email on your account? Ask a friend to make a reset link for you.
            They can do it from your name in their friends list.
          </p>
          <p>
            <TextLink href="/sign-in" standalone>
              Back to sign in
            </TextLink>
          </p>
        </>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
