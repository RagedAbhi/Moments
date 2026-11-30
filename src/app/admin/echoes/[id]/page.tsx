import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { utc } from "@/components/admin/admin-labels";
import {
  DeleteItemForm,
  RestoreItemForm,
} from "@/components/admin/item-actions";
import {
  DeletedBannerView,
  Facts,
  History,
  PersonLink,
  PhotoGrid,
  StatusBadge,
} from "@/components/admin/item-views";
import { verifyAdmin } from "@/lib/admin-session";
import { getEchoDetail } from "@/lib/data/admin-console";
import { LegalHoldBlock } from "@/components/admin/legal-hold-block";
import { isDataError } from "@/lib/data/errors";
import { holdsFor, openRequestChoices } from "@/lib/data/legal-holds";

// Spec 0024 AC-8. One Echo. An Echo deleted together with its Moment goes to that Moment's page.
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const actor = await verifyAdmin();
  const { id } = await params;
  let result: Awaited<ReturnType<typeof getEchoDetail>>;
  try {
    result = await getEchoDetail(actor, id);
  } catch (error) {
    if (isDataError(error, "NOT_FOUND")) notFound();
    throw error;
  }
  if ("redirectToMoment" in result)
    redirect(`/admin/moments/${result.redirectToMoment}`);
  const echo = result.detail;
  const [holds, requests] = await Promise.all([holdsFor(actor, "echo", echo.id), echo.banner ? openRequestChoices(actor) : []]);

  return (
    <AdminShell current="echoes" width="feed">
      <header className="flex flex-col gap-2">
        <Link href="/admin/echoes" className="text-sm text-muted underline">
          Back to Echoes
        </Link>
        <h1 className="text-h1">Echo</h1>
        <StatusBadge
          deleted={Boolean(echo.banner)}
          daysLeft={echo.banner?.daysLeft}
        />
      </header>

      {echo.banner ? <DeletedBannerView banner={echo.banner} /> : null}

      <p className="whitespace-pre-wrap break-words">{echo.text}</p>

      <Facts
        items={[
          ["Author", <PersonLink key="a" person={echo.author} />],
          ["Made", utc(echo.madeAt)],
          [
            "On the Moment",
            <Link
              key="m"
              href={`/admin/moments/${echo.momentId}`}
              className="underline"
            >
              Open the Moment
            </Link>,
          ],
          [
            "Mentions",
            echo.mentions.length ? (
              <span key="n" className="flex flex-col">
                {echo.mentions.map((p) => (
                  <PersonLink key={p.id} person={p} />
                ))}
              </span>
            ) : (
              "Nobody"
            ),
          ],
          ["Likes", String(echo.likes)],
          ["Id", <code key="i">{echo.id}</code>],
        ]}
      />

      <PhotoGrid photos={echo.photos} />

      {echo.banner || holds.length > 0 ? (
        <LegalHoldBlock kind="echo" pageId={echo.id} target={echo.id} holds={holds} requests={requests} deleted={Boolean(echo.banner)} />
      ) : null}

      {echo.banner ? (
        <RestoreItemForm
          kind="echo"
          id={echo.id}
          archiveId={echo.banner.archiveId}
        />
      ) : (
        <DeleteItemForm kind="echo" id={echo.id} />
      )}

      <History rows={echo.history} logHref={`/admin/audit?item=${echo.id}`} />
    </AdminShell>
  );
}

export default function EchoPage({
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
