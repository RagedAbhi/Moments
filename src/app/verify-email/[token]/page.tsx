import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { ConfirmEmailForm, LinkProblem } from "@/components/auth/forms";
import { assertTokenUsable } from "@/lib/data/account";
import { isDataError } from "@/lib/data/errors";

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false },
};

export default function VerifyEmailPage(
  props: PageProps<"/verify-email/[token]">,
) {
  return (
    <Suspense fallback={null}>
      <VerifyContent params={props.params} />
    </Suspense>
  );
}

async function VerifyContent({
  params,
}: {
  params: PageProps<"/verify-email/[token]">["params"];
}) {
  const { token } = await params;
  // Mail scanners open links, so opening the page does nothing. The Confirm button does the work.
  let reason: "expired" | "invalid" | null = null;
  try {
    await assertTokenUsable(token, "verify");
  } catch (error) {
    if (isDataError(error, "TOKEN_EXPIRED")) reason = "expired";
    else if (isDataError(error, "TOKEN_INVALID")) reason = "invalid";
    else throw error;
  }

  return (
    <AuthShell
      title="Confirm your email"
      back="/sign-in"
      intro={
        reason
          ? undefined
          : "Press Confirm to add this address to your account."
      }
    >
      {reason ? (
        <LinkProblem reason={reason} />
      ) : (
        <ConfirmEmailForm token={token} />
      )}
    </AuthShell>
  );
}
