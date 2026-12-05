// Validation for editing and snoozing a task. Times are read in the user's
// time zone (the form's datetime-local has none of its own).
import { z } from "zod";
import { taskPriorityLabels } from "@/lib/i18n/labels";
import { zonedLocalToUtc } from "@/lib/i18n/timezone";
import { fieldErrors, keys, optionalText } from "@/lib/validation/common";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const taskId = z.string().regex(UUID);

const optionalId = z.preprocess(
  (v) => (typeof v === "string" && v ? v : null),
  z.string().regex(UUID, "Válassz a listából.").nullable(),
);

/** A sane window for a due date: nothing a typo like year 20266 or 1026 produces. */
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

function inWindow(iso: string) {
  const y = new Date(iso).getUTCFullYear();
  return y >= MIN_YEAR && y <= MAX_YEAR;
}

/** A real wall-clock value: "2026-02-30T10:00" or "…T25:00" would otherwise roll over into another day. */
function realLocal(v: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m || +m[4] > 23 || +m[5] > 59) return false;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === v.slice(0, 10);
}

/** "2026-12-08T10:00" in `timeZone` → UTC ISO; empty → null when `optional`. */
export function localDue(timeZone: string, { optional }: { optional: boolean }) {
  return z.preprocess(
    (v) =>
      typeof v === "string" && v
        ? (realLocal(v) && zonedLocalToUtc(v, timeZone)) || "invalid"
        : optional
          ? null
          : "missing",
    z.iso
      .datetime({ error: optional ? "Érvénytelen időpont." : "Add meg az időpontot." })
      .refine(inWindow, "Érvénytelen időpont.")
      .nullable(),
  );
}

export function taskEditSchema(timeZone: string) {
  return z.object({
    title: z.string().trim().min(1, "Adj címet a feladatnak.").max(300, "Legfeljebb 300 karakter lehet."),
    description: optionalText(5000),
    due_at: localDue(timeZone, { optional: true }),
    priority: z.enum(keys(taskPriorityLabels), { error: "Válassz prioritást." }),
    client_id: optionalId,
    property_id: optionalId,
  });
}

export type TaskEditInput = z.infer<ReturnType<typeof taskEditSchema>>;
export type TaskEditErrors = Partial<Record<keyof TaskEditInput, string>>;

export function parseTaskEdit(raw: Record<string, unknown>, timeZone: string) {
  const result = taskEditSchema(timeZone).safeParse(raw);
  if (result.success) return { ok: true as const, data: result.data };
  return { ok: false as const, errors: fieldErrors<keyof TaskEditInput>(result.error.issues) as TaskEditErrors };
}

/** A custom snooze time from the menu's datetime-local; must be a real time. */
export function parseSnoozeAt(raw: unknown, timeZone: string): string | null {
  const r = localDue(timeZone, { optional: false }).safeParse(raw);
  return r.success ? r.data : null;
}
