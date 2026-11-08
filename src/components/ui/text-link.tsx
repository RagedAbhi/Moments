import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A link in the accent color. Inside a sentence it stays inline. On its own line, pass `standalone`
 * so the tap target is 44px tall.
 */
export function TextLink({
  href,
  children,
  standalone = false,
  className,
}: {
  href: string;
  children: ReactNode;
  standalone?: boolean;
  className?: string;
}) {
  const style = cn(
    "font-medium text-accent underline underline-offset-4 transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:text-accent-hover",
    standalone && "inline-flex min-h-11 items-center",
    className,
  );
  return href.startsWith("/") ? (
    <Link href={href} className={style}>
      {children}
    </Link>
  ) : (
    <a href={href} className={style}>
      {children}
    </a>
  );
}
