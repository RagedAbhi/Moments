import Link from "next/link";
import type { ActivityLine } from "@/lib/data/admin-activity";
import { deviceName, ist } from "./admin-labels";

// Plain activity lines: who, what, when in Indian time, and from which device. `showWho` is for the home feed;
// on a person's own page the name is the page title, so each line starts with the action.
export function ActivityList({
  lines,
  showWho,
  empty,
}: {
  lines: ActivityLine[];
  showWho?: boolean;
  empty: string;
}) {
  if (lines.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-control border border-border bg-card">
      {lines.map((line) => {
        const sentence = showWho ? (
          <>
            {line.who ? (
              <Link
                href={`/admin/people/${line.who.id}`}
                className="font-semibold underline"
              >
                @{line.who.name}
              </Link>
            ) : (
              <span className="font-semibold">Someone</span>
            )}{" "}
            {line.text}
          </>
        ) : (
          <span className="first-letter:uppercase">{line.text}</span>
        );
        return (
          <li
            key={line.key}
            className="flex flex-col gap-0.5 px-4 py-3 text-sm"
          >
            <span className={line.tone === "bad" ? "text-danger" : undefined}>
              {sentence}
            </span>
            <span className="text-muted">
              {ist(line.at)}
              {line.userAgent ? ` · ${deviceName(line.userAgent)}` : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
