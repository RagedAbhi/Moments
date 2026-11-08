import { afterEach } from "vitest";

// Only DOM tests (`// @vitest-environment happy-dom`) have a document to clean up.
if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => cleanup());
}
