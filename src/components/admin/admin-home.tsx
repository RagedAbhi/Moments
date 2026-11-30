import { adminForgetDeviceAction } from "@/app/actions/admin";
import Link from "next/link";
import { AdminShell } from "@/components/admin/admin-shell";
import { Button } from "@/components/ui/button";
import {
  adminProfile,
  listAdminDevices,
  recentAdminEvents,
} from "@/lib/data/admin-auth";
import { closeToPurge, consoleCounts } from "@/lib/data/admin-console";
import type { AdminEventKind } from "@/lib/data/admin-rules";
import type { Types } from "mongoose";
import { recentPeopleActivity } from "@/lib/data/admin-activity";
import { purgeHealth, type PurgeProblem } from "@/lib/data/purge";
import { ActivityList } from "./activity-list";
import { deviceName, EVENT_WORDS, ist } from "./admin-labels";

// Spec 0026 AC-12. The words for the purge notice. Never an id or any content.
const PURGE_NOTICE: Record<NonNullable<PurgeProblem>, string> = {
  never: "The daily purge has never run. Check that the cron call and CRON_SECRET are set. Open the Purge page.",
  failed: "The last purge run failed. Open the Purge page.",
  partial: "The last purge run could not erase some items. They stay and the next run tries again. Open the Purge page.",
  stale: "The daily purge has not run for more than 36 hours. Open the Purge page.",
};

// Spec 0022 AC-7. The home page: who you are, the sign in before this one, the latest people activity, the admin's own
// 20 newest sign in events, the remembered devices with Forget, and Sign out. Times are Indian time (IST).
export async function AdminHome({ adminId }: { adminId: Types.ObjectId }) {
  const actor = { kind: "admin" as const, id: adminId };
  const [profile, events, devices, counts, soon, peopleActivity, purge] =
    await Promise.all([
      adminProfile(adminId),
      recentAdminEvents(20),
      listAdminDevices(adminId),
      consoleCounts(actor),
      closeToPurge(actor),
      recentPeopleActivity(actor, 25),
      purgeHealth(actor),
    ]);
  const tiles: [string, number, string][] = [
    ["People", counts.people, "/admin/people?status=live"],
    ["Deleted people", counts.deletedPeople, "/admin/people?status=deleted"],
    ["Moments", counts.moments, "/admin/moments?status=live"],
    ["Echoes", counts.echoes, "/admin/echoes?status=live"],
    ["Open invites", counts.openInvites, "/admin/people"],
    ["Deleted and kept", counts.heldItems, "/admin/moments?status=deleted"],
    ["Open requests", counts.openRequests, "/admin/requests?status=open"],
    ["Under legal hold", counts.legallyHeld, "/admin/requests?status=open"],
  ];
  const detailHref = (kind: "moment" | "echo" | "person", id: string) =>
    `/admin/${kind === "moment" ? "moments" : kind === "echo" ? "echoes" : "people"}/${id}`;

  return (
    <AdminShell current="home">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1">Hello, {profile?.username}</h1>
        <p className="text-muted">
          Previous sign in:{" "}
          {profile?.previousSignInAt
            ? ist(profile.previousSignInAt)
            : "First sign in"}
        </p>
      </header>

      {purge.problem ? (
        <Link
          href="/admin/purge"
          role="alert"
          className="flex min-h-11 items-center rounded-control border border-danger px-4 py-3 text-sm text-danger hover:bg-raised"
        >
          {PURGE_NOTICE[purge.problem]}
        </Link>
      ) : null}

      <section aria-labelledby="counts" className="flex flex-col gap-3">
        <h2 id="counts" className="text-lg font-semibold">
          Counts
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {tiles.map(([label, value, href]) => (
            <li key={label}>
              <Link
                href={href}
                className="flex min-h-11 flex-col rounded-control border border-border bg-card px-4 py-3 hover:bg-raised"
              >
                <span className="text-h2">{value}</span>
                <span className="text-sm text-muted">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="soon" className="flex flex-col gap-3">
        <h2 id="soon" className="text-lg font-semibold">
          Close to purge
        </h2>
        {soon.length === 0 ? (
          <p className="text-muted">Nothing is due in the next 30 days.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
            {soon.map((item) => (
              <li key={`${item.kind}-${item.id}`}>
                <Link
                  href={detailHref(item.kind, item.id)}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-raised"
                >
                  <span className="min-w-0 break-words font-medium">
                    {item.label}
                  </span>
                  <span className="shrink-0 text-muted">
                    {item.daysLeft} days left
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="people-activity" className="flex flex-col gap-3">
        <h2 id="people-activity" className="text-lg font-semibold">
          Latest people activity
        </h2>
        <p className="text-sm text-muted">
          Who signed up, signed in or out, newest first. Times are Indian time.
          Open a person for their full history.
        </p>
        <ActivityList
          lines={peopleActivity}
          showWho
          empty="No activity yet."
        />
      </section>

      <section aria-labelledby="events" className="flex flex-col gap-3">
        <h2 id="events" className="text-lg font-semibold">
          Admin sign ins
        </h2>
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
          {events.map((event) => (
            <li
              key={event.id}
              className="flex flex-col gap-0.5 px-4 py-3 text-sm"
            >
              <span className="font-medium">
                {EVENT_WORDS[event.kind as AdminEventKind] ?? event.kind}
                {event.detail ? ` (${event.detail})` : ""}
                {event.known ? "" : " · unknown name"}
              </span>
              <span className="text-muted">
                {ist(event.at)} · {deviceName(event.userAgent)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="devices" className="flex flex-col gap-3">
        <h2 id="devices" className="text-lg font-semibold">
          Remembered devices
        </h2>
        {devices.length === 0 ? (
          <p className="text-muted">None.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
            {devices.map((device) => (
              <li
                key={device.id}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <span className="flex flex-col">
                  <span>{deviceName(device.userAgent)}</span>
                  <span className="text-muted">
                    Added {ist(device.createdAt)} · until{" "}
                    {ist(device.expiresAt)}
                  </span>
                </span>
                <form action={adminForgetDeviceAction}>
                  <input type="hidden" name="deviceId" value={device.id} />
                  <Button type="submit" variant="secondary">
                    Forget
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminShell>
  );
}
