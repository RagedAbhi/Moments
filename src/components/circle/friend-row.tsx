import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { ChevronRightIcon } from "@/components/ui/icons";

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
        className="press flex min-h-16 items-center gap-3 rounded-2xl px-1 py-2 transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised"
      >
        <Avatar
          id={friend.id}
          displayName={friend.displayName}
          size={48}
          labelled={false}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            {friend.displayName}
          </span>
          <span className="block truncate text-sm text-muted">
            @{friend.username}
          </span>
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-muted" />
      </Link>
    </li>
  );
}
