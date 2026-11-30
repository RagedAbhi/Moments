// Builds the indexes declared in src/models. Run after adding or changing a model:
//   pnpm db:indexes
// Add each new model to the list below when its build task lands.
import mongoose from "mongoose";
import { User } from "../src/models/user";
import { LoginAttempt } from "../src/models/login-attempt";
import { Moment } from "../src/models/moment";
import { Keepsake } from "../src/models/keepsake";
import { Friendship } from "../src/models/friendship";
import { Echo } from "../src/models/echo";
import { Notification } from "../src/models/notification";
import { Invite } from "../src/models/invite";
import { EmailToken } from "../src/models/email-token";
import { SignupAttempt } from "../src/models/signup-attempt";
import { DailyAttempt } from "../src/models/daily-attempt";
import { DeletedItem } from "../src/models/deleted-item";
import { Admin } from "../src/models/admin";
import { AdminSession } from "../src/models/admin-session";
import { AdminDevice } from "../src/models/admin-device";
import { AdminCode } from "../src/models/admin-code";
import { AdminEvent } from "../src/models/admin-event";
import { AuditEvent } from "../src/models/audit-event";
import { AuditAnchor } from "../src/models/audit-anchor";
import { AuthorityRequest } from "../src/models/authority-request";
import { LegalHold } from "../src/models/legal-hold";
import { PurgeRun } from "../src/models/purge-run";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Put it in .env.local and run with --env-file.");

  await mongoose.connect(uri, { autoIndex: false });
  for (const model of [User, LoginAttempt, Moment, Keepsake, Friendship, Echo, Notification, Invite, EmailToken, SignupAttempt, DailyAttempt, DeletedItem, Admin, AdminSession, AdminDevice, AdminCode, AdminEvent, AuditEvent, AuditAnchor, AuthorityRequest, LegalHold, PurgeRun]) {
    // Create what is missing first, so the new partial username index exists before syncIndexes drops the old one (spec 0026).
    await model.createIndexes();
    // syncIndexes creates missing indexes and drops ones no longer in the schema.
    const dropped = await model.syncIndexes();
    const indexes = await model.listIndexes();
    console.log(`${model.collection.name}: ${indexes.map((i) => i.name).join(", ")}${dropped.length ? ` (dropped ${dropped.join(", ")})` : ""}`);
  }
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
