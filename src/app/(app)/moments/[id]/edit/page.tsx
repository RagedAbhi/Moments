import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NewMoment } from "@/components/moments/new-moment";
import type { Chosen } from "@/components/moments/people-picker";
import type { PhotoTile } from "@/components/moments/use-photo-uploads";
import { HideChrome } from "@/components/shell/hide-chrome";
import { PageContainer } from "@/components/shell/page-container";
import { PageLoader } from "@/components/ui/page-loader";
import { isDataError } from "@/lib/data/errors";
import { listFriends } from "@/lib/data/friends";
import { getEditableMoment } from "@/lib/data/moments";
import { repairPendingTags } from "@/lib/data/tags";
import { makeReservation } from "@/lib/reservation";
import { verifySession } from "@/lib/session";
import { signedPhotoUrl } from "@/lib/storage";

export const metadata: Metadata = { title: "Edit Moment" };

export default function EditMomentPage(props: PageProps<"/moments/[id]/edit">) {
  return (
    <Suspense
      fallback={
        <>
          <HideChrome />
          <PageLoader />
        </>
      }
    >
      <PageContainer width="wide" className="flex flex-col gap-6">
        <EditMomentContent params={props.params} />
      </PageContainer>
    </Suspense>
  );
}

async function EditMomentContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await verifySession();
  const { id } = await params;

  // Settle any pending tag a failed update left behind before populating the picker.
  await repairPendingTags(viewer.id);

  let moment;
  try {
    moment = await getEditableMoment(viewer.id, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }

  const [friends, photos] = await Promise.all([
    listFriends(viewer.id).then((list) =>
      list.map(({ id: friendId, displayName, username }) => ({
        id: friendId,
        displayName,
        username,
      })),
    ),
    Promise.all(
      moment.keepsakes.map(async (k, i): Promise<PhotoTile> => {
        const [previewUrl, stripUrl] = await Promise.all([
          signedPhotoUrl(k.key).catch(() => undefined),
          signedPhotoUrl(k.thumbKey).catch(() => undefined),
        ]);
        return {
          uid: k.id,
          name: `Photo ${i + 1}`,
          status: "ready",
          percent: 100,
          previewUrl: previewUrl ?? stripUrl,
          stripUrl: stripUrl ?? previewUrl,
          width: k.width,
          height: k.height,
          bytes: k.bytes,
          key: k.key,
          thumbKey: k.thumbKey,
        };
      }),
    ),
  ]);

  const people: Chosen[] = [
    ...moment.companions
      .filter((c) => c.id !== viewer.id)
      .map((c) => ({ id: c.id, displayName: c.displayName, pending: false })),
    ...moment.pendingPeople.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      pending: true,
    })),
  ];

  const token = makeReservation(viewer.id, moment.id);

  return (
    <NewMoment
      momentId={moment.id}
      token={token}
      me={{ id: viewer.id, displayName: viewer.displayName }}
      friends={friends}
      initial={{
        title: moment.title,
        story: moment.story,
        eventDate: moment.eventDate,
        place: moment.place,
        people,
        photos,
        pendingInviteCount: moment.pendingInviteCount,
      }}
    />
  );
}
