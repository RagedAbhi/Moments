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
  { label: "Circle", href: "/circle", icon: UsersIcon, enabled: false },
  {
    label: "Notifications",
    href: "/notifications",
    icon: BellIcon,
    enabled: false,
  },
  { label: "Settings", href: "/settings", icon: SettingsIcon, enabled: true },
];
