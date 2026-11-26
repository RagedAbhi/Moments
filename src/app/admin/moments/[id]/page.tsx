import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { utc } from "@/components/admin/admin-labels";
import {
  DeleteItemForm,
  RestoreItemForm,
} from "@/components/admin/item-actions";
import {
  DeletedBannerView,
  EchoBlocks,
  Facts,
  History,
  PersonLink,
  PhotoGrid,
  StatusBadge,
} from "@/components/admin/item-views";
import { verifyAdmin } from "@/lib/admin-session";
import { getMomentDetail, type MomentDetail } from "@/lib/data/admin-console";
import { LegalHoldBlock } from "@/components/admin/legal-hold-block";
import { isDataError } from "@/lib/data/errors";
import { holdsFor, openRequestChoices } from "@/lib/data/legal-holds";

// Spec 0024 AC-7, AC-9, AC-10 to AC-12. One Moment, live or deleted, on its own address.
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const actor = await verifyAdmin();
  const { id } = await params;
  let moment: MomentDetail;
  try {
    moment = await getMomentDetail(actor, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }
  const [holds, requests] = await Promise.all([holdsFor(actor, "moment", moment.id), moment.banner ? openRequestChoices(actor) : []]);

  return (
    <AdminShell current="moments" width="feed">
      <header className="flex flex-col gap-2">
        <Link href="/admin/moments" className="text-sm text-muted underline">
          Back to Moments
        </Link>
        <h1 className="break-words text-h1">
          {moment.title || "Untitled Moment"}
        </h1>
        <StatusBadge
          deleted={Boolean(moment.banner)}
          daysLeft={moment.banner?.daysLeft}
        />
      </header>

      {moment.banner ? <DeletedBannerView banner={moment.banner} /> : null}

      <Facts
        items={[
          ["Author", <PersonLink key="a" person={moment.author} />],
          ["Made", utc(moment.madeAt)],
          ["Event date", moment.eventDate],
          ["Place", moment.place ?? "None"],
          [
            "Shared with",
            moment.companions.length ? (
              <span key="c" className="flex flex-col">
                {moment.companions.map((c) => (
                  <PersonLink key={c.id} person={c} />
                ))}
              </span>
            ) : (
              "Nobody"
            ),
          ],
          [
            "Waiting to join",
            `${moment.pendingTags} tagged, ${moment.pendingInvites} invited`,
          ],
          ["Likes", String(moment.likes)],
          ["Id", <code key="i">{moment.id}</code>],
        ]}
      />

      {moment.story ? (
        <section aria-labelledby="story" className="flex flex-col gap-2">
          <h2 id="story" className="text-lg font-semibold">
            Story
          </h2>
          <p className="whitespace-pre-wrap break-words">{moment.story}</p>
        </section>
      ) : null}

      {moment.photos.length > 0 ? (
        <section aria-labelledby="photos" className="flex flex-col gap-2">
          <h2 id="photos" className="text-lg font-semibold">
            Photos
          </h2>
          <PhotoGrid photos={moment.photos} />
        </section>
      ) : null}

      <section aria-labelledby="echoes" className="flex flex-col gap-2">
        <h2 id="echoes" className="text-lg font-semibold">
          Echoes
        </h2>
        <EchoBlocks echoes={moment.echoes} />
        {moment.removedEchoes.length > 0 ? (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">
              Echoes deleted on their own before this Moment:
            </span>
            {moment.removedEchoes.map((echo) => (
              <Link
                key={echo.archiveId}
                href={`/admin/echoes/${echo.echoId}`}
                className="underline"
              >
                {echo.snippet || "(no text)"} · deleted {utc(echo.deletedAt)}
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      {moment.banner || holds.length > 0 ? (
        <LegalHoldBlock kind="moment" pageId={moment.id} target={moment.id} holds={holds} requests={requests} deleted={Boolean(moment.banner)} />
      ) : null}

      {moment.banner ? (
        <RestoreItemForm
          kind="moment"
          id={moment.id}
          archiveId={moment.banner.archiveId}
        />
      ) : (
        <DeleteItemForm kind="moment" id={moment.id} />
      )}

      <History
        rows={moment.history}
        logHref={`/admin/audit?item=${moment.id}`}
      />
    </AdminShell>
  );
}

export default function MomentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}
