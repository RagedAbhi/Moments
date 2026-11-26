import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Spec 0021 AC-8. The one place a missed filter would leak a deleted person is a lookup of other people. This walks
// the data layer and fails on any read of `User` or `Friendship` that has neither `NOT_DELETED` nor a
// `// deleted:ok <reason>` comment in the few lines around it.

const READ =
  /\b(User|Friendship)\.(find|findOne|findById|exists|countDocuments|aggregate)\(/;
const BEFORE = 3;
const AFTER = 6;

describe("every lookup of other people skips deleted accounts (AC-8)", () => {
  it("has NOT_DELETED or a reason beside each User and Friendship read", () => {
    const dir = __dirname;
    const files = readdirSync(dir).filter(
      (f) => f.endsWith(".ts") && !f.endsWith(".test.ts"),
    );
    const missing: string[] = [];
    let reads = 0;

    for (const file of files) {
      const lines = readFileSync(join(dir, file), "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        if (
          !READ.test(line) ||
          line.trim().startsWith("//") ||
          line.trim().startsWith("*")
        )
          return;
        reads += 1;
        const window = lines
          .slice(Math.max(0, i - BEFORE), i + AFTER + 1)
          .join("\n");
        if (!/NOT_DELETED|deleted:ok/.test(window))
          missing.push(`${file}:${i + 1}  ${line.trim()}`);
      });
    }

    expect(reads).toBeGreaterThan(20); // the walk really found the reads
    expect(missing).toEqual([]);
  });
});
