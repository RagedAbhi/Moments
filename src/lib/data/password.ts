import "server-only";
import { hash, verify } from "@node-rs/argon2";

// argon2id at the OWASP minimum (19 MiB memory, 2 passes, 1 lane). Stored as one
// self describing string, so settings can be raised later without a migration.
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false; // a malformed stored hash must never let anyone in
  }
}

// Verified against when a username does not exist, so a wrong username and a wrong
// password take a similar time. Built lazily, once per server instance.
let dummyHash: Promise<string> | undefined;
export function verifyAgainstDummy(password: string): Promise<boolean> {
  dummyHash ??= hashPassword("moments-dummy-password");
  return dummyHash.then((h) => verifyPassword(h, password));
}
