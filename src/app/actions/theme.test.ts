import { beforeEach, describe, expect, it, vi } from "vitest";

const set = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));

import { setTheme } from "./theme";

const form = (theme?: string) => {
  const data = new FormData();
  if (theme !== undefined) data.set("theme", theme);
  return data;
};

describe("setTheme (AC-4)", () => {
  beforeEach(() => set.mockClear());

  it("saves light for a year, readable by the page script", async () => {
    await setTheme(form("light"));
    expect(set).toHaveBeenCalledWith(
      "moments-theme",
      "light",
      expect.objectContaining({
        path: "/",
        maxAge: 31536000,
        httpOnly: false,
        sameSite: "lax",
      }),
    );
  });

  it("saves dark", async () => {
    await setTheme(form("dark"));
    expect(set).toHaveBeenCalledWith(
      "moments-theme",
      "dark",
      expect.any(Object),
    );
  });

  it.each(["purple", "", "LIGHT"])(
    "ignores %j and leaves the cookie alone",
    async (value) => {
      await setTheme(form(value));
      expect(set).not.toHaveBeenCalled();
    },
  );

  it("saves system (Use device setting)", async () => {
    await setTheme(form("system"));
    expect(set).toHaveBeenCalledWith(
      "moments-theme",
      "system",
      expect.any(Object),
    );
  });

  it("ignores a missing value", async () => {
    await setTheme(form());
    expect(set).not.toHaveBeenCalled();
  });
});
