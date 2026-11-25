import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import { INVITE_PHOTO_CID, InviteEmail } from "./invite-email";

// Spec 0020 AC-2, AC-5, AC-7, AC-13: the two versions of the invite email.

const base = { inviterName: "Abhi Khadanga", inviterFirstName: "Abhi", url: "https://moments.example/sign-up?invite=tok", days: 7 };

describe("InviteEmail", () => {
  it("the first version asks the person to share a moment, with no date and no picture", async () => {
    const html = await render(InviteEmail(base));
    const text = await render(InviteEmail(base), { plainText: true });
    expect(html).toContain("Abhi Khadanga would love to share a moment with you.");
    expect(html).toContain("Join Abhi on Moments");
    expect(html).toContain(base.url);
    expect(html).not.toContain(`cid:${INVITE_PHOTO_CID}`);
    expect(text).toContain("would love to share a moment with you");
    expect(text).toContain(base.url);
    // The link tells how long it works.
    expect(html).toContain("expires in");
    expect(html).toMatch(/expires in\s*(<!-- -->)?\s*7\s*(<!-- -->)?\s*days/);
  });

  it("the Moment version says when it was shared and shows the picture", async () => {
    const html = await render(InviteEmail({ ...base, momentDate: "June 12, 2019", withPhoto: true }));
    expect(html).toContain("Abhi Khadanga shared a moment with you on June 12, 2019.");
    expect(html).toContain("See the moment");
    expect(html).toContain(`cid:${INVITE_PHOTO_CID}`);
    expect(html).toContain("waiting for you");
  });

  it("leaves the picture out when there is none, and keeps the rest", async () => {
    const html = await render(InviteEmail({ ...base, momentDate: "2019", withPhoto: false }));
    expect(html).toContain("shared a moment with you on 2019.");
    expect(html).not.toContain("<img");
    expect(html).toContain("See the moment");
  });

  it("escapes a name that carries markup", async () => {
    const html = await render(InviteEmail({ ...base, inviterName: `<script>alert(1)</script>`, inviterFirstName: "x" }));
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
