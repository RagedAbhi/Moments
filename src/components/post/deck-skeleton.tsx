import type { CSSProperties } from "react";
import { Skeleton, SkeletonBlock } from "@/components/ui/skeleton";

/** Home while its Moments are being read: the outline of the deck, one shimmering card where the first one lands. */
export function DeckSkeleton() {
  return (
    <Skeleton className="home-screen">
      <div className="moment-deck">
        <div className="deck-stage">
          <div className="deck-track overflow-hidden">
            <div
              className="deck-slide"
              style={{ "--d": 0, "--s": 0 } as CSSProperties}
            >
              <SkeletonBlock className="size-full !rounded-[18px]" />
            </div>
          </div>
        </div>
      </div>
    </Skeleton>
  );
}
