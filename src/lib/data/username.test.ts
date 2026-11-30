import { describe, expect, it } from "vitest";
import { isValidUsername } from "./rules";
import { usernameBaseFromName, usernameCandidate } from "./username";

describe("usernameBaseFromName", () => {
  it("makes a valid username from a full name", () => {
    expect(usernameBaseFromName("Abhilash Khadanga")).toBe("abhilash_khadanga");
    expect(usernameBaseFromName("  José  O'Neil-Smith ")).toBe("jose_o_neil_smith");
  });

  it("stays valid for short, long and symbol only names", () => {
    for (const name of ["Al", "日本語", "!!!", "x".repeat(80), "A B C D E F G H I J K L M N"]) {
      expect(isValidUsername(usernameBaseFromName(name))).toBe(true);
    }
  });

  it("falls back to the display name, then member, with no underscore padding", () => {
    expect(usernameBaseFromName("!!", "Jo Lee")).toBe("jo_lee");
    expect(usernameBaseFromName("!!", "??")).toBe("member");
    expect(usernameBaseFromName("Al")).toBe("member");
  });
});

describe("usernameCandidate", () => {
  it("adds a number when taken and keeps inside the limit", () => {
    expect(usernameCandidate("sam", 0)).toBe("sam");
    expect(usernameCandidate("sam", 1)).toBe("sam2");
    for (let attempt = 0; attempt < 12; attempt++) {
      expect(isValidUsername(usernameCandidate("x".repeat(24), attempt))).toBe(true);
    }
  });
});
