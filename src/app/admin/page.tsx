import { io } from "next/cache";
import { Suspense } from "react";
import {
  AdminCodeForm,
  AdminPasswordForm,
} from "@/components/admin/admin-forms";
import { AdminHome } from "@/components/admin/admin-home";
import { AuthShell } from "@/components/shell/auth-shell";
import { ADMIN_COOKIE, ADMIN_STEP_COOKIE } from "@/lib/admin-gate";
import { adminCtx, readAdminCookie } from "@/lib/admin-session";
import { findAdminSession, findCodeStep } from "@/lib/data/admin-auth";

// Spec 0022 AC-1, AC-7. The one admin page. A live admin session sees the home page; otherwise a live code step shows
// the code form; otherwise the password form. Everyone gets the same answer shape and the normal session is never read.
async function Content() {
  const token = await readAdminCookie(ADMIN_COOKIE);
  const ctx = await adminCtx();
  // The session check reads the clock, so it must not run while the page is being prerendered (same as `verifyAdmin`).
  await io();
  const session = await findAdminSession(token, ctx);
  if (session) return <AdminHome adminId={session.adminId} />;
  // A step cookie for a missing, expired or killed code shows the password form (the next submit clears the cookie).
  const step = await findCodeStep(await readAdminCookie(ADMIN_STEP_COOKIE));
  return (
    <AuthShell
      title="Admin"
      intro={
        step
          ? "Enter the code from your email."
          : "Sign in with your admin account."
      }
      back="/"
    >
      {step ? (
        <AdminCodeForm maskedEmail={step.maskedEmail} />
      ) : (
        <AdminPasswordForm />
      )}
    </AuthShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
