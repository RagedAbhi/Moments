import { PageLoader } from "@/components/ui/page-loader";
import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/shell/page-motion";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HideChrome } from "@/components/shell/hide-chrome";
import { BackButton } from "@/components/post/back-button";
import { MomentTabs } from "@/components/post/moment-tabs";
import { EchoesSection } from "@/components/echoes/echoes-section";
import { DeleteMoment } from "@/components/moments/delete-moment";
import { MomentPost } from "@/components/post/moment-post";
import { UrlToast } from "@/components/moments/url-toast";
import { PageContainer } from "@/components/shell/page-container";
import { Avatar } from "@/components/ui/avatar";
import { buttonClass } from "@/components/ui/button";
import { EditIcon } from "@/components/ui/icons";
import type { EchoAccess } from "@/lib/data/echoes";
import { isDataError } from "@/lib/data/errors";
import { describePosts } from "@/lib/data/feed";
import { getMoment } from "@/lib/data/moments";
import { repairPendingTags } from "@/lib/data/tags";
import { toFeedPosts } from "@/lib/hearth";
import { MESSAGES } from "@/lib/messages";
import { momentLabel } from "@/lib/moment-label";
import { verifySession } from "@/lib/session";

export const metadata: Metadata = { title: "Moment" };

export default function MomentPage(props: PageProps<"/moments/[id]">) {
  return (
    <Suspense fallback={<PageLoader />}>
      <Reveal>
        <Moment {...props} />
      </Reveal>
    </Suspense>
  );
}

async function Moment({ params, searchParams }: PageProps<"/moments/[id]">) {
  const viewer = await verifySession();
  const { id } = await params;
  const { shared, edited } = await searchParams;

  // The author opening a Moment also settles any pending tag a failed update left behind (spec 0006).
  await repairPendingTags(viewer.id);

  // A missing id, a stranger and a former friend who was never a Companion all land on the same page.
  let moment;
  try {
    moment = await getMoment(viewer.id, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }

  // One post for the page: the same shape as the feed (spec 0010 AC-16). The relation and the Echo cap come from
  // describePosts, so the page does not repeat the reads the access checks make. Photos are signed only now.
  const [data] = await describePosts(viewer.id, [moment]);
  const [post] = await toFeedPosts(viewer.id, [data]);
  const access: EchoAccess =
    data.relation === "reader"
      ? "reader_only"
      : data.relation === "former_friend"
        ? "not_friend_of_author"
        : data.echoFull
          ? "full"
          : "can_add";
  const authorName = post.author.displayName;
  const me = {
    id: viewer.id,
    displayName: viewer.displayName,
    username: viewer.username,
  };

  return (
    <PageContainer
      width="feed"
      className="flex flex-col gap-6 max-md:min-h-[calc(100dvh-max(0.5rem,env(safe-area-inset-top)))]"
    >
      <HideChrome />
      <div className="flex items-center justify-between">
        <BackButton />
        {moment.authorId === viewer.id ? (
          <div className="flex items-center gap-1">
            <Link
              href={`/moments/${moment.id}/edit`}
              transitionTypes={["nav-forward"]}
              aria-label="Edit this Moment"
              className={buttonClass("ghost", true)}
            >
              <EditIcon className="size-5" />
            </Link>
            <DeleteMoment
              id={moment.id}
              title={momentLabel(moment.title, moment.eventDate)}
            />
          </div>
        ) : null}
      </div>
      {shared === "1" ? <UrlToast message={MESSAGES.momentShared} /> : null}
      {edited === "1" ? <UrlToast message={MESSAGES.momentUpdated} /> : null}

      <MomentPost post={post} viewer={me}>
        <MomentTabs
          echoCount={moment.echoes.length}
          companionCount={moment.companions.length}
          echoes={
            <EchoesSection
              momentId={moment.id}
              momentAuthorId={moment.authorId}
              authorName={authorName}
              echoes={moment.echoes}
              viewerId={viewer.id}
              viewerName={viewer.displayName}
              access={access}
            />
          }
          companions={
            <section
              aria-labelledby="who-heading"
              className="flex flex-col gap-2"
            >
              <h2 id="who-heading" className="sr-only">
                Who was there
              </h2>
              <ul className="flex flex-col">
                {moment.companions.map((person) => (
                  <li
                    key={person.id}
                    className="flex min-h-14 items-center gap-3"
                  >
                    <Avatar {...person} size={36} labelled={false} />
                    <span className="font-medium">
                      {person.id === viewer.id ? "You" : person.displayName}
                    </span>
                  </li>
                ))}
              </ul>
              {moment.pendingPeople.length > 0 ? (
                <p className="text-sm text-muted">
                  Waiting to join:{" "}
                  {moment.pendingPeople
                    .map((person) => person.displayName)
                    .join(", ")}
                </p>
              ) : null}
            </section>
          }
        />
      </MomentPost>
    </PageContainer>
  );
}
