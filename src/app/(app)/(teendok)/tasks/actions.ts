"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-failed";
import { getCurrentUser } from "@/lib/auth";
import { insertTasks, SaveError, setTaskStatus } from "@/lib/db/activity";
import { DEFAULT_TIMEZONE } from "@/lib/i18n/format";
import { checkLinks, deleteTask, getTaskDue, setTaskDue, updateTask } from "@/lib/tasks/data";
import { isSnoozeChoice, snoozeDue } from "@/lib/tasks/snooze";
import { parseSnoozeAt, parseTaskEdit, taskId, type TaskEditErrors } from "@/lib/tasks/validation";
import { parseTaskForm, type TaskFieldErrors } from "@/lib/validation/activity";
import { z } from "zod";

export type TaskFormState = {
  errors?: TaskFieldErrors;
  formError?: string;
  values?: Record<string, string>;
  /** Increments on each successful save so the form can reset itself. */
  saved?: number;
};

const submitted = (formData: FormData) =>
  Object.fromEntries([...formData.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));

export async function createTaskAction(prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const user = await getCurrentUser();
  const values = submitted(formData);
  const parsed = parseTaskForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const linkError = await checkLinks(user, parsed.data);
  if (linkError) return { formError: linkError, values };
  try {
    await insertTasks(user, [{ ...parsed.data, source: "manual" }]);
  } catch (error) {
    if (error instanceof SaveError) return { formError: error.userMessage, values };
    throw error;
  }
  refresh();
  return { saved: (prev.saved ?? 0) + 1 };
}

export async function setTaskDoneAction(id: string, done: boolean) {
  const user = await getCurrentUser();
  await setTaskStatus(user, id, done);
  refresh();
}

export type TaskEditState = {
  errors?: TaskEditErrors;
  formError?: string;
  values?: Record<string, string>;
};

/** Only paths on this site: "/x", never "//host" or "/\host". */
function safeBack(back: string | null | undefined) {
  return back && /^\/(?![/\\])/.test(back) ? back : "/tasks";
}

export async function updateTaskAction(id: string, back: string | null, _: TaskEditState, formData: FormData): Promise<TaskEditState> {
  const user = await getCurrentUser();
  const values = submitted(formData);
  if (!taskId.safeParse(id).success) return { formError: "Ez a feladat nem található.", values };
  const parsed = parseTaskEdit(values, user.timezone);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const r = await updateTask(user, id, parsed.data);
  if (!r.ok) return { formError: r.error, values };
  redirect(safeBack(back));
}

export type SnoozeResult = { ok: true; dueAt: string; previous: string | null } | { ok: false; error: string };

/** `to`: a quick choice ("tomorrow", …) or a datetime-local value. */
export async function snoozeTaskAction(id: string, to: string): Promise<SnoozeResult> {
  const user = await getCurrentUser();
  if (!taskId.safeParse(id).success) return { ok: false, error: "Ez a feladat nem található." };
  let dueAt: string | null;
  if (isSnoozeChoice(to)) {
    const current = await getTaskDue(user, id);
    if (!current.found) return { ok: false, error: "Ez a feladat nem található." };
    dueAt = snoozeDue(to, new Date(), current.dueAt, user.timezone);
  } else {
    // The menu shows and pre-fills times in Budapest time, like the task rows.
    dueAt = parseSnoozeAt(to, DEFAULT_TIMEZONE);
    if (!dueAt) return { ok: false, error: "Érvénytelen időpont." };
  }
  const r = await setTaskDue(user, id, dueAt);
  if (!r.ok) return r;
  refresh();
  return { ok: true, dueAt, previous: r.previous };
}

/** Undo of a snooze: puts the earlier due time (or none) back. */
export async function restoreTaskDueAction(id: string, dueAt: string | null): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!taskId.safeParse(id).success || !z.iso.datetime({ offset: true }).nullable().safeParse(dueAt).success) {
    return { ok: false, error: "Ez a feladat nem található." };
  }
  const r = await setTaskDue(user, id, dueAt);
  if (!r.ok) return r;
  refresh();
  return { ok: true };
}

export async function deleteTaskAction(id: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!taskId.safeParse(id).success) return { ok: false, error: "Ez a feladat nem található." };
  const r = await deleteTask(user, id);
  if (r.ok) refresh();
  return r;
}

/** Delete from the edit page: back to where the agent came from. */
export async function deleteTaskAndReturnAction(id: string, back: string | null): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!taskId.safeParse(id).success) return { ok: false, error: "Ez a feladat nem található." };
  const r = await deleteTask(user, id);
  if (!r.ok) return r;
  redirect(safeBack(back));
}
