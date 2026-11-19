"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { unfriendAction } from "@/app/actions/circle";
import { useCircleAction } from "@/components/circle/use-circle-action";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DropdownButton, DropdownMenu } from "@/components/ui/dropdown-menu";
import { MoreIcon } from "@/components/ui/icons";

/**
 * Spec 0016 AC-12. The quiet menu on a friend profile: Remove from Circle. Spec 0017 took out Help them back in.
 * After removing, you land on the Circle page.
 */
export function FriendActions({ friend }: { friend: { id: string; displayName: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useCircleAction(
    async (prev, formData) => {
      const result = await unfriendAction(prev, formData);
      // Success, or the page was out of date: this profile is gone for you either way, so leave it.
      if (result.ok || result.stale) {
        setOpen(false);
        router.push("/circle");
        router.refresh();
      }
      return result;
    },
    { toast: "success" },
  );

  return (
    <div className="flex flex-col items-end gap-2">
      <DropdownMenu
        label={`Actions for ${friend.displayName}`}
        fallbackHref="/profile/circle"
        triggerClassName="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-(--duration-fast) ease-(--ease-soft) hover:bg-raised hover:text-foreground"
        trigger={<MoreIcon className="size-5" />}
      >
        <DropdownButton tone="danger" onClick={() => setOpen(true)}>
          Remove from Circle
        </DropdownButton>
      </DropdownMenu>

      <Dialog open={open} onClose={() => setOpen(false)} title={`Remove ${friend.displayName}?`}>
        <p>Remove {friend.displayName} from your Circle? Moments you shared stay as they are.</p>
        <Banner tone="danger">{state.ok || state.stale ? undefined : state.message}</Banner>
        <form action={action} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="personId" value={friend.id} />
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" busy={pending}>
            Remove
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
