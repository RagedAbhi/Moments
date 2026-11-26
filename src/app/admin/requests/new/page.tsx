import Link from "next/link";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { RecordRequestForm } from "@/components/admin/legal-hold-forms";
import { verifyAdmin } from "@/lib/admin-session";

// Spec 0025 AC-1. Record a request. It cannot be edited after saving; later facts go in as notes.
async function Content() {
  await verifyAdmin();
  return (
    <AdminShell current="requests" width="feed">
      <header className="flex flex-col gap-2">
        <Link href="/admin/requests" className="text-sm text-muted underline">
          Back to Requests
        </Link>
        <h1 className="text-h1">New request</h1>
        <p className="text-muted">Write down who asked, their reference, when and what. It cannot be edited after saving.</p>
      </header>
      <RecordRequestForm />
    </AdminShell>
  );
}

export default function NewRequestPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
