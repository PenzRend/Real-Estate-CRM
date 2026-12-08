import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// "Válaszra vár" on the dashboard: clients whose last contact was the agent's
// own email (from their connected mailbox) at least a few days ago, with no
// email, call, meeting or viewing since. The same rule as the client's
// Kommunikáció tab, over the agent's recent mail.

export type AwaitingReply = { clientId: string; name: string; sentAt: string; subject: string | null };

const WINDOW_DAYS = 45;
const MIN_DAYS = 3;
const DAY = 86_400_000;
const CLOSED = ["converted", "lost", "archived"];

export async function awaitingReply(user: CurrentUser, now = new Date()): Promise<{ items: AwaitingReply[]; total: number }> {
  const supabase = await createClient();
  const org = user.organization.id;
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();
  const { data: mail, error } = await supabase
    .from("emails")
    .select("client_id, direction, received_at, subject")
    .eq("organization_id", org)
    .eq("user_id", user.id)
    .not("client_id", "is", null)
    .gte("received_at", since)
    .order("received_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(`Failed to load emails: ${error.message}`);

  // Newest email per client; keep the ones where it is ours and old enough.
  const latest = new Map<string, { direction: string; at: string; subject: string | null }>();
  for (const m of mail ?? []) if (!latest.has(m.client_id!)) latest.set(m.client_id!, { direction: m.direction, at: m.received_at, subject: m.subject });
  const cutoff = now.getTime() - MIN_DAYS * DAY;
  const candidates = [...latest].filter(([, l]) => l.direction === "outgoing" && Date.parse(l.at) <= cutoff).slice(0, 200);
  if (!candidates.length) return { items: [], total: 0 };

  const ids = candidates.map(([id]) => id);
  const oldest = candidates.map(([, l]) => l.at).sort()[0];
  const [clients, contacts] = await Promise.all([
    supabase
      .from("clients")
      .select("id, full_name, status, last_contacted_at")
      .eq("organization_id", org)
      .in("id", ids)
      .is("archived_at", null)
      .not("status", "in", `(${CLOSED.join(",")})`),
    supabase
      .from("interactions")
      .select("client_id, occurred_at")
      .eq("organization_id", org)
      .in("client_id", ids)
      .in("interaction_type", ["call", "meeting", "viewing", "other"])
      .gt("occurred_at", oldest)
      .limit(2000),
  ]);
  if (clients.error) throw new Error(`Failed to load clients: ${clients.error.message}`);

  const lastTouch = new Map<string, number>();
  for (const c of contacts.data ?? []) lastTouch.set(c.client_id, Math.max(lastTouch.get(c.client_id) ?? 0, Date.parse(c.occurred_at)));
  const byId = new Map((clients.data ?? []).map((c) => [c.id, c]));

  const items: AwaitingReply[] = [];
  for (const [id, l] of candidates) {
    const c = byId.get(id);
    if (!c) continue;
    const sent = Date.parse(l.at);
    // Anything after our email (a call, a meeting, a contact set by hand) is an answer.
    if ((lastTouch.get(id) ?? 0) > sent + 60_000) continue;
    if (c.last_contacted_at && Date.parse(c.last_contacted_at) > sent + 60_000) continue;
    items.push({ clientId: id, name: c.full_name, sentAt: l.at, subject: l.subject });
  }
  items.sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  return { items: items.slice(0, 8), total: items.length };
}
