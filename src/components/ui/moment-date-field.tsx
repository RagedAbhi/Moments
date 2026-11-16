"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";
import {
  MONTHS,
  YEAR_MAX,
  YEAR_MESSAGE,
  YEAR_MIN,
  daysInMonth,
  normalizeParts,
  parseYear,
  type DateParts,
} from "@/lib/event-date";
import { AlertIcon } from "./icons";

const CONTROL =
  "h-11 w-full rounded-md border border-border-strong bg-card px-3 text-base text-foreground " +
  "transition-shadow duration-(--duration-fast) ease-(--ease-soft) focus-visible:border-accent " +
  "disabled:cursor-not-allowed disabled:border-border disabled:bg-border disabled:text-muted " +
  "aria-[invalid=true]:border-danger";

/**
 * A Moment's date: a year (required), an optional month, and a day that opens up only after a month.
 * The native date input cannot hold a year only date, so this stands in for it (spec 0006 AC-3).
 * It is controlled: the parent holds the three parts and turns them into text with `toEventDate`.
 * When a change leaves a day that does not exist (31 then February), the day is cleared.
 */
export function MomentDateField({
  label = "When was it?",
  value,
  onChange,
  error,
  showYearError = false,
}: {
  label?: string;
  value: DateParts;
  onChange: (next: DateParts) => void;
  /** A message from the server for the date as a whole. */
  error?: string;
  /** Show the year message even before the person has left the year box (after a failed Save). */
  showYearError?: boolean;
}) {
  const id = useId();
  const yearOk = parseYear(value.year) !== null;
  const yearMessage = !yearOk && (value.year !== "" || showYearError) ? YEAR_MESSAGE : undefined;
  const message = yearMessage ?? error;
  const lastDay = value.month === "" ? 0 : daysInMonth(parseYear(value.year) ?? 2001, Number(value.month));

  const set = (patch: Partial<DateParts>) => onChange(normalizeParts({ ...value, ...patch }));

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5" aria-describedby={message ? `${id}-error` : undefined}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-[minmax(5.5rem,1fr)_minmax(0,2fr)_minmax(5rem,1fr)] gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-year`} className="text-sm text-muted">
            Year
          </label>
          <input
            id={`${id}-year`}
            name="year"
            type="number"
            inputMode="numeric"
            min={YEAR_MIN}
            max={YEAR_MAX}
            step={1}
            required
            value={value.year}
            aria-invalid={message ? true : undefined}
            onChange={(event) => set({ year: event.target.value })}
            aria-describedby={`${id}-year-help`}
            className={cn(CONTROL)}
          />
          <p id={`${id}-year-help`} className="text-sm text-muted">
            Needed. {YEAR_MIN} to {YEAR_MAX}.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-month`} className="text-sm text-muted">
            Month, optional
          </label>
          <select
            id={`${id}-month`}
            name="month"
            value={value.month}
            onChange={(event) => set({ month: event.target.value })}
            aria-describedby={`${id}-month-help`}
            className={cn(CONTROL)}
          >
            <option value="">Not sure</option>
            {MONTHS.map((name, index) => (
              <option key={name} value={String(index + 1)}>
                {name}
              </option>
            ))}
          </select>
          <p id={`${id}-month-help`} className="text-sm text-muted">
            Leave blank if you only know the year.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-day`} className="text-sm text-muted">
            Day, optional
          </label>
          <select
            id={`${id}-day`}
            name="day"
            value={value.day}
            disabled={value.month === ""}
            onChange={(event) => set({ day: event.target.value })}
            aria-describedby={`${id}-day-help`}
            className={cn(CONTROL)}
          >
            <option value="">Not sure</option>
            {Array.from({ length: lastDay }, (_, index) => (
              <option key={index + 1} value={String(index + 1)}>
                {index + 1}
              </option>
            ))}
          </select>
          <p id={`${id}-day-help`} className="text-sm text-muted">
            Leave blank if you only know the month.
          </p>
        </div>
      </div>
      {value.month === "" ? <p className="text-sm text-muted">Pick a month to choose a day.</p> : null}
      {message ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm text-danger">
          <AlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{message}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
