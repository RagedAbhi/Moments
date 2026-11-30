"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useTabIndex } from "./tab-store";

/**
 * Home and Circle share one component, and the address says which one shows. Moving between them is an ordinary page
 * change that loads like every other page (no slide and no swipe between them). Only the page the address names is
 * drawn.
 */
export function TabPager({
  hearth,
  circle,
}: {
  hearth: ReactNode;
  circle: ReactNode;
}) {
  const index = useTabIndex(usePathname());
  return <div className="relative min-h-[70dvh]">{index === 1 ? circle : hearth}</div>;
}
