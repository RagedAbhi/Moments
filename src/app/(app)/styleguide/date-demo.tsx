"use client";

import { useState } from "react";
import { MomentDateField } from "@/components/ui/moment-date-field";
import { toEventDate, type DateParts } from "@/lib/event-date";

/** The year, month and day field, with the text it would save (spec 0006). */
export function DateDemo() {
  const [value, setValue] = useState<DateParts>({ year: "1998", month: "", day: "" });
  return (
    <div className="flex flex-col gap-2">
      <MomentDateField value={value} onChange={setValue} />
      <p className="text-sm text-muted">Saves as: {toEventDate(value) ?? "nothing yet"}</p>
    </div>
  );
}
