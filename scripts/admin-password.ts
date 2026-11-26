// Spec 0022 AC-9. Changes the admin password and, if you like, the email. Ends every session and remembered device.
// Run on your own machine: pnpm admin:password
import mongoose from "mongoose";
import { changeAdminPassword } from "../src/lib/data/admin-auth";
import { isDataError } from "../src/lib/data/errors";
import { ask, askPasswordTwice } from "./admin-prompt";

async function main() {
  const password = await askPasswordTwice();
  const email = (await ask("New email (leave empty to keep the current one): ")).trim();
  await changeAdminPassword({ password, email: email || undefined });
  console.log("Password changed. Every session and remembered device has ended.");
}

main()
  .catch((error) => {
    console.error(isDataError(error) ? `Not changed: ${error.code}` : error instanceof Error ? error.message : "Failed.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
