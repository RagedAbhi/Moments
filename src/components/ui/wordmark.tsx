import { cn } from "@/lib/cn";
import { CameraIcon } from "./icons";

/** The camera mark next to the word Moments in Lora (spec 0018 AC-4). There is no logo file. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-serif text-2xl font-semibold tracking-tight",
        className,
      )}
    >
      <CameraIcon className="size-6 text-accent" />
      Moments<span className="glow-accent-text text-accent">.</span>
    </span>
  );
}
