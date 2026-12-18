import "server-only";
import { logActivity } from "@/lib/activity-log";
import { autoSendKey } from "@/lib/automation/consent-model";
import { automationAllowed } from "@/lib/automation/consents";
import type { CurrentUser } from "@/lib/auth";
import { sendNewEmail } from "@/lib/mail/send";
import { templateValues } from "@/lib/office-docs/fields";
import { loadRecords } from "@/lib/office-docs/fill";
import { writeAiParagraphs } from "@/lib/office-docs/templates";
import { aiInstructions, fillTemplateText } from "@/lib/office-docs/template-render";
import { db } from "@/lib/supabase/db";
import { appOrigin } from "@/lib/origin";
import { ensureShare } from "@/lib/shares/data";
import { listEmailTemplates, type EmailTemplate, type EmailTrigger } from "./templates";

// The outbox: an event puts one message per matching rule in it, written for
// that client (fields filled, AI paragraphs written now so the agent sees the
// final text). It waits for approval (mode "approve") or its time (delay),
// then goes from the agent's own mailbox – sent by the mail job every few
// minutes, or at once with "Küldés most".

export type OutboxItem = {
  id: string;
  templateName: string | null;
  client: { id: string; name: string };
  toEmail: string;
  subject: string;
  body: string;
  /** The table's "sending" (claimed for a few seconds while it goes) is shown as queued. */
  status: "awaiting_approval" | "queued" | "sending" | "sent" | "failed" | "cancelled";
  scheduledAt: string;
  sentAt: string | null;
  error: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The states a message can be sent from (by the job when queued, or with "Küldés most"). */
const SENDABLE = ["awaiting_approval", "queued", "failed"];

/** Email text: fields filled, Markdown marks taken off (emails go as plain text). */
function plain(s: string) {
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#{1,2}\s+/gm, "")
    .replace(/^-\s+/gm, "• ")
    // A signature like "{ugynok_nev}\n{iroda}" for a one-person office: the name once.
    .split("\n")
    .filter((line, i, all) => !line.trim() || line.trim() !== all[i - 1]?.trim())
    .join("\n")
    .trim();
}

export type EventRefs = {
  clientId: string;
  propertyId?: string | null;
  dealId?: string | null;
  viewingAt?: string | null;
  feedback?: string | null;
  /** More fields for this event, e.g. the old price of a price drop. */
  extra?: Record<string, string>;
};

/** {ingatlan_link}: the listing's client page (its share link, made the first time a rule needs it). */
async function listingLink(user: CurrentUser, propertyId: string) {
  try {
    const share = await ensureShare(user, propertyId);
    return `${await appOrigin()}/l/${share.token}`;
  } catch {
    return "";
  }
}

/** Writes one rule's message for a client. */
async function render(user: CurrentUser, t: EmailTemplate, refs: EventRefs) {
  const records = await loadRecords(user, { clientId: refs.dealId ? null : refs.clientId, propertyId: refs.dealId ? null : (refs.propertyId ?? null), dealId: refs.dealId ?? null });
  const values: Record<string, string> = {
    ...templateValues(records),
    keresztnev: (records.buyer?.full_name ?? "").trim().split(/\s+/).slice(-1)[0] ?? "",
    megtekintes_ideje: refs.viewingAt
      ? new Intl.DateTimeFormat("hu-HU", { month: "long", day: "numeric", weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Budapest" }).format(new Date(refs.viewingAt))
      : "",
    visszajelzes: refs.feedback ?? "",
    ...refs.extra,
  };
  if (refs.propertyId && `${t.subject}\n${t.body}`.includes("{ingatlan_link}")) values.ingatlan_link = await listingLink(user, refs.propertyId);
  const instructions = aiInstructions(t.body);
  const ai = instructions.length ? await writeAiParagraphs(user, instructions, values).catch(() => null) : null;
  return {
    subject: plain(fillTemplateText(t.subject, values))
      .replace(/([^,–]+), \1(?=$|[,–])/g, "$1")
      .slice(0, 300),
    // Without the AI (failed, over the limit, no subscription) the placeholders stay, for the agent to write.
    body: plain(fillTemplateText(t.body, values, ai ?? undefined)).slice(0, 20_000),
    aiMissing: instructions.length > 0 && !ai,
  };
}

/** A message the AI couldn't finish never goes by itself: it waits for the agent like an "approve" rule's. */
const AI_MISSING = "Az AI-bekezdés nem készült el – írd meg a helyét, mielőtt elküldöd.";

/** "sending" for longer than this: the job that claimed it died mid-way. */
const STUCK_SENDING_MS = 15 * 60_000;

/**
 * The active rules that may send from this agent's mailbox: their own rules,
 * and the office-wide rules an owner or admin made. A member's rule never
 * sends from a colleague's mailbox.
 */
async function rulesFor(user: CurrentUser, trigger: EmailTrigger): Promise<EmailTemplate[]> {
  const templates = (await listEmailTemplates(user)).filter((t) => t.active && t.trigger === trigger);
  if (!templates.length) return [];
  if (templates.every((t) => t.createdBy === user.id)) return templates;
  const supabase = await db();
  const { data: managers } = await supabase
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", user.organization.id)
    .in("role", ["owner", "admin"]);
  const managerIds = new Set((managers ?? []).map((m) => m.user_id as string));
  return templates.filter((t) => t.createdBy === user.id || (t.createdBy != null && managerIds.has(t.createdBy)));
}

/** An event happened: queue the active rules' messages (each once per event). Returns how many were queued. */
export async function enqueueForEvent(user: CurrentUser, trigger: EmailTrigger, refs: EventRefs, eventKey: string): Promise<number> {
  const templates = await rulesFor(user, trigger);
  if (!templates.length || !UUID.test(refs.clientId)) return 0;
  const supabase = await db();
  const { data: client } = await supabase.from("clients").select("email").eq("id", refs.clientId).eq("organization_id", user.organization.id).maybeSingle();
  if (!client?.email) return 0; // no address: nothing to send
  let queued = 0;
  // Sending without approval needs the agent's own permission (operational or marketing); otherwise it waits for them.
  const allowed = new Map<string, boolean>();
  const mayAutoSend = async (t: EmailTemplate) => {
    const key = autoSendKey(t.trigger, `${t.name}\n${t.body}`);
    if (!allowed.has(key)) allowed.set(key, await automationAllowed(user, key));
    return allowed.get(key)!;
  };
  for (const t of templates) {
    const msg = await render(user, t, refs);
    const auto = t.mode === "auto" && !msg.aiMissing && (await mayAutoSend(t));
    const { error } = await supabase.from("email_outbox").insert({
      organization_id: user.organization.id,
      template_id: t.id,
      user_id: user.id,
      client_id: refs.clientId,
      property_id: refs.propertyId ?? null,
      deal_id: refs.dealId ?? null,
      event_key: eventKey.slice(0, 200),
      to_email: client.email,
      subject: msg.subject,
      body: msg.body,
      status: auto ? "queued" : "awaiting_approval",
      error: msg.aiMissing ? AI_MISSING : null,
      scheduled_at: new Date(Date.now() + t.delayMinutes * 60_000).toISOString(),
    });
    // 23505: this rule already wrote for this event.
    if (!error) {
      queued++;
      await logActivity(
        user,
        "automation",
        auto ? `Automatikus levél ütemezve: „${msg.subject}” → ${client.email}` : `Levél vár a jóváhagyásodra: „${msg.subject}” → ${client.email}`,
        "/inbox",
      );
    }
    else if (error.code !== "23505") console.error("outbox insert failed", error.code);
  }
  return queued;
}

export async function listOutbox(user: CurrentUser): Promise<OutboxItem[]> {
  const supabase = await db();
  const { data } = await supabase
    .from("email_outbox")
    .select("id, template_id, client_id, to_email, subject, body, status, scheduled_at, sent_at, error")
    .eq("organization_id", user.organization.id)
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = data ?? [];
  const [clients, templates] = await Promise.all([
    rows.length ? supabase.from("clients").select("id, full_name").in("id", [...new Set(rows.map((r) => r.client_id))]) : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
    listEmailTemplates(user),
  ]);
  const name = new Map((clients.data ?? []).map((c) => [c.id as string, c.full_name as string]));
  const tname = new Map(templates.map((t) => [t.id, t.name]));
  return rows.map((r) => ({
    id: r.id,
    templateName: r.template_id ? (tname.get(r.template_id) ?? null) : null,
    client: { id: r.client_id, name: name.get(r.client_id) ?? "Ügyfél" },
    toEmail: r.to_email,
    subject: r.subject,
    body: r.body,
    status: r.status === "sending" ? "queued" : r.status,
    scheduledAt: r.scheduled_at,
    sentAt: r.sent_at,
    error: r.error,
  }));
}

export async function waitingCount(user: CurrentUser) {
  const supabase = await db();
  const { count } = await supabase.from("email_outbox").select("id", { count: "exact", head: true }).eq("organization_id", user.organization.id).eq("status", "awaiting_approval");
  return count ?? 0;
}

export async function updateOutbox(user: CurrentUser, id: string, patch: { subject?: string; body?: string; status?: "queued" | "cancelled" }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID.test(id)) return { ok: false, error: "Ismeretlen levél." };
  const supabase = await db();
  const row: Record<string, unknown> = {};
  if (patch.subject != null) row.subject = patch.subject.slice(0, 300);
  if (patch.body != null) row.body = patch.body.slice(0, 20_000);
  if (patch.status) row.status = patch.status;
  if (patch.status === "queued") row.error = null; // approved: the agent saw the note
  const { data, error } = await supabase
    .from("email_outbox")
    .update(row)
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .in("status", ["awaiting_approval", "queued", "failed"])
    .select("id");
  if (error) {
    console.error("outbox update failed", error.code);
    return { ok: false, error: "A módosítás nem sikerült. Próbáld újra." };
  }
  // Nothing changed: already sent, or a colleague's mail (managers may only cancel it).
  if (!data?.length) return { ok: false, error: "Ezt a levelet már nem lehet módosítani: elment, vagy egy kollégádé (azt csak visszavonni tudod)." };
  return { ok: true };
}

/** Sends one of the user's own queued messages now, from their mailbox. */
export async function sendOutboxItem(user: CurrentUser, id: string): Promise<{ ok: true } | { ok: false; error: string; busy?: boolean }> {
  if (!UUID.test(id)) return { ok: false, error: "Ismeretlen levél." };
  const supabase = await db();
  const { data: m } = await supabase
    .from("email_outbox")
    .select("id, client_id, property_id, to_email, subject, body, status")
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (m?.status === "sending") return { ok: false, error: "Ez a levél éppen most megy.", busy: true };
  if (!m || !SENDABLE.includes(m.status)) return { ok: false, error: "Ez a levél már nem küldhető." };
  // An AI paragraph that never got written is not sent as "[AI-bekezdés: …]".
  if (m.body.includes("[AI-bekezdés:")) {
    await supabase.from("email_outbox").update({ status: "awaiting_approval", error: AI_MISSING }).eq("id", id).eq("organization_id", user.organization.id).in("status", SENDABLE);
    return { ok: false, error: AI_MISSING };
  }
  // Claimed first: of the mail job and "Küldés most" (or two overlapping jobs), only one sends.
  const { data: claimed } = await supabase
    .from("email_outbox")
    .update({ status: "sending", error: null })
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .eq("user_id", user.id)
    .in("status", SENDABLE)
    .select("id");
  if (!claimed?.length) return { ok: false, error: "Ez a levél már elment, vagy éppen most megy.", busy: true };
  const r = await sendNewEmail(user, { to: m.to_email, subject: m.subject, body: m.body, clientId: m.client_id, propertyId: m.property_id, followUpDays: null, taskTitle: "" }, new Date()).catch(
    // Thrown, not returned: still released from "sending" below.
    (e): { ok: false; error: string } => {
      console.error("outbox send threw", e instanceof Error ? e.message : e);
      return { ok: false, error: "A levél küldése nem sikerült. Próbáld újra." };
    },
  );
  await supabase
    .from("email_outbox")
    .update(r.ok ? { status: "sent", sent_at: r.sentAt, error: null } : { status: "failed", error: r.error.slice(0, 500) })
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .eq("status", "sending");
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/**
 * Messages left in "sending" by a job that died mid-way. Whether they went is
 * unknown, so they are never retried by themselves: failed, with a note for
 * the agent to check their sent mail first. Returns how many.
 */
export async function releaseStuckSends(now: Date): Promise<number> {
  const supabase = await db();
  const { data } = await supabase
    .from("email_outbox")
    .update({ status: "failed", error: "A küldés félbeszakadt. Nézd meg az elküldött leveleid között, mielőtt újraküldöd." })
    .eq("status", "sending")
    .lt("updated_at", new Date(now.getTime() - STUCK_SENDING_MS).toISOString())
    .select("id");
  return data?.length ?? 0;
}
