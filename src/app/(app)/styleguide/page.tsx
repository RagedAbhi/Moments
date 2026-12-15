import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { NavLinks } from "@/components/shell/nav-links";
import { TopBar } from "@/components/shell/top-bar";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DateField, Field, TextArea } from "@/components/ui/field";
import { OnThisDayTile } from "@/components/post/on-this-day";
import { PostMenu } from "@/components/post/post-menu";
import { WordsTile } from "@/components/ui/words-tile";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import { PageLoader } from "@/components/ui/page-loader";
import { TextLink } from "@/components/ui/text-link";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import {
  AlertIcon,
  ArrowLeftIcon,
  BellIcon,
  CalendarIcon,
  CameraIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  EditIcon,
  EyeIcon,
  HeartIcon,
  HomeIcon,
  ImageIcon,
  LinkIcon,
  LockIcon,
  LogoutIcon,
  MailIcon,
  MoonIcon,
  MoreIcon,
  PhoneIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
  UserIcon,
  UsersIcon,
  type IconComponent,
} from "@/components/ui/icons";
import { Wordmark } from "@/components/ui/wordmark";
import { verifySession } from "@/lib/session";
import { DateDemo } from "./date-demo";
import { MenuDemo } from "./menu-demo";
import { OverlayDemo } from "./overlay-demo";

const ICONS: Array<[string, IconComponent]> = [
  ["camera", CameraIcon],
  ["home", HomeIcon],
  ["circle", UsersIcon],
  ["plus", PlusIcon],
  ["back", ArrowLeftIcon],
  ["chevron", ChevronRightIcon],
  ["close", CloseIcon],
  ["check", CheckIcon],
  ["heart", HeartIcon],
  ["bell", BellIcon],
  ["search", SearchIcon],
  ["user", UserIcon],
  ["settings", SettingsIcon],
  ["mail", MailIcon],
  ["lock", LockIcon],
  ["eye", EyeIcon],
  ["calendar", CalendarIcon],
  ["pin", PinIcon],
  ["image", ImageIcon],
  ["send", SendIcon],
  ["link", LinkIcon],
  ["sun", SunIcon],
  ["moon", MoonIcon],
  ["shield", ShieldIcon],
  ["phone", PhoneIcon],
  ["edit", EditIcon],
  ["logout", LogoutIcon],
  ["more", MoreIcon],
  ["clock", ClockIcon],
  ["alert", AlertIcon],
];

export const metadata: Metadata = {
  title: "Styleguide",
  robots: { index: false, follow: false },
};

export default function StyleguidePage() {
  return (
    <Suspense fallback={null}>
      <Styleguide />
    </Suspense>
  );
}

async function Styleguide() {
  const user = await verifySession();
  return (
    <PageContainer width="wide" className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-display">Styleguide</h1>
        <p className="text-muted">
          Every token and part of the Moments design system, in both themes (the
          Amber glow look). Dark is on the left, light on the right.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <span className="text-sm text-muted">Page theme</span>
          <ThemeToggle />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Pane theme="dark" />
        <Pane theme="light" />
      </div>

      <section className="flex flex-col gap-3">
        <h2>Overlays</h2>
        <p className="text-muted">
          These follow the page theme above. On a phone the dialog slides up as
          a sheet. New Moment and Search open as full sheets over the page you
          were on (the Sheet part, an intercepted route), so try them from the
          tab bar rather than here.
        </p>
        <OverlayDemo />
        <MenuDemo />
      </section>

      <section className="flex flex-col gap-3">
        <h2>Top bar</h2>
        <p className="text-muted">
          The desktop bar from 768px wide, with every destination switched on.
          It is a frosted bar over the page glow, and the account menu opens
          from the avatar. On a phone the places move to the tab bar (see
          Navigation).
        </p>
        <div className="rounded-lg border border-border [&_header]:static">
          <TopBar previewNav user={Promise.resolve(user)} />
        </div>
      </section>
    </PageContainer>
  );
}

const SWATCHES = [
  "background",
  "card",
  "raised",
  "foreground",
  "muted",
  "border",
  "border-strong",
  "accent",
  "accent-soft",
  "accent-hover",
  "danger",
  "success",
  "avatar-1",
  "avatar-2",
  "avatar-3",
  "avatar-4",
  "avatar-5",
  "avatar-6",
];

const PEOPLE = [
  { id: "u1", displayName: "Maya Rao" },
  { id: "u2", displayName: "Dev Khadanga" },
  { id: "u3", displayName: "Nani" },
  { id: "u4", displayName: "Ishaan" },
  { id: "u5", displayName: "Ananya Iyer" },
  { id: "u6", displayName: "Kabir" },
];

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** One full copy of the kit, forced into a theme so both can be seen at once. */
function Pane({ theme }: { theme: "dark" | "light" }) {
  return (
    <div
      data-theme={theme}
      className="flex min-w-0 flex-col gap-8 rounded-lg border border-border bg-background p-4 text-foreground sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <Wordmark />
        <span className="text-sm text-muted">
          {theme === "dark" ? "Dark" : "Light"}
        </span>
      </div>

      <Block title="Color">
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {SWATCHES.map((name) => (
            <li key={name} className="flex flex-col gap-1 text-xs">
              <span
                className="h-10 rounded-sm border border-border"
                style={{ background: `var(--${name})` }}
              />
              <span className="truncate text-muted">{name}</span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Elevation">
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-lg border border-border bg-card p-4">
            Flat
          </div>
          <div className="rounded-lg border border-border bg-card p-4 shadow-elevation-1">
            One
          </div>
          <div className="rounded-lg border border-border bg-card p-4 shadow-elevation-2">
            Two
          </div>
        </div>
      </Block>

      <Block title="Type">
        <p className="font-serif text-display">Display</p>
        <p className="font-serif text-h1 font-medium">Heading one</p>
        <h2>Heading two</h2>
        <h3>Heading three</h3>
        <p>
          Body text is 1rem with generous line height, easy to read for everyone
          in the family.
        </p>
        <p className="text-sm text-muted">Small text, for hints and details.</p>
        <p className="text-meta text-muted">Meta text, for dates and places.</p>
        <p className="text-xs text-muted">
          Caption, the smallest size allowed.
        </p>
      </Block>

      <Block title="Buttons">
        <div className="flex flex-wrap gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="quiet">Quiet</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button disabled>Disabled</Button>
          <Button busy>Saving…</Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
          <Button variant="secondary" iconOnly aria-label="Add">
            +
          </Button>
        </div>
      </Block>

      <Block title="Icons">
        <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6">
          {ICONS.map(([name, Icon]) => (
            <li
              key={name}
              className="flex flex-col items-center gap-1 text-xs text-muted"
            >
              <Icon className="size-6 text-foreground" />
              {name}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Fields">
        <Field
          label="Username"
          name={`sg-${theme}-user`}
          hint="Friends find you by this."
          defaultValue="maya_rao"
        />
        <Field
          label="Password"
          name={`sg-${theme}-pass`}
          type="password"
          error="Use at least 8 characters."
          defaultValue="short"
        />
        <Field
          label="Disabled"
          name={`sg-${theme}-off`}
          disabled
          defaultValue="Can't change this"
        />
        <TextArea
          label="Story"
          name={`sg-${theme}-story`}
          hint="Optional. Tell it the way you would out loud."
        />
        <DateField
          label="When was it?"
          name={`sg-${theme}-date`}
          defaultValue="2026-08-14"
        />
        <DateDemo />
      </Block>

      <Block title="Soft fields and photo drop zone">
        <Field
          variant="soft"
          label="Title, optional"
          name={`sg-${theme}-soft`}
          defaultValue="Nani's birthday"
        />
        <Field
          variant="soft"
          label="Place, optional"
          name={`sg-${theme}-soft-err`}
          error="Use 120 characters or fewer."
          defaultValue="Somewhere very long"
        />
        <Field
          variant="soft"
          label="Disabled"
          name={`sg-${theme}-soft-off`}
          disabled
          defaultValue="Locked while sharing"
        />
        <TextArea
          variant="soft"
          label="Caption"
          name={`sg-${theme}-soft-text`}
          hint="4995 characters left"
        />
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong p-6 text-center">
          <p className="text-sm text-muted">
            Empty: Add photos, or drop photos here. Photos are optional.
          </p>
        </div>
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-accent bg-raised p-6 text-center">
          <p className="text-sm font-medium">Dragging: Drop to add photos</p>
        </div>
      </Block>

      <Block title="Links and banners">
        <p>
          A sentence with a <TextLink href="/settings">text link</TextLink>{" "}
          inside it.
        </p>
        <Banner tone="success">Your email is confirmed.</Banner>
        <Banner tone="danger">That password is not right.</Banner>
        <Banner tone="info">Waiting for you to open the link we sent.</Banner>
      </Block>

      <Block title="People">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar {...PEOPLE[4]} size={20} />
          <Avatar {...PEOPLE[5]} size={32} />
          <Avatar {...PEOPLE[0]} size={28} />
          <Avatar {...PEOPLE[1]} size={36} />
          <Avatar {...PEOPLE[2]} size={48} />
          <Avatar {...PEOPLE[3]} size={64} />
          <Avatar id="u7" displayName="🙂🙂" size={36} />
        </div>
      </Block>

      <Block title="Photos">
        <div className="grid grid-cols-2 gap-3">
          <div className="overflow-hidden rounded-md">
            <Photo
              src="/styleguide-sample.svg"
              alt="A sample photo, cropped"
              seed="sample"
            />
          </div>
          <div className="overflow-hidden rounded-md">
            <Photo
              src="/does-not-exist.jpg"
              alt="A photo that failed to load"
              seed="broken"
            />
          </div>
        </div>
        <div className="overflow-hidden rounded-md">
          <Photo
            src="/styleguide-sample.svg"
            alt="A sample photo, whole"
            seed="sample"
            fit="whole"
          />
        </div>
        <div className="grid grid-cols-6 gap-1">
          {["a", "b", "c", "d", "e", "f"].map((seed) => (
            <PhotoPlaceholder
              key={seed}
              seed={seed}
              className="aspect-square rounded-sm"
            />
          ))}
        </div>
      </Block>

      <Block title="Hearth card parts">
        <div className="flex items-center gap-3">
          <Avatar id="u1" displayName="Ana Ames" size={36} labelled={false} />
          <div className="min-w-0 flex-1">
            <p className="truncate">
              <span className="font-semibold">Ana Ames</span>
              <span className="text-sm text-muted"> with you and Maya</span>
            </p>
            <p className="truncate text-sm text-muted">14 August 2026 · Pune</p>
          </div>
          <PostMenu
            id="m1"
            title="Nani's birthday"
            href="/styleguide"
            isAuthor={false}
          />
        </div>
        <div className="bg-background py-2">
          <h2 className="text-h3 text-muted">Yesterday</h2>
        </div>
        <ul className="flex gap-3 overflow-x-auto">
          <OnThisDayTile
            tile={{
              id: "t1",
              title: "Nani's birthday",
              eventDate: "2024-06-15",
              year: "2024",
              photoUrl: "/styleguide-sample.svg",
            }}
          />
          <OnThisDayTile
            tile={{
              id: "t2",
              title: "First day of school, a very long title",
              eventDate: "2019-09-02",
              year: "2019",
              photoUrl: null,
            }}
          />
        </ul>
      </Block>

      <Block title="Feedback">
        <EmptyState title="No Moments yet" action={<Button>New Moment</Button>}>
          Share the first one and it will show up here.
        </EmptyState>
        <p className="text-sm text-muted">
          The page loader, shown while a page is being prepared. It waits a
          moment before it fades in, so a quick page shows nothing.
        </p>
        <PageLoader className="min-h-24" />
      </Block>

      <Block title="Amber glow">
        <p className="text-sm text-muted">
          The page itself has a warm halo at the top and an ember near the tab
          bar. These are the parts that carry it.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <span className="glow-text font-serif text-h3">Glow text</span>
          <span className="glow-accent-text font-serif text-h3 text-accent">
            Accent text
          </span>
          <HeartIcon className="glow-icon size-6 text-accent" />
          <span className="glow-ring size-3 rounded-full border-2 border-accent bg-background" />
          <span className="glow-dot size-2 rounded-full bg-accent" />
          <span className="plus-glow inline-flex size-11 items-center justify-center rounded-full bg-foreground text-background">
            <PlusIcon className="size-5" />
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="glass rounded-lg p-4">Glass</div>
          <div className="glass-strong rounded-lg p-4">Glass strong</div>
          <div className="tabbar-glow rounded-full bg-card p-4 text-center">
            Tab bar glow
          </div>
          <div className="photo-glow overflow-hidden rounded-photo">
            <Photo
              src="/styleguide-sample.svg"
              alt="A sample photo with glow"
              seed="glow"
            />
          </div>
        </div>
      </Block>

      <Block title="Words tile">
        <div className="flex items-center gap-3">
          <span className="thumb-glow size-14 overflow-hidden rounded-photo">
            <WordsTile className="text-lg" />
          </span>
          <p className="text-sm text-muted">
            A Moment with only words, where a photo would sit.
          </p>
        </div>
      </Block>

      <Block title="Journal timeline">
        <h3 className="glow-accent-text font-serif text-[2.125rem] font-semibold leading-none tracking-tight text-accent">
          2026
        </h3>
        <div className="relative">
          <span
            aria-hidden
            className="timeline-line absolute bottom-8 left-[49.25px] top-3 w-[1.5px] rounded-full"
          />
          <p className="flex items-center py-2">
            <span aria-hidden className="w-10 shrink-0" />
            <span aria-hidden className="flex w-5 shrink-0 justify-center">
              <span className="glow-ring size-2.75 rounded-full border-2 border-accent bg-background" />
            </span>
            <span className="glow-accent-text pl-3 font-sans text-label font-semibold uppercase text-accent">
              August
            </span>
          </p>
          <div className="flex items-center py-2.5">
            <span className="flex w-10 shrink-0 flex-col items-center">
              <span className="font-serif text-lg font-semibold leading-none">
                14
              </span>
              <span className="mt-0.5 text-label tracking-normal text-muted">
                Fri
              </span>
            </span>
            <span aria-hidden className="flex w-5 shrink-0 justify-center">
              <span className="glow-dot size-2 rounded-full bg-accent" />
            </span>
            <span className="ml-3 flex min-w-0 flex-1 items-center gap-3.5">
              <span className="thumb-glow relative size-14 shrink-0 overflow-hidden rounded-photo bg-raised">
                <Photo
                  src="/styleguide-sample.svg"
                  alt=""
                  seed="journal"
                  fit="fill"
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate font-serif text-lead font-semibold">
                  Nani&apos;s birthday
                </span>
                <span className="truncate text-xs text-muted">
                  Pune · with Maya, Nani
                </span>
              </span>
            </span>
          </div>
        </div>
      </Block>

      <Block title="Navigation">
        <p className="text-sm text-muted">
          The phone tab bar: Home, Journal, New Moment (the raised middle tab),
          Circle and You.
        </p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <div className="min-w-[22rem]">
            <NavLinks variant="tab" preview />
          </div>
        </div>
      </Block>
    </div>
  );
}
