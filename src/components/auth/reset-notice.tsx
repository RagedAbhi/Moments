import { dismissResetNoticeAction } from "@/app/actions/auth";
import { getResetNotice } from "@/lib/data/auth-flows";
import { Banner } from "@/components/ui/banner";
import { SubmitButton } from "@/components/ui/submit-button";
import { LocalDate } from "./local-date";

/** AC-11: shown after a friend reset, until the person dismisses it. */
export async function ResetNotice({ userId }: { userId: string }) {
  const notice = await getResetNotice(userId);
  if (!notice) return null;
  return (
    <Banner
      tone="info"
      action={
        <form action={dismissResetNoticeAction}>
          <SubmitButton variant="quiet" busyLabel="Dismissing…">
            Dismiss
          </SubmitButton>
        </form>
      }
    >
      Your password was reset by {notice.byName} on{" "}
      <LocalDate iso={notice.at.toISOString()} />. If that was not you, change
      your password in settings.
    </Banner>
  );
}
