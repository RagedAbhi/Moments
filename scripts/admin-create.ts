// Spec 0022 AC-2. Makes the one admin account. Run on your own machine: pnpm admin:create
import mongoose from "mongoose";
import { createAdmin } from "../src/lib/data/admin-auth";
import { isDataError } from "../src/lib/data/errors";
import { ask, askPasswordTwice } from "./admin-prompt";

async function main() {
  const username = await ask("Admin username (3 to 24 of a-z, 0-9, _): ");
  const email = await ask("Email for the sign in code: ");
  const password = await askPasswordTwice();
  await createAdmin({ username, email, password });
  console.log("Admin made. Sign in at /admin.");
}

main()
  .catch((error) => {
    console.error(
      isDataError(error)
        ? `Not made: ${error.message}`
        : error instanceof Error
          ? error.message
          : "Failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
