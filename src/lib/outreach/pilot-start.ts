// When the selected pilot testers get their codes, and what each pilot
// template may contain. Pure, for the morning job, the Admin page and tests.

import { usedFields } from "@/lib/outreach/template";

/** Codes go out on or after the start moment; without one, only by hand. */
export function pilotCodesDue(startAt: string | null | undefined, now: Date): boolean {
  if (!startAt) return false;
  const t = Date.parse(startAt);
  return Number.isFinite(t) && now.getTime() >= t;
}

/** The code may only go out on the start date: the selection email can't carry it, the invite must. */
export function templatePurposeProblem(purpose: string | null, subject: string, body: string): string | null {
  const fields = usedFields(subject, body);
  const hasCode = fields.includes("kod") || fields.includes("link");
  if (purpose === "pilot_received" && hasCode) return "A visszaigazoló levélben nem lehet meghívókód: a {{kod}} és a {{link}} a „Pilot elfogadása” (kódküldő) sablonba való.";
  if (purpose === "pilot_selected" && hasCode) return "A kiválasztó levélben még nem lehet meghívókód: a {{kod}} és a {{link}} a „Pilot elfogadása” (kódküldő) sablonba való.";
  if (purpose === "pilot_accept" && !fields.includes("kod")) return "A „Pilot elfogadása” sablon küldi a meghívókódot, ezért kell bele a {{kod}} mező.";
  return null;
}
