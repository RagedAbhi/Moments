import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { SignInForm } from "@/components/auth/forms";
import { MESSAGES } from "@/lib/messages";
import { safeNextPath } from "@/lib/next-path";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <Suspense fallback={null}>
      <SignInContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function SignInContent({
  searchParams,
}: {
  searchParams: PageProps<"/sign-in">["searchParams"];
}) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const next = safeNextPath(first(params.next));
  const notice = first(params.reset)
    ? MESSAGES.passwordChanged
    : first(params.verified)
      ? MESSAGES.emailConfirmed
      : first(params.expired)
        ? MESSAGES.sessionExpired
        : null;

  return (
    <AuthShell
      title="Sign in"
      intro={
        notice ? (
          <p role="status" className="text-foreground">
            {notice}
          </p>
        ) : (
          "Welcome back."
        )
      }
      footer={
        <>
          <p>
            New here?{" "}
            <TextLink href="/sign-up" standalone>
              Create an account
            </TextLink>
          </p>
          <p>
            <TextLink href="/forgot-password" standalone>
              Forgot your password?
            </TextLink>
          </p>
        </>
      }
    >
      <SignInForm next={next === "/" ? undefined : next} />
    </AuthShell>
  );
}
