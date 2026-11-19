import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { LinkProblem, ResetPasswordForm } from "@/components/auth/forms";
import { checkResetLink } from "@/lib/data/account";
import { isDataError } from "@/lib/data/errors";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
};

export default function ResetPage(props: PageProps<"/reset/[token]">) {
  return (
    <Suspense fallback={null}>
      <ResetContent params={props.params} />
    </Suspense>
  );
}

async function ResetContent({
  params,
}: {
  params: PageProps<"/reset/[token]">["params"];
}) {
  const { token } = await params;
  // Opening the page never uses the link up. Only submitting the form does.
  let reason: "expired" | "invalid" | null = null;
  try {
    await checkResetLink(token);
  } catch (error) {
    if (isDataError(error, "TOKEN_EXPIRED")) reason = "expired";
    else if (isDataError(error, "TOKEN_INVALID")) reason = "invalid";
    else throw error;
  }

  return (
    <AuthShell
      title="Choose a new password"
      back="/sign-in"
      intro={
        reason
          ? undefined
          : "You will be signed out everywhere and asked to sign in again."
      }
    >
      {reason ? (
        <LinkProblem reason={reason} />
      ) : (
        <ResetPasswordForm token={token} />
      )}
    </AuthShell>
  );
}
