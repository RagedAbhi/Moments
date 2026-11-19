"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { THEME_COOKIE, THEME_MAX_AGE, THEME_PREFERENCES } from "@/lib/theme";

const ThemeInput = z.object({ theme: z.enum(THEME_PREFERENCES) });

/**
 * Saves the theme as a server set cookie. The toggle also writes the cookie in the browser so the
 * change is instant, but Safari caps browser written cookies at 7 days; only this one lasts the year.
 * A value that is not `light`, `dark` or `system` is ignored and the cookie is left as it was.
 */
export async function setTheme(formData: FormData): Promise<void> {
  const parsed = ThemeInput.safeParse({ theme: formData.get("theme") });
  if (!parsed.success) return;
  (await cookies()).set(THEME_COOKIE, parsed.data.theme, {
    path: "/",
    maxAge: THEME_MAX_AGE,
    sameSite: "lax",
    httpOnly: false, // the inline script reads it
  });
}
