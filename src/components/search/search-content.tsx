import "server-only";
import { verifySession } from "@/lib/session";
import { SearchScreen } from "./search-screen";

/** Reads who is searching (recent searches are kept per account on this device), then shows the search screen. */
export async function SearchContent() {
  const viewer = await verifySession();
  return <SearchScreen viewerId={viewer.id} />;
}
