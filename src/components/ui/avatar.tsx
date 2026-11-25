import { avatarIndex } from "@/lib/hash";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/initials";

// Literal class names so Tailwind can see them. The index comes from a hash of the person's id.
const FILL = [
  "bg-avatar-1",
  "bg-avatar-2",
  "bg-avatar-3",
  "bg-avatar-4",
  "bg-avatar-5",
  "bg-avatar-6",
] as const;
const SIZE = {
  20: "size-5 text-[9px]",
  28: "size-7 text-xs",
  32: "size-8 text-xs",
  36: "size-9 text-sm",
  48: "size-12 text-base",
  64: "size-16 text-h3",
  96: "size-24 text-h1",
} as const;

export type Person = { id: string; displayName: string };

/** A circle with up to two initials. The color is the same for the same person everywhere. */
export function Avatar({
  id,
  displayName,
  size = 36,
  labelled = true,
  className,
}: Person & {
  size?: 20 | 28 | 32 | 36 | 48 | 64 | 96;
  labelled?: boolean;
  className?: string;
}) {
  return (
    <span
      role={labelled ? "img" : undefined}
      aria-label={labelled ? displayName : undefined}
      aria-hidden={labelled ? undefined : true}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-avatar-text",
        FILL[avatarIndex(id) - 1],
        SIZE[size],
        className,
      )}
    >
      {initials(displayName)}
    </span>
  );
}

/** Up to four circles, then `+N` for the rest. The people are named for screen readers once, in a list label. */
export function AvatarStack({
  people,
  size = 28,
  max = 4,
}: {
  people: Person[];
  size?: 20 | 28 | 32 | 36 | 48 | 64 | 96;
  max?: number;
}) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span
      className="inline-flex items-center"
      role="group"
      aria-label={people.map((p) => p.displayName).join(", ")}
    >
      {shown.map((person, index) => (
        <Avatar
          key={person.id}
          {...person}
          size={size}
          labelled={false}
          className={cn("ring-2 ring-card", index > 0 && "-ml-2")}
        />
      ))}
      {extra > 0 ? (
        <span
          className={cn(
            "-ml-2 inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-card font-semibold text-muted ring-2 ring-card",
            SIZE[size],
          )}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}
