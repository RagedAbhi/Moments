"use client";

import { useActionState, useState } from "react";
import {
  changePasswordAction,
  changePendingEmailAction,
  requestEmailAction,
  resendVerificationAction,
  requestResetAction,
  resetPasswordAction,
  signIn,
  signOutOthers,
  signUp,
  verifyEmailAction,
} from "@/app/actions/auth";
import { initialFormState } from "@/lib/form-state";
import { LINK_REASONS } from "@/lib/messages";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextLink } from "@/components/ui/text-link";

export function SignUpForm({ invite }: { invite?: string }) {
  const [state, action] = useActionState(signUp, initialFormState);
  // Spec 0017 AC-2: the account exists but is not usable until the email is confirmed.
  if (state.ok && state.sentTo) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <h2 className="text-h3 font-sans">Check your email</h2>
        <p className="text-muted">
          We sent a link to {state.sentTo}. Open it and press Confirm, then sign in. The link works for 24 hours.
        </p>
        <TextLink href="/sign-in" standalone>
          Go to sign in
        </TextLink>
      </div>
    );
  }
  if (state.pending) return <PendingPanel pending={state.pending} message={state.message} />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {invite ? <input type="hidden" name="invite" value={invite} /> : null}
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.username}
        error={state.errors?.username}
        hint="3 to 24 letters, numbers or underscores. Friends find you by this."
        required
      />
      <Field
        label="Your name"
        name="displayName"
        autoComplete="name"
        defaultValue={state.values?.displayName}
        error={state.errors?.displayName}
        hint="What your friends see."
        required
      />
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.email}
        error={state.errors?.email}
        hint="We send a link to confirm it. It is also how you get back in if you forget your password."
        required
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        error={state.errors?.password}
        hint="8 to 128 characters."
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton busyLabel="Creating your account…">
        Create account
      </SubmitButton>
    </form>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signIn, initialFormState);
  if (state.pending) return <PendingPanel pending={state.pending} />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.username}
        required
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton busyLabel="Signing in…">Sign in</SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestResetAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field
        label="Username or email"
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton busyLabel="Sending…">Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, initialFormState);
  if (state.linkReason) return <LinkProblem reason={state.linkReason} />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        error={state.errors?.password}
        hint="8 to 128 characters."
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton busyLabel="Saving…">Set new password</SubmitButton>
    </form>
  );
}

/** The Confirm button for a verify link. Opening the page never uses the link; only this does. */
export function ConfirmEmailForm({ token }: { token: string }) {
  const [state, action] = useActionState(verifyEmailAction, initialFormState);
  if (state.linkReason) return <LinkProblem reason={state.linkReason} />;
  if (state.ok) {
    return (
      <div className="flex flex-col gap-4">
        <Banner tone="success">Your email is confirmed.</Banner>
        <TextLink href="/settings" standalone>
          Back to settings
        </TextLink>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton busyLabel="Confirming…">Confirm</SubmitButton>
    </form>
  );
}

export function LinkProblem({ reason }: { reason: keyof typeof LINK_REASONS }) {
  const { title, body } = LINK_REASONS[reason];
  return (
    <div role="alert" className="flex flex-col gap-3">
      <h2 className="text-h3 font-sans">{title}</h2>
      <p className="text-muted">{body}</p>
      <TextLink href="/forgot-password" standalone>
        Request a new link
      </TextLink>
    </div>
  );
}

// ---- Settings ----------------------------------------------------------------------------------

export function ChangePasswordForm() {
  const [state, action] = useActionState(
    changePasswordAction,
    initialFormState,
  );
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
        error={state.errors?.current}
        required
      />
      <Field
        label="New password"
        name="next"
        type="password"
        autoComplete="new-password"
        error={state.errors?.next}
        hint="8 to 128 characters."
        required
      />
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton busyLabel="Saving…">Change password</SubmitButton>
    </form>
  );
}

export function SignOutOthersForm() {
  const [state, action] = useActionState(signOutOthers, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton variant="quiet" busyLabel="Signing out…">
        Sign out other devices
      </SubmitButton>
    </form>
  );
}

export function EmailForm() {
  const [state, action] = useActionState(requestEmailAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field
        label="Email address"
        name="address"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        defaultValue={state.values?.address}
        error={state.errors?.address}
        required
      />
      <Field
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        error={state.errors?.currentPassword}
        required
      />
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton busyLabel="Sending…">Send confirmation link</SubmitButton>
    </form>
  );
}

// ---- Pending account (spec 0017) --------------------------------------------------------------

/**
 * Shown when the password is right but the email is not confirmed yet (AC-4), or when the sign up mail could not
 * be sent (AC-8). Offers a new link, or a different address if the first one was a typo.
 */
function PendingPanel({
  pending,
  message,
}: {
  pending: { username: string; maskedEmail: string };
  message?: string;
}) {
  const [changing, setChanging] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-h3 font-sans">Confirm your email first</h2>
      <p className="text-muted">
        {message
          ? `We could not send a link to ${pending.maskedEmail}. Press Send a new link to try again.`
          : `We sent a link to ${pending.maskedEmail}. Open it and press Confirm, then sign in again.`}
      </p>
      <Banner tone="danger">{message}</Banner>
      <ResendLinkForm username={pending.username} />
      {changing ? (
        <ChangePendingEmailForm username={pending.username} onCancel={() => setChanging(false)} />
      ) : (
        <Button variant="quiet" onClick={() => setChanging(true)}>
          Use a different address
        </Button>
      )}
    </div>
  );
}

function ResendLinkForm({ username }: { username: string }) {
  const [state, action] = useActionState(resendVerificationAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="username" value={username} />
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton variant="quiet" busyLabel="Sending…">
        Send a new link
      </SubmitButton>
    </form>
  );
}

function ChangePendingEmailForm({ username, onCancel }: { username: string; onCancel: () => void }) {
  const [state, action] = useActionState(changePendingEmailAction, initialFormState);
  if (state.ok && state.sentTo) {
    return (
      <div className="flex flex-col gap-2" role="status">
        <Banner tone="success">{`We sent a link to ${state.sentTo}. Open it and press Confirm, then sign in.`}</Banner>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="username" value={username} />
      <Field
        label="New email address"
        name="address"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.address}
        error={state.errors?.address}
        required
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <div className="flex flex-wrap gap-2">
        <SubmitButton busyLabel="Sending…">Send confirmation link</SubmitButton>
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
