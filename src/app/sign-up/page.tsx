import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/shell/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { SignUpForm } from "@/components/auth/forms";
import { isDataError } from "@/lib/data/errors";
import { InviteLanding } from "@/components/circle/invite-landing";
import { checkInvite } from "@/lib/data/invites";
import { friendStatusWith } from "@/lib/data/friends";
import { getCurrentUser } from "@/lib/session";
import { Banner } from "@/components/ui/banner";
import type { PersonStatus } from "@/lib/form-state";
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

  // A signed in person (the proxy lets them through only with an invite) gets the landing panel, not the form.
  // A stale cookie reads as nobody here, so it falls through to the normal sign up form.
  const viewer = rawInvite ? await getCurrentUser() : null;

  let invite: string | undefined;
  let invitedEmail: string | undefined;
  let intro = "Join your close circle on Moments.";
  let problem: string | null = null;
  let landing: { inviter: { id: string; displayName: string }; status: PersonStatus } | null = null;
  if (rawInvite) {
    try {
      const { inviter, email } = await checkInvite(rawInvite);
      invitedEmail = email;
      if (viewer) {
        landing = {
          inviter,
          status: viewer.id === inviter.id ? "self" : await friendStatusWith(viewer.id, inviter.id),
        };
      }
      invite = rawInvite;
      intro = `${inviter.displayName} invited you. You will be friends as soon as you confirm your email.`;
    } catch (error) {
      if (!isDataError(error) || !(error.code in INVITE_REASONS)) throw error;
      problem = INVITE_REASONS[error.code];
    }
  }

  if (landing) {
    return (
      <AuthShell
        title={`${landing.inviter.displayName} invited you`}
        intro="You already have an account, so you do not need to sign up."
      >
        <InviteLanding inviter={landing.inviter} initial={landing.status} />
      </AuthShell>
    );
  }

  if (viewer && problem) {
    // A bad link opened while signed in: say why, with no buttons and no sign up form.
    return (
      <AuthShell title="This invite does not work">
        <div className="flex flex-col gap-3">
          <Banner tone="info">{problem}</Banner>
          <TextLink href="/circle" standalone>
            Go to your Circle
          </TextLink>
        </div>
      </AuthShell>
    );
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
          <p className="max-w-xs">
            We email you a link to confirm your address. It is also how you get back in if you forget your password.
          </p>
        </>
      }
    >
      {problem ? (
        <Banner tone="info" className="mb-4">
          {problem} You can still sign up without it.
        </Banner>
      ) : null}
      <SignUpForm invite={invite} email={invitedEmail} />
    </AuthShell>
  );
}
