// Spec 0022 AC-3, AC-9. Clears every admin sign in lock. Run on your own machine: pnpm admin:unlock
import mongoose from "mongoose";
import { unlockAdmin } from "../src/lib/data/admin-auth";

unlockAdmin()
  .then(() => console.log("Admin locks cleared."))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Failed.");
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
