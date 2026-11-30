"use client";

import { useActionState, useEffect } from "react";
import { updateDisplayName } from "@/app/actions/profile";
import { Banner } from "@/components/ui/banner";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useToast } from "@/components/ui/toast";
import { initialFormState } from "@/lib/form-state";

/** Edit profile (spec 0018 AC-19): the display name changes, the username is shown and cannot be edited. */
export function EditProfileForm({
  displayName,
  fullName,
  username,
}: {
  displayName: string;
  fullName: string;
  username: string;
}) {
  const [state, action] = useActionState(updateDisplayName, initialFormState);
  const { show } = useToast();
  useEffect(() => {
    if (state.ok) show({ message: "Changes saved.", tone: "success" });
  }, [state, show]);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Field
        key={state.values?.displayName ?? displayName}
        variant="soft"
        label="Display name"
        name="displayName"
        autoComplete="name"
        defaultValue={state.values?.displayName ?? displayName}
        error={state.errors?.displayName}
        required
      />
      <Field
        key={`full-${state.values?.fullName ?? fullName}`}
        variant="soft"
        label="Full name"
        name="fullName"
        autoComplete="name"
        defaultValue={state.values?.fullName ?? fullName}
        error={state.errors?.fullName}
        hint="Helps people find you. It is never shown."
      />
      <Field
        variant="soft"
        label="Username"
        name="username"
        value={username}
        readOnly
        aria-readonly
        hint="Your username cannot be changed."
      />
      {state.ok ? null : <Banner tone="danger">{state.message}</Banner>}
      <SubmitButton busyLabel="Saving…">Save changes</SubmitButton>
    </form>
  );
}
