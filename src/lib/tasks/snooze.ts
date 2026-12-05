// "Halasztás": quick ways to move a task's due date. Pure, so it is shared by
// the menu (labels) and the server action (the new date), and tested.

import { budapestToday, utcToZonedLocal, zonedLocalToUtc } from "@/lib/i18n/timezone";

export const snoozeChoices = [
  { value: "tomorrow", label: "Holnap" },
  { value: "in_3_days", label: "3 nap múlva" },
  { value: "next_week", label: "Jövő hét (hétfő)" },
] as const;

export type SnoozeChoice = (typeof snoozeChoices)[number]["value"];

export function isSnoozeChoice(v: unknown): v is SnoozeChoice {
  return snoozeChoices.some((c) => c.value === v);
}

/** Time of day for a task that had no due time. */
export const DEFAULT_DUE_TIME = "09:00";

/**
 * The new due time: the chosen day counted from today (an overdue task snoozed
 * "holnap" goes to tomorrow), at the task's own time of day, or 09:00 if it had none.
 * "next_week" is next Monday.
 */
export function snoozeDue(choice: SnoozeChoice, now: Date, currentDue: string | null, timeZone: string): string {
  const today = budapestToday(now, timeZone);
  const time = (currentDue ? utcToZonedLocal(currentDue, timeZone).slice(11, 16) : "") || DEFAULT_DUE_TIME;
  const day = new Date(`${today}T00:00:00Z`);
  const add = choice === "tomorrow" ? 1 : choice === "in_3_days" ? 3 : (8 - day.getUTCDay()) % 7 || 7;
  day.setUTCDate(day.getUTCDate() + add);
  return zonedLocalToUtc(`${day.toISOString().slice(0, 10)}T${time}`, timeZone) ?? new Date(day.getTime()).toISOString();
}
