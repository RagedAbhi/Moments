// Spec 0023 AC-9. Copies the admin sign in events that have no audit line yet, in time order: pnpm audit:backfill
import mongoose from "mongoose";
import { backfillAdminEvents } from "../src/lib/data/audit";

backfillAdminEvents()
  .then((count) => console.log(`Copied ${count} admin events into the audit log.`))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Failed.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
