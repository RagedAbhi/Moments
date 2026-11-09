import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { NavLinks } from "@/components/shell/nav-links";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { DateField, Field, TextArea } from "@/components/ui/field";
import { MomentCard } from "@/components/ui/moment-card";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import { PickerField } from "@/components/ui/picker-field";
import { ProgressBar } from "@/components/ui/progress-bar";
import { MomentCardSkeleton } from "@/components/ui/skeleton";
import { TextLink } from "@/components/ui/text-link";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Wordmark } from "@/components/ui/wordmark";
import { verifySession } from "@/lib/session";
import { DateDemo } from "./date-demo";
import { OverlayDemo } from "./overlay-demo";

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
  await verifySession();
  return (
    <PageContainer width="wide" className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-display">Styleguide</h1>
        <p className="text-muted">
          Every token and part of the Moments design system, in both themes.
          Dark is on the left, light on the right.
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
          a sheet.
        </p>
        <OverlayDemo />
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

      <Block title="Type">
        <p className="font-serif text-display">Display</p>
        <p className="font-serif text-h1 font-semibold">Heading one</p>
        <h2>Heading two</h2>
        <h3>Heading three</h3>
        <p>
          Body text is 1rem with generous line height, easy to read for everyone
          in the family.
        </p>
        <p className="text-sm text-muted">Small text, for hints and details.</p>
        <p className="text-xs text-muted">
          Caption, the smallest size allowed.
        </p>
      </Block>

      <Block title="Buttons">
        <div className="flex flex-wrap gap-3">
          <Button>Primary</Button>
          <Button variant="quiet">Quiet</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button disabled>Disabled</Button>
          <Button busy>Saving…</Button>
          <Button variant="quiet" disabled>
            Disabled
          </Button>
          <Button variant="quiet" iconOnly aria-label="Add">
            +
          </Button>
        </div>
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
        <PickerField
          legend="Companions"
          name={`sg-${theme}-people`}
          options={PEOPLE.slice(0, 4)}
          defaultSelected={["u1"]}
          hint="Who was there?"
        />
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
          <Avatar {...PEOPLE[0]} size={28} />
          <Avatar {...PEOPLE[1]} size={36} />
          <Avatar {...PEOPLE[2]} size={48} />
          <Avatar id="u7" displayName="🙂🙂" size={36} />
        </div>
        <AvatarStack people={PEOPLE} />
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

      <Block title="Moment cards">
        <MomentCard
          id="m1"
          title="Nani's seventieth birthday, the whole family under one roof"
          eventDate="2026-08-14"
          place="Pune"
          story="Everyone came, even the cousins from abroad. We cut the cake twice because the first one disappeared before the candles were lit."
          photoUrl="/styleguide-sample.svg"
          photoCount={5}
          companions={PEOPLE}
          href="/styleguide"
        />
        <MomentCard
          id="m2"
          title="First day of school"
          eventDate="2026-06-02"
          photoCount={0}
          companions={[]}
          href="/styleguide"
        />
        <MomentCardSkeleton />
      </Block>

      <Block title="Feedback">
        <EmptyState
          title="No Moments yet"
          action={<Button>New Moment</Button>}
        >
          Share the first one and it will show up here.
        </EmptyState>
        <ProgressBar fileName="IMG_2041.jpg" percent={64} />
        <ProgressBar
          fileName="IMG_2042.jpg"
          percent={0}
          error="Upload failed. Check your connection."
          retry={<Button variant="quiet">Retry</Button>}
        />
      </Block>

      <Block title="Navigation">
        <p className="text-sm text-muted">
          The full tab bar, with every destination switched on.
        </p>
        <Card className="p-0 sm:p-0">
          <NavLinks variant="tab" preview />
        </Card>
      </Block>
    </div>
  );
}
