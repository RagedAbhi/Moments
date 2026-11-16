"use client";

import {
  DropdownButton,
  DropdownLink,
  DropdownMenu,
  DropdownSeparator,
} from "@/components/ui/dropdown-menu";
import { MoreIcon } from "@/components/ui/icons";

/** A dropdown menu with a destructive item, for the styleguide. */
export function MenuDemo() {
  return (
    <DropdownMenu
      label="Moment options"
      fallbackHref="/styleguide"
      triggerClassName="press inline-flex min-h-11 items-center gap-2 rounded-md border border-border-strong bg-card px-4 text-sm font-medium hover:bg-raised"
      trigger={
        <>
          <MoreIcon className="size-5" />
          Options
        </>
      }
    >
      <DropdownLink href="/styleguide">Open Moment</DropdownLink>
      <DropdownButton>Copy link</DropdownButton>
      <DropdownSeparator />
      <DropdownButton tone="danger">Delete Moment</DropdownButton>
    </DropdownMenu>
  );
}
