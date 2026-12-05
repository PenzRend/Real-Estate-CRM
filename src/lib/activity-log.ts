import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { db } from "@/lib/supabase/db";

// The Napló: one line for everything Flavio did by itself or on the agent's
// word, so the agent can check what the AI and the automations did. Writing
// it never fails the action it describes.

export type Actor = "assistant" | "automation" | "dictation";
export type LogEntry = { id: string; actor: Actor; summary: string; href: string | null; createdAt: string; userName: string | null };

const SITE_PATH = /^\/([^/\\][^\\]*)?$/;

export async function logActivity(user: CurrentUser, actor: Actor, summary: string, href: string | null = null) {
  try {
    // Users may write only assistant and dictation lines (RLS), so nobody can
    // forge an automation line; those go in with the service key, for the
    // workspace and user the server already resolved.
    const supabase = (actor === "automation" ? createAdminClient() : null) ?? (await db());
    const { error } = await supabase.from("activity_log").insert({
      organization_id: user.organization.id,
      user_id: user.id,
      actor,
      summary: summary.replace(/\s+/g, " ").trim().slice(0, 500) || "Művelet",
      // A path on this site only: "//host" and "/\host" would leave it (the database checks the same).
      href: href && SITE_PATH.test(href) ? href.slice(0, 300) : null,
    });
    if (error) console.error("activity log insert failed", error.code);
  } catch (e) {
    console.error("activity log failed", e instanceof Error ? e.message : e);
  }
}

export async function listActivity(user: CurrentUser, opts: { actor?: Actor | null; before?: string | null } = {}): Promise<LogEntry[]> {
  const supabase = await db();
  let q = supabase
    .from("activity_log")
    .select("id, actor, summary, href, created_at, user_id")
    .eq("organization_id", user.organization.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (opts.actor) q = q.eq("actor", opts.actor);
  if (opts.before) q = q.lt("created_at", opts.before);
  const { data } = await q;
  const rows = data ?? [];
  const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of people ?? []) names.set(p.id as string, (p.full_name as string) || "");
  }
  return rows.map((r) => ({
    id: r.id as string,
    actor: r.actor as Actor,
    summary: r.summary as string,
    href: (r.href as string | null) ?? null,
    createdAt: r.created_at as string,
    userName: r.user_id ? names.get(r.user_id as string) || null : null,
  }));
}
