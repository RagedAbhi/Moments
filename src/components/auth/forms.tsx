"use client";

import { useActionState, useState, type ReactNode } from "react";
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
import { EditIcon, InfoIcon, MailIcon, UserIcon } from "@/components/ui/icons";
import { PasswordField } from "./password-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextLink } from "@/components/ui/text-link";

// The auth screens (spec 0018 AC-9): filled 52px fields with the label kept for screen readers and shown as the
// placeholder, a leading icon, and a full width pill button.
const AUTH = { variant: "auth", hideLabel: true } as const;
const PILL = "w-full min-h-[52px] rounded-full text-base font-semibold";

/** The Verify your email layout: a mail mark, a headline, the words, and a quiet note. It replaces the page heading. */
function VerifyPanel({
  title,
  children,
  note,
}: {
  title: string;
  children: ReactNode;
  note?: string;
}) {
  return (
    <div
      data-auth-panel
      className="flex flex-col items-center gap-6 pt-4 text-center"
    >
      <span
        aria-hidden
        className="inline-flex size-24 items-center justify-center rounded-3xl bg-accent-soft text-accent"
      >
        <MailIcon className="size-12" />
      </span>
      <h1 className="text-h1">{title}</h1>
      <div className="flex w-full flex-col items-center gap-4">{children}</div>
      {note ? (
        <p className="mt-4 flex items-start gap-2 text-left text-sm text-muted">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** `email` is the address an emailed invite was sent to (spec 0020 AC-7). It fills the field, which stays editable. */
export function SignUpForm({ invite, email }: { invite?: string; email?: string }) {
  const [state, action] = useActionState(signUp, initialFormState);
  // Spec 0017 AC-2: the account exists but is not usable until the email is confirmed.
  if (state.ok && state.sentTo) {
    return (
      <VerifyPanel
        title="Verify your email"
        note="The link works for 24 hours."
      >
        {state.username ? (
          <p className="text-muted">
            Your username is{" "}
            <strong className="font-semibold text-foreground">@{state.username}</strong>. Until you confirm, sign in with
            your username.
          </p>
        ) : null}
        <p role="status" className="text-muted">
          We sent a confirmation link to
          <br />
          <strong className="font-semibold text-foreground">
            {state.sentTo}
          </strong>
          <br />
          Open it and press Confirm, then sign in.
        </p>
        <TextLink href="/sign-in" standalone>
          Go to sign in
        </TextLink>
      </VerifyPanel>
    );
  }
  if (state.pending)
    return <PendingPanel pending={state.pending} message={state.message} />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {invite ? <input type="hidden" name="invite" value={invite} /> : null}
      <Field
        {...AUTH}
        label="Full name"
        name="fullName"
        placeholder="Full name"
        icon={<UserIcon className="size-5" />}
        autoComplete="name"
        defaultValue={state.values?.fullName}
        error={state.errors?.fullName}
        hint="Your username is made from it."
        hintEnd
        required
      />
      <Field
        {...AUTH}
        label="Display name"
        name="displayName"
        placeholder="Display name"
        autoComplete="nickname"
        icon={<EditIcon className="size-5" />}
        defaultValue={state.values?.displayName}
        error={state.errors?.displayName}
        required
      />
      <Field
        {...AUTH}
        label="Email"
        name="email"
        type="email"
        placeholder="Email"
        icon={<MailIcon className="size-5" />}
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.email ?? email}
        error={state.errors?.email}
        required
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        error={state.errors?.password}
        hint="8 to 128 characters."
        hintEnd
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton className={PILL} busyLabel="Creating your account…">
        Sign up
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
        {...AUTH}
        label="Email or username"
        name="identifier"
        placeholder="Email or username"
        icon={<UserIcon className="size-5" />}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        defaultValue={state.values?.identifier}
        required
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        required
      />
      <div className="-mt-2 flex justify-end">
        <TextLink href="/forgot-password" standalone className="text-sm">
          Forgot password?
        </TextLink>
      </div>
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton className={PILL} busyLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestResetAction, initialFormState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field
        {...AUTH}
        label="Username or email"
        name="identifier"
        placeholder="Username or email"
        icon={<UserIcon className="size-5" />}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton className={PILL} busyLabel="Sending…">
        Send reset link
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, initialFormState);
  if (state.linkReason) return <LinkProblem reason={state.linkReason} />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        error={state.errors?.password}
        hint="8 to 128 characters."
        hintEnd
        required
      />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton className={PILL} busyLabel="Saving…">
        Set new password
      </SubmitButton>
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
        <TextLink href="/settings/email" standalone>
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
      <SubmitButton variant="secondary" busyLabel="Signing out…">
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
    <VerifyPanel
      title="Confirm your email first"
      note="The link works for 24 hours."
    >
      <p className="text-muted">
        {message
          ? `We could not send a link to ${pending.maskedEmail}. Press Send a new link to try again.`
          : `We sent a link to ${pending.maskedEmail}. Open it and press Confirm, then sign in again.`}
      </p>
      <p className="text-muted">
        Your username is <strong className="font-semibold text-foreground">@{pending.username}</strong>. Until you confirm,
        sign in with your username.
      </p>
      <Banner tone="danger">{message}</Banner>
      <ResendLinkForm username={pending.username} />
      {changing ? (
        <ChangePendingEmailForm
          username={pending.username}
          onCancel={() => setChanging(false)}
        />
      ) : (
        <Button variant="quiet" onClick={() => setChanging(true)}>
          Use a different address
        </Button>
      )}
    </VerifyPanel>
  );
}

function ResendLinkForm({ username }: { username: string }) {
  const [state, action] = useActionState(
    resendVerificationAction,
    initialFormState,
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="username" value={username} />
      <Banner tone={state.ok ? "success" : "danger"}>{state.message}</Banner>
      <SubmitButton className={PILL} busyLabel="Sending…">
        Send a new link
      </SubmitButton>
    </form>
  );
}

function ChangePendingEmailForm({
  username,
  onCancel,
}: {
  username: string;
  onCancel: () => void;
}) {
  const [state, action] = useActionState(
    changePendingEmailAction,
    initialFormState,
  );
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
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
