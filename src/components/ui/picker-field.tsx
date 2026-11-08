"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { Avatar, type Person } from "./avatar";
import { AlertIcon } from "./icons";

/**
 * Pick people from a list, such as Companions. A fieldset of native checkboxes, each row a person
 * circle and a name. The count of chosen people is announced politely as it changes.
 */
export function PickerField({
  legend,
  name,
  options,
  defaultSelected = [],
  hint,
  error,
}: {
  legend: string;
  name: string;
  options: Person[];
  defaultSelected?: string[];
  hint?: string;
  error?: string;
}) {
  const [selected, setSelected] = useState(() => new Set(defaultSelected));
  const base = `picker-${name}`;
  const describedBy =
    [error ? `${base}-error` : null, hint ? `${base}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <fieldset
      aria-describedby={describedBy}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      {hint ? (
        <p id={`${base}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      <ul
        className={cn(
          "flex flex-col overflow-hidden rounded-md border bg-card",
          error ? "border-danger" : "border-border-strong",
        )}
      >
        {options.map((person) => (
          <li
            key={person.id}
            className="border-b border-border last:border-b-0"
          >
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 hover:bg-border has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-2px] has-[:focus-visible]:outline-accent">
              <input
                type="checkbox"
                name={name}
                value={person.id}
                checked={selected.has(person.id)}
                onChange={(event) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (event.target.checked) next.add(person.id);
                    else next.delete(person.id);
                    return next;
                  })
                }
                className="size-5 shrink-0 accent-accent focus-visible:outline-none"
              />
              <Avatar {...person} size={28} labelled={false} />
              <span className="min-w-0 truncate">{person.displayName}</span>
            </label>
          </li>
        ))}
      </ul>
      <p role="status" className="text-sm text-muted">
        {selected.size === 0 ? "No one selected" : `${selected.size} selected`}
      </p>
      {error ? (
        <p
          id={`${base}-error`}
          className="flex items-start gap-1.5 text-sm text-danger"
        >
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
