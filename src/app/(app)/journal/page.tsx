import type { Metadata } from "next";
import { Reveal } from "@/components/shell/page-motion";
import Link from "next/link";
import { Suspense } from "react";
import { PageContainer } from "@/components/shell/page-container";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Photo, PhotoPlaceholder } from "@/components/ui/photo";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";
import { WordsTile } from "@/components/ui/words-tile";
import { describePosts } from "@/lib/data/feed";
import { listLifeline } from "@/lib/data/moments";
import { toFeedPosts, type FeedPost } from "@/lib/hearth";
import { momentLabel } from "@/lib/moment-label";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Journal" };

// Design test (album look): your Lifeline tab. Every Moment you are in, newest first, under year and month headings.
// It reads the existing `listLifeline` (oldest first) and turns it around; no new query.

const MONTH = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  timeZone: "UTC",
});
const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});

type Row = { post: FeedPost; day: string | null; weekday: string | null };
type Group = { label: string; rows: Row[] };
type Year = { year: string; count: number; groups: Group[] };

/** `eventDate` is `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. Month only and year only Moments end up last in their group. */
function arrange(posts: FeedPost[]): Year[] {
  const years: Year[] = [];
  for (const post of posts) {
    const [y, m, d] = post.eventDate.split("-");
    let year = years.find((entry) => entry.year === y);
    if (!year) {
      year = { year: y, count: 0, groups: [] };
      years.push(year);
    }
    year.count += 1;
    const label = m
      ? MONTH.format(new Date(Date.UTC(Number(y), Number(m) - 1, 1)))
      : `Sometime in ${y}`;
    let group = year.groups.find((g) => g.label === label);
    if (!group) {
      group = { label, rows: [] };
      year.groups.push(group);
    }
    const date = d
      ? new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
      : null;
    group.rows.push({
      post,
      day: d ? String(Number(d)) : null,
      weekday: date ? WEEKDAY.format(date) : null,
    });
  }
  for (const year of years) {
    // "Sometime in" goes after the months of its year.
    year.groups.sort(
      (a, b) =>
        Number(a.label.startsWith("Sometime")) -
        Number(b.label.startsWith("Sometime")),
    );
    for (const group of year.groups)
      group.rows.sort(
        (a, b) => Number(a.day === null) - Number(b.day === null),
      );
  }
  return years;
}

export default function JournalPage() {
  return (
    <Suspense
      fallback={
        <PageContainer width="feed">
          <Skeleton className="flex flex-col gap-4">
            <SkeletonBlock className="h-8 w-24" />
            {Array.from({ length: 5 }, (_, i) => (
              <SkeletonBlock key={i} className="h-16 w-full" />
            ))}
          </Skeleton>
        </PageContainer>
      }
    >
      <Reveal>
        <Lifeline />
      </Reveal>
    </Suspense>
  );
}

async function Lifeline() {
  const viewer = await verifySession();
  const groups = await listLifeline(viewer.id, viewer.id);
  const moments = groups.flatMap((g) => g.moments).reverse();
  const posts = await toFeedPosts(
    viewer.id,
    await describePosts(viewer.id, moments),
  );
  const years = arrange(posts);

  return (
    <PageContainer width="feed" className="flex flex-col gap-8">
      <h1 className="sr-only">Journal</h1>
      {years.length === 0 ? (
        <EmptyState
          title="Your Journal is empty"
          action={
            <Link href="/new" className={buttonClass("primary")}>
              New Moment
            </Link>
          }
        >
          Every Moment you are part of shows here, in the order it happened.
        </EmptyState>
      ) : (
        years.map((year) => (
          <section key={year.year} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="glow-accent-text font-serif text-[2.125rem] font-semibold leading-none tracking-tight text-accent">
                {year.year}
              </h2>
              <span className="text-xs text-muted">
                {year.count} {year.count === 1 ? "Moment" : "Moments"}
              </span>
            </div>
            {/* A real timeline: one thin line down the year, a ring at each month and a dot at each Moment. */}
            <div className="relative">
              <span
                aria-hidden
                className="timeline-line absolute bottom-8 left-[49.25px] top-3 w-[1.5px] rounded-full"
              />
              {year.groups.map((group) => (
                <div key={group.label} className="relative">
                  <h3 className="flex items-center py-2">
                    <span aria-hidden className="w-10 shrink-0" />
                    <span
                      aria-hidden
                      className="flex w-5 shrink-0 justify-center"
                    >
                      <span className="glow-ring size-2.75 rounded-full border-2 border-accent bg-background" />
                    </span>
                    <span className="glow-accent-text pl-3 font-sans text-label font-semibold uppercase text-accent">
                      {group.label}
                    </span>
                  </h3>
                  <ol className="flex flex-col">
                    {group.rows.map(({ post, day, weekday }) => {
                      const names = post.companions.length
                        ? `with ${post.companions
                            .slice(0, 2)
                            .map((c) =>
                              c.id === viewer.id ? "you" : c.displayName,
                            )
                            .join(
                              ", ",
                            )}${post.companions.length > 2 ? ` and ${post.companions.length - 2} more` : ""}`
                        : "just you";
                      const cover = post.photos[0];
                      return (
                        <li key={post.id}>
                          <Link
                            href={post.href}
                            transitionTypes={["nav-forward"]}
                            className="press group flex items-center py-2.5"
                          >
                            <span className="flex w-10 shrink-0 flex-col items-center">
                              <span className="font-serif text-lg font-semibold leading-none">
                                {day ?? "–"}
                              </span>
                              <span className="mt-0.5 text-label tracking-normal text-muted">
                                {weekday ?? ""}
                              </span>
                            </span>
                            <span
                              aria-hidden
                              className="flex w-5 shrink-0 justify-center"
                            >
                              <span className="glow-dot size-2 rounded-full bg-accent" />
                            </span>
                            <span className="ml-3 flex min-w-0 flex-1 items-center gap-3.5">
                              <span className="thumb-glow relative size-14 shrink-0 overflow-hidden rounded-photo bg-raised">
                                {cover?.url ? (
                                  <Photo
                                    src={cover.url}
                                    alt=""
                                    seed={cover.id}
                                    fit="fill"
                                  />
                                ) : cover ? (
                                  <PhotoPlaceholder
                                    seed={cover.id}
                                    className="size-full"
                                  />
                                ) : (
                                  // Only words, no photo: a quote mark tile instead of an empty square.
                                  <WordsTile className="text-lg" />
                                )}
                              </span>
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate font-serif text-lead font-semibold transition-colors group-hover:text-accent">
                                  {momentLabel(post.title, post.eventDate)}
                                </span>
                                <span className="truncate text-xs text-muted">
                                  {post.place ? `${post.place} · ` : ""}
                                  {names}
                                </span>
                              </span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </PageContainer>
  );
}
