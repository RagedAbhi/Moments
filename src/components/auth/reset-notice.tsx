import { dismissResetNoticeAction } from "@/app/actions/auth";
import { getResetNotice } from "@/lib/data/auth-flows";
import { LocalDate } from "./local-date";
import { SubmitButton } from "./ui";

/** AC-11: shown after a friend reset, until the person dismisses it. */
export async function ResetNotice({ userId }: { userId: string }) {
  const notice = await getResetNotice(userId);
  if (!notice) return null;
  return (
    <section role="status" className="flex flex-col gap-3 rounded-2xl border border-accent/50 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <p>
        Your password was reset by {notice.byName} on <LocalDate iso={notice.at.toISOString()} />. If that was not
        you, change your password in settings.
      </p>
      <form action={dismissResetNoticeAction}>
        <SubmitButton variant="quiet" busyLabel="Dismissing…">
          Dismiss
        </SubmitButton>
      </form>
    </section>
  );
}
