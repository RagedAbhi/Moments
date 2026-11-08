"use client";

import { useActionState, useState } from "react";
import {
  changePasswordAction,
  createFriendResetAction,
  requestEmailAction,
  requestResetAction,
  resetPasswordAction,
  signIn,
  signOutOthers,
  signUp,
  verifyEmailAction,
} from "@/app/actions/auth";
import { initialFormState } from "@/lib/form-state";
import { LINK_REASONS } from "@/lib/messages";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextLink } from "@/components/ui/text-link";

export function SignUpForm({ invite }: { invite?: string }) {
  const [state, action] = useActionState(signUp, initialFormState);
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

/** For a friend's row (the Friends feature drops this in). Shows the link once, with a copy button. */
export function HelpThemBackIn({
  friendId,
  friendName,
}: {
  friendId: string;
  friendName: string;
}) {
  const [state, action] = useActionState(
    createFriendResetAction,
    initialFormState,
  );
  const [copied, setCopied] = useState(false);

  if (state.link) {
    const link = state.link;
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        <p className="text-sm">
          Send this link to {friendName}. It works once and for 1 hour. Do not
          open it yourself, or you will use it up.
        </p>
        <Field
          label={`Reset link for ${friendName}`}
          name={`reset-link-${friendId}`}
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button
          variant="quiet"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
        <p className="text-sm text-muted">This link is shown only once.</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="friendId" value={friendId} />
      <Banner tone="danger">{state.message}</Banner>
      <SubmitButton variant="quiet" busyLabel="Making a link…">
        Help them back in
      </SubmitButton>
    </form>
  );
}
