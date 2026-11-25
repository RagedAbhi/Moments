import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { ChevronRightIcon } from "@/components/ui/icons";
import { ROW_NAME, ROW_SUB } from "./small-buttons";

/** One person in your Circle: avatar, name, @username and a chevron. The whole row opens their profile. */
export function FriendRow({
  friend,
}: {
  friend: { id: string; displayName: string; username: string };
}) {
  return (
    <li>
      <Link
        href={`/people/${friend.id}`}
        transitionTypes={["nav-forward"]}
        className="press flex min-h-14 items-center gap-3 py-2.5 transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:text-accent"
      >
        <Avatar
          id={friend.id}
          displayName={friend.displayName}
          size={32}
          labelled={false}
        />
        <span className="min-w-0 flex-1">
          <span className={ROW_NAME}>{friend.displayName}</span>
          <span className={ROW_SUB}>@{friend.username}</span>
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-muted" />
      </Link>
    </li>
  );
}
