import {
  HomeIcon,
  LifelineIcon,
  PlusIcon,
  UserIcon,
  UsersIcon,
  type IconComponent,
} from "@/components/ui/icons";

export type NavItem = {
  label: string;
  href: string;
  icon: IconComponent;
  /** Only destinations that exist are shown. Turning a feature on is a one line change here. */
  enabled: boolean;
  /** Drawn as an accent filled circle in the middle of the tab bar (New Moment). The top bar shows it as the New Moment button on the right. */
  primary?: boolean;
  /** Phone tab bar only. On wide screens your picture in the top bar opens it instead. */
  tabOnly?: boolean;
};

/**
 * Design test (album look): five places in tab bar order, Hearth, Lifeline, New Moment, Circle and You. Notifications
 * stay the bell in the top bar. On wide screens You is the picture at the top right (`ProfileSlot`).
 */
export const NAV: NavItem[] = [
  { label: "Hearth", href: "/", icon: HomeIcon, enabled: true },
  { label: "Lifeline", href: "/lifeline", icon: LifelineIcon, enabled: true },
  {
    label: "New Moment",
    href: "/new",
    icon: PlusIcon,
    enabled: true,
    primary: true,
  },
  { label: "Circle", href: "/circle", icon: UsersIcon, enabled: true },
  {
    label: "You",
    href: "/profile",
    icon: UserIcon,
    enabled: true,
    tabOnly: true,
  },
];

/** Counts shown on nav items, by href. A missing href means no count. */
export type NavBadges = Record<string, number>;

/** AC-4 (spec 0005). Hidden at 0, `9+` above 9. */
export function badgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/** The destinations that carry a count. Each one's wording is in `navLabel`. */
export const BADGED_HREFS: readonly string[] = ["/circle", "/notifications"];

/**
 * The link's accessible name with its real count (even past 9), for example "Circle, 3 requests waiting"
 * or "Notifications, 3 unread". A label that is not Notifications reads as a request count.
 */
export function navLabel(label: string, count: number): string {
  if (count <= 0) return label;
  if (label === "Notifications") return `${label}, ${count} unread`;
  return `${label}, ${count} ${count === 1 ? "request" : "requests"} waiting`;
}
