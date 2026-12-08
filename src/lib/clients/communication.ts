import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Everything that happened with one client, in one list: logged calls,
// meetings and notes, the emails in the agent's own connected mailbox (linked
// to the client or sent from/to their address), automated emails still
// waiting, viewings, finished tasks and status changes. Plus the outreach
// state worked out from it: when was the last contact, did they answer.

export type CommKind =
  | "call"
  | "meeting"
  | "note"
  | "other"
  | "email_in"
  | "email_out"
  | "email_logged"
  | "outbox"
  | "viewing"
  | "task"
  | "status"
  | "created";

export type CommGroup = "calls" | "emails" | "meetings" | "notes" | "changes";

export const commGroupOf: Record<CommKind, CommGroup> = {
  call: "calls",
  meeting: "meetings",
  viewing: "meetings",
  note: "notes",
  other: "notes",
  email_in: "emails",
  email_out: "emails",
  email_logged: "emails",
  outbox: "emails",
  task: "changes",
  status: "changes",
  created: "changes",
};

/** Kinds that count as being in touch with the client (not notes or bookkeeping). */
const CONTACT: ReadonlySet<CommKind> = new Set(["call", "meeting", "viewing", "email_in", "email_out", "email_logged", "other"]);

export type CommItem = {
  id: string;
  kind: CommKind;
  at: string;
  title: string;
  /** The longer text: the email body, the call notes, the viewing feedback. */
  body: string | null;
  /** A short muted line: outcome, recipients, task due date. */
  detail: string | null;
  property: { id: string; name: string } | null;
  ai: boolean;
  /** A label next to the title, e.g. "Jóváhagyásra vár". */
  badge: string | null;
};

export type OutreachState = {
  lastContactAt: string | null;
  lastIncomingAt: string | null;
  lastOutgoingAt: string | null;
  /** The last contact was our email and nothing came back since. */
  awaitingReplySince: string | null;
  counts: Record<CommGroup, number>;
};

const BODY_MAX = 4000;
const EMAIL_LIMIT = 150;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// An address safe to use as an exact filter value.
const PLAIN_EMAIL = /^[^\s,()"'\\%*]+@[^\s,()"'\\%*]+\.[^\s,()"'\\%*]+$/;

const clip = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  if (!t) return null;
  return t.length > BODY_MAX ? `${t.slice(0, BODY_MAX)}…` : t;
};

type EmailRow = {
  id: string;
  direction: "incoming" | "outgoing";
  from_email: string | null;
  from_name: string | null;
  to_emails: string[] | null;
  subject: string | null;
  snippet: string | null;
  body_text: string | null;
  received_at: string;
  interaction_id: string | null;
};

const viewingStatus: Record<string, string> = {
  scheduled: "Foglalt",
  completed: "Megtörtént",
  no_show: "Nem jött el",
  cancelled: "Lemondva",
};
const interestLabel: Record<string, string> = { high: "nagyon érdekli", medium: "közepesen érdekli", low: "kevéssé érdekli", none: "nem érdekli" };
const outboxBadge: Record<string, string> = {
  awaiting_approval: "Jóváhagyásra vár",
  queued: "Ütemezve",
  sending: "Küldés alatt",
  failed: "Nem ment el",
  sent: "Elküldve",
};

export async function getClientCommunication(
  user: CurrentUser,
  client: { id: string; email: string | null; createdAt: string; lastContactedAt: string | null },
  statusLabels: Record<string, string>,
): Promise<{ items: CommItem[]; state: OutreachState }> {
  if (!UUID.test(client.id)) return { items: [], state: emptyState() };
  const supabase = await createClient();
  const org = user.organization.id;
  const address = client.email?.trim().toLowerCase() ?? "";
  const byAddress = PLAIN_EMAIL.test(address);
  const emailCols = "id, direction, from_email, from_name, to_emails, subject, snippet, body_text, received_at, interaction_id";

  // Emails are private to their mailbox's owner (RLS): these are the agent's own.
  const [interactions, linkedMail, fromMail, toMail, outbox, viewings, tasks, statuses] = await Promise.all([
    supabase
      .from("interactions")
      .select("id, interaction_type, occurred_at, summary, notes, outcome, property_id, source")
      .eq("client_id", client.id)
      .eq("organization_id", org)
      .order("occurred_at", { ascending: false })
      .limit(300),
    supabase.from("emails").select(emailCols).eq("client_id", client.id).eq("organization_id", org).order("received_at", { ascending: false }).limit(EMAIL_LIMIT),
    byAddress
      ? supabase.from("emails").select(emailCols).eq("organization_id", org).ilike("from_email", address.replace(/_/g, "\\_")).order("received_at", { ascending: false }).limit(EMAIL_LIMIT)
      : Promise.resolve({ data: [] as EmailRow[], error: null }),
    byAddress
      ? supabase.from("emails").select(emailCols).eq("organization_id", org).overlaps("to_emails", [address, client.email!.trim()]).order("received_at", { ascending: false }).limit(EMAIL_LIMIT)
      : Promise.resolve({ data: [] as EmailRow[], error: null }),
    supabase
      .from("email_outbox")
      .select("id, user_id, to_email, subject, body, status, scheduled_at, sent_at, created_at, property_id")
      .eq("client_id", client.id)
      .eq("organization_id", org)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("viewings")
      .select("id, starts_at, status, interest, feedback, notes, property_id, interaction_id")
      .eq("client_id", client.id)
      .eq("organization_id", org)
      .order("starts_at", { ascending: false })
      .limit(100),
    supabase
      .from("tasks")
      .select("id, title, completed_at, property_id")
      .eq("client_id", client.id)
      .eq("organization_id", org)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(100),
    supabase
      .from("client_status_changes")
      .select("id, from_status, to_status, changed_at")
      .eq("client_id", client.id)
      .eq("organization_id", org)
      .order("changed_at", { ascending: false })
      .limit(100),
  ]);
  for (const r of [interactions, linkedMail, outbox, viewings, tasks]) {
    if (r.error) throw new Error(`Failed to load communication: ${r.error.message}`);
  }
  // Address lookups and the status history are extras: never fail the page for them.
  for (const r of [fromMail, toMail, statuses]) if (r.error) console.error("communication extra query failed", r.error.code);

  const emails = new Map<string, EmailRow>();
  for (const r of [linkedMail, fromMail, toMail]) for (const e of (r.data ?? []) as EmailRow[]) emails.set(e.id, e);

  // A sent email is also logged as an "email" interaction, and a viewing's
  // feedback as one too: show each once, as the richer record.
  const covered = new Set<string>();
  const sentAt = new Set<string>();
  for (const e of emails.values()) {
    if (e.interaction_id) covered.add(e.interaction_id);
    if (e.direction === "outgoing") sentAt.add(new Date(e.received_at).getTime().toString());
  }
  for (const v of viewings.data ?? []) if (v.interaction_id) covered.add(v.interaction_id);

  const propertyIds = new Set<string>();
  for (const r of [interactions.data, outbox.data, viewings.data, tasks.data]) for (const x of r ?? []) if (x.property_id) propertyIds.add(x.property_id);
  const props = propertyIds.size
    ? await supabase.from("properties").select("id, title").in("id", [...propertyIds]).eq("organization_id", org)
    : { data: [] as { id: string; title: string }[] };
  const names = new Map((props.data ?? []).map((p) => [p.id, p.title]));
  const prop = (id: string | null) => (id && names.has(id) ? { id, name: names.get(id)! } : null);

  const items: CommItem[] = [];
  const base = { body: null, detail: null, property: null, ai: false, badge: null };

  for (const i of interactions.data ?? []) {
    if (covered.has(i.id)) continue;
    const type = i.interaction_type as string;
    if (type === "email" && sentAt.has(new Date(i.occurred_at).getTime().toString())) continue;
    const kind: CommKind = type === "email" ? "email_logged" : type === "viewing" ? "viewing" : (["call", "meeting", "note"].includes(type) ? type : "other") as CommKind;
    const notes = i.notes && i.notes !== i.summary ? i.notes : null;
    items.push({
      ...base,
      id: `i:${i.id}`,
      kind,
      at: i.occurred_at,
      title: i.summary?.trim() || "",
      body: clip(notes),
      detail: i.outcome?.trim() || null,
      property: prop(i.property_id),
      ai: i.source === "ai_assisted",
    });
  }

  for (const e of emails.values()) {
    const incoming = e.direction === "incoming";
    items.push({
      ...base,
      id: `e:${e.id}`,
      kind: incoming ? "email_in" : "email_out",
      at: e.received_at,
      title: e.subject?.trim() || "(nincs tárgy)",
      body: clip(e.body_text ?? e.snippet),
      detail: incoming ? `Feladó: ${e.from_name ? `${e.from_name} <${e.from_email}>` : (e.from_email ?? "ismeretlen")}` : `Címzett: ${(e.to_emails ?? []).join(", ")}`,
    });
  }

  for (const o of outbox.data ?? []) {
    // Sent from the agent's own mailbox: already listed as the sent email.
    if (o.status === "sent" && o.user_id === user.id) continue;
    items.push({
      ...base,
      id: `o:${o.id}`,
      kind: "outbox",
      at: o.sent_at ?? o.scheduled_at ?? o.created_at,
      title: o.subject,
      body: clip(o.body),
      detail: `Automatikus levél · Címzett: ${o.to_email}`,
      property: prop(o.property_id),
      badge: outboxBadge[o.status] ?? null,
    });
  }

  for (const v of viewings.data ?? []) {
    const parts = [v.interest ? `Visszajelzés: ${interestLabel[v.interest] ?? v.interest}` : null].filter(Boolean);
    items.push({
      ...base,
      id: `v:${v.id}`,
      kind: "viewing",
      at: v.starts_at,
      title: "Megtekintés",
      body: clip([v.feedback, v.notes].filter(Boolean).join("\n\n")),
      detail: parts.join(" · ") || null,
      property: prop(v.property_id),
      badge: viewingStatus[v.status] ?? null,
    });
  }

  for (const t of tasks.data ?? []) {
    if (!t.completed_at) continue;
    items.push({ ...base, id: `t:${t.id}`, kind: "task", at: t.completed_at, title: `Feladat kész: ${t.title}`, property: prop(t.property_id) });
  }

  for (const s of statuses.data ?? []) {
    const from = s.from_status ? (statusLabels[s.from_status] ?? s.from_status) : null;
    const to = statusLabels[s.to_status] ?? s.to_status;
    items.push({ ...base, id: `s:${s.id}`, kind: "status", at: s.changed_at, title: from ? `Státusz: ${from} → ${to}` : `Státusz: ${to}` });
  }

  items.push({ ...base, id: "created", kind: "created", at: client.createdAt, title: "Ügyfél felvéve" });

  items.sort((a, b) => b.at.localeCompare(a.at));
  return { items, state: outreachState(items, client.lastContactedAt) };
}

function emptyState(): OutreachState {
  return { lastContactAt: null, lastIncomingAt: null, lastOutgoingAt: null, awaitingReplySince: null, counts: { calls: 0, emails: 0, meetings: 0, notes: 0, changes: 0 } };
}

/** The outreach state from a newest-first timeline. Only past events count. */
export function outreachState(items: CommItem[], lastContactedAt: string | null, now = new Date()): OutreachState {
  const state = emptyState();
  const nowIso = now.toISOString();
  let latestContact: CommItem | null = null;
  for (const it of items) {
    state.counts[commGroupOf[it.kind]]++;
    if (it.at > nowIso) continue;
    if (it.kind === "viewing" && it.badge !== "Megtörtént") continue;
    if (it.kind === "email_in" && !state.lastIncomingAt) state.lastIncomingAt = it.at;
    if (it.kind === "email_out" && !state.lastOutgoingAt) state.lastOutgoingAt = it.at;
    if (CONTACT.has(it.kind) && !latestContact) latestContact = it;
  }
  const candidates = [latestContact?.at ?? null, lastContactedAt].filter((x): x is string => Boolean(x) && x! <= nowIso);
  state.lastContactAt = candidates.sort().at(-1) ?? null;
  // A contact set by hand later than our email (e.g. they called back) also counts as an answer.
  const answeredLater = lastContactedAt && latestContact && Date.parse(lastContactedAt) > Date.parse(latestContact.at) + 60_000;
  if (latestContact?.kind === "email_out" && !answeredLater) state.awaitingReplySince = latestContact.at;
  return state;
}
