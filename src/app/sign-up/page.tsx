import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { SignUpForm } from "@/components/auth/forms";
import { isDataError } from "@/lib/data/errors";
import { checkInvite } from "@/lib/data/invites";
import { Banner } from "@/components/ui/banner";
import { MESSAGES } from "@/lib/messages";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage(props: PageProps<"/sign-up">) {
  return (
    <Suspense fallback={null}>
      <SignUpContent searchParams={props.searchParams} />
    </Suspense>
  );
}

const INVITE_REASONS: Record<string, string> = {
  INVITE_USED: MESSAGES.inviteUsed,
  INVITE_CANCELLED: MESSAGES.inviteCancelled,
  INVITE_EXPIRED: MESSAGES.inviteExpired,
  INVITE_INVALID: MESSAGES.inviteInvalid,
};

async function SignUpContent({
  searchParams,
}: {
  searchParams: PageProps<"/sign-up">["searchParams"];
}) {
  const params = await searchParams;
  const rawInvite = Array.isArray(params.invite)
    ? params.invite[0]
    : params.invite;

  let invite: string | undefined;
  let intro = "Add your own account in under a minute.";
  let problem: string | null = null;
  if (rawInvite) {
    try {
      const { inviter } = await checkInvite(rawInvite);
      invite = rawInvite;
      intro = `${inviter.displayName} invited you. You will be friends as soon as you sign up.`;
    } catch (error) {
      if (!isDataError(error) || !(error.code in INVITE_REASONS)) throw error;
      problem = INVITE_REASONS[error.code];
    }
  }

  return (
    <AuthShell
      title="Create your account"
      intro={intro}
      footer={
        <>
          <p>
            Already have an account?{" "}
            <TextLink href="/sign-in" standalone>
              Sign in
            </TextLink>
          </p>
          <p>
            If you never add an email and have no friends yet, nobody can help
            you back in after a lost password.
          </p>
        </>
      }
    >
      {problem ? (
        <Banner tone="info" className="mb-4">
          {problem} You can still sign up without it.
        </Banner>
      ) : null}
      <SignUpForm invite={invite} />
    </AuthShell>
  );
}
