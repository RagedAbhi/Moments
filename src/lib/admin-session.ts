import "server-only";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Types } from "mongoose";
import { cache } from "react";
import {
  ADMIN_COOKIE,
  ADMIN_DEVICE_COOKIE,
  ADMIN_MARKER_HEADER,
  ADMIN_STEP_COOKIE,
  adminMarker,
} from "@/lib/admin-gate";
import { findAdminSession, type AdminCtx } from "@/lib/data/admin-auth";
import { ADMIN, clipUserAgent } from "@/lib/data/admin-rules";
import { clientIp } from "@/lib/ip";

// Spec 0022 AC-5, AC-10. The admin cookies. All httpOnly, Secure in production and limited to the path `/admin`, so the
// normal app never receives them. The session cookie is Lax (a link from an email or chat still finds it; nothing in
// /admin changes state on a GET) and has no maxAge: the server enforces the idle rule. The step and device cookies are
// Strict. Every clear passes the same path.

const base = (sameSite: "strict" | "lax" = "strict") => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite,
  path: "/admin",
});

export async function setAdminSessionCookie(token: string): Promise<void> {
  (await cookies()).set(ADMIN_COOKIE, token, base("lax"));
}
export async function clearAdminSessionCookie(): Promise<void> {
  (await cookies()).set(ADMIN_COOKIE, "", { ...base("lax"), maxAge: 0 });
}
export async function setStepCookie(token: string): Promise<void> {
  (await cookies()).set(ADMIN_STEP_COOKIE, token, {
    ...base(),
    maxAge: ADMIN.codeMs / 1000,
  });
}
export async function clearStepCookie(): Promise<void> {
  (await cookies()).set(ADMIN_STEP_COOKIE, "", { ...base(), maxAge: 0 });
}
export async function setDeviceCookie(token: string): Promise<void> {
  (await cookies()).set(ADMIN_DEVICE_COOKIE, token, {
    ...base(),
    maxAge: ADMIN.deviceMs / 1000,
  });
}
export async function readAdminCookie(
  name: string,
): Promise<string | undefined> {
  return (await cookies()).get(name)?.value;
}

/** The IP and browser string for events. */
export async function adminCtx(): Promise<AdminCtx> {
  const h = await headers();
  return { ip: clientIp(h), userAgent: clipUserAgent(h.get("user-agent")) };
}

/**
 * AC-10. Server Actions of the admin area refuse a request that did not pass through the proxy's `/admin` rule (the
 * keyed header only the proxy can set). Answers with the normal not found page.
 */
export async function assertGate(): Promise<void> {
  const sent = (await headers()).get(ADMIN_MARKER_HEADER);
  if (!sent || sent !== adminMarker()) notFound();
}

export type AdminActor = { kind: "admin"; id: Types.ObjectId };

/**
 * AC-10. The one check for admin pages and Server Actions, and the only place that builds an admin actor (a test
 * walks the code). Sends a person without a live admin session to `/admin`, which shows the sign in form.
 */
export const verifyAdmin = cache(async (): Promise<AdminActor> => {
  const store = await cookies();
  await io();
  const session = await findAdminSession(
    store.get(ADMIN_COOKIE)?.value,
    await adminCtx(),
  );
  if (!session) redirect("/admin");
  return { kind: "admin", id: session.adminId };
});
