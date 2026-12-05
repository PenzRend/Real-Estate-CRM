import "server-only";
import { deleteOutcome, type ActionResult } from "@/lib/action-failed";
import type { CurrentUser } from "@/lib/auth";
import type { TaskPriority } from "@/lib/i18n/labels";
import { createClient } from "@/lib/supabase/server";
import type { Ref } from "@/lib/types/view-models";
import type { TaskEditInput } from "./validation";

const FAILED = "A mentés nem sikerült. Próbáld újra; ha a hiba megmarad, szólj nekünk.";
const GONE = "Ez a feladat nem található, vagy nincs jogosultságod módosítani.";

/** One task with what the edit form shows. */
export type TaskRecord = {
  id: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  priority: TaskPriority;
  status: string;
  client: Ref | null;
  property: Ref | null;
  /** Set for a deal's key date: saving the deal moves it with the date. */
  dealId: string | null;
  dealMilestone: string | null;
};

export async function getTask(user: CurrentUser, id: string): Promise<TaskRecord | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, description, due_at, priority, status, client_id, property_id, deal_id, deal_milestone")
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .maybeSingle();
  if (error) throw new Error(`Failed to load task: ${error.message}`);
  if (!data) return null;
  // Archived ones too: the form must still show what the task points at.
  const [client, property] = await Promise.all([
    data.client_id ? supabase.from("clients").select("id, full_name").eq("id", data.client_id).maybeSingle() : Promise.resolve({ data: null }),
    data.property_id ? supabase.from("properties").select("id, title").eq("id", data.property_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const c = client.data as { id: string; full_name: string } | null;
  const p = property.data as { id: string; title: string } | null;
  return {
    id: data.id,
    title: data.title,
    description: data.description,
    dueAt: data.due_at,
    priority: data.priority,
    status: data.status,
    client: c ? { id: c.id, name: c.full_name } : null,
    property: p ? { id: p.id, name: p.title } : null,
    dealId: data.deal_id,
    dealMilestone: data.deal_milestone,
  };
}

/** The chosen client or listing must be in the user's workspace (RLS hides others; this says so plainly). */
export async function checkLinks(user: CurrentUser, links: { client_id: string | null; property_id: string | null }): Promise<string | null> {
  const supabase = await createClient();
  const [client, property] = await Promise.all([
    links.client_id
      ? supabase.from("clients").select("id").eq("id", links.client_id).eq("organization_id", user.organization.id).maybeSingle()
      : Promise.resolve({ data: { id: "" }, error: null }),
    links.property_id
      ? supabase.from("properties").select("id").eq("id", links.property_id).eq("organization_id", user.organization.id).maybeSingle()
      : Promise.resolve({ data: { id: "" }, error: null }),
  ]);
  if (client.error || property.error) return FAILED;
  if (!client.data) return "A kiválasztott ügyfél nem található.";
  if (!property.data) return "A kiválasztott ingatlan nem található.";
  return null;
}

export async function updateTask(user: CurrentUser, id: string, input: TaskEditInput): Promise<ActionResult> {
  const linkError = await checkLinks(user, input);
  if (linkError) return { ok: false, error: linkError };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update(input)
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("task update failed", error.code);
    return { ok: false, error: FAILED };
  }
  return data ? { ok: true } : { ok: false, error: GONE };
}

/** Moves the due date; returns the previous one so the move can be undone. */
export async function setTaskDue(user: CurrentUser, id: string, dueAt: string | null): Promise<{ ok: true; previous: string | null } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: before, error: readError } = await supabase
    .from("tasks")
    .select("due_at")
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .maybeSingle();
  if (readError) return { ok: false, error: FAILED };
  if (!before) return { ok: false, error: GONE };
  const { data, error } = await supabase
    .from("tasks")
    .update({ due_at: dueAt })
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("task due update failed", error.code);
    return { ok: false, error: FAILED };
  }
  return data ? { ok: true, previous: (before.due_at as string | null) ?? null } : { ok: false, error: GONE };
}

export async function getTaskDue(user: CurrentUser, id: string): Promise<{ found: boolean; dueAt: string | null }> {
  const supabase = await createClient();
  const { data } = await supabase.from("tasks").select("due_at").eq("id", id).eq("organization_id", user.organization.id).maybeSingle();
  return { found: Boolean(data), dueAt: (data?.due_at as string | null) ?? null };
}

/** RLS: the one who added the task, or the workspace's owner or admin. */
export async function deleteTask(user: CurrentUser, id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const r = await supabase.from("tasks").delete().eq("id", id).eq("organization_id", user.organization.id).select("id");
  return deleteOutcome(r, "task");
}
