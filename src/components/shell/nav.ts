import {
  BellIcon,
  ClockIcon,
  HomeIcon,
  PlusIcon,
  SettingsIcon,
  UsersIcon,
  type IconComponent,
} from "@/components/ui/icons";

export type NavItem = {
  label: string;
  href: string;
  icon: IconComponent;
  /** Only destinations that exist are shown. Turning a feature on is a one line change here. */
  enabled: boolean;
  /** Drawn as an accent filled circle in the middle of the tab bar (Pin a Moment). */
  primary?: boolean;
};

/** Every destination in tab bar order. Features not built yet stay `enabled: false` and do not show. */
export const NAV: NavItem[] = [
  { label: "Hearth", href: "/", icon: HomeIcon, enabled: true },
  { label: "Lifeline", href: "/lifeline", icon: ClockIcon, enabled: false },
  {
    label: "Pin a Moment",
    href: "/pin",
    icon: PlusIcon,
    enabled: false,
    primary: true,
  },
  { label: "Circle", href: "/circle", icon: UsersIcon, enabled: true },
  {
    label: "Notifications",
    href: "/notifications",
    icon: BellIcon,
    enabled: false,
  },
  { label: "Settings", href: "/settings", icon: SettingsIcon, enabled: true },
];

/** Counts shown on nav items, by href. A missing href means no count. */
export type NavBadges = Record<string, number>;

/** AC-4 (spec 0005). Hidden at 0, `9+` above 9. */
export function badgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/** The link's accessible name with its count, for example "Circle, 3 requests waiting". */
export function navLabel(label: string, count: number): string {
  if (count <= 0) return label;
  return `${label}, ${count} ${count === 1 ? "request" : "requests"} waiting`;
}
