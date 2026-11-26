// Spec 0023 AC-13. Checks the audit log chain and records the result: pnpm audit:verify. Exit code 1 when it is broken.
import mongoose from "mongoose";
import { checkDetail, runAuditCheck } from "../src/lib/data/audit";

runAuditCheck({ kind: "system" })
  .then((result) => {
    console.log(
      result.ok
        ? `Intact. ${result.checked} lines checked. Head ${result.head ? `${result.head.seq} ${result.head.hash}` : "none"}.`
        : `BROKEN: ${checkDetail(result)}`,
    );
    if (!result.ok) process.exitCode = 1;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Failed.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
