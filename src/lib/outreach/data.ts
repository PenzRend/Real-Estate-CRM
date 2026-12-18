import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPlatformAdmin } from "@/lib/admin";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMailbox } from "@/lib/mail/sync";

// The admin's outreach: prospects, templates and the emails exchanged. All of
// it goes through the service key after the platform-admin check. Emails are
// found in the admin's own mailbox (sent from the outreach page, or from
// Gmail directly, and the replies, once the mailbox sync has stored them).

export const PROSPECT_STATUSES = ["requested", "selected", "new", "contacted", "invited", "replied", "interested", "meeting", "signed_up", "not_interested", "declined", "bounced"] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export const prospectStatusLabels: Record<ProspectStatus, string> = {
  requested: "Pilot igénylés",
  selected: "Kiválasztva",
  new: "Új",
  invited: "Meghívva",
  declined: "Elutasítva",
  contacted: "Megkeresve",
  replied: "Válaszolt",
  interested: "Érdeklődik",
  meeting: "Egyeztetés",
  signed_up: "Regisztrált",
  not_interested: "Nem érdekli",
  bounced: "Hibás cím",
};

export type TemplatePurpose = "pilot_accept" | "pilot_decline" | "pilot_selected" | "pilot_received";
export type OutreachTemplate = { id: string; name: string; subject: string; body: string; purpose: TemplatePurpose | null; updatedAt: string };

export type OutreachMessage = { id: string; direction: "outgoing" | "incoming"; subject: string | null; body: string | null; sentAt: string; templateName: string | null };

export type Prospect = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  agency: string | null;
  city: string | null;
  source: string | null;
  personalNote: string | null;
  notes: string | null;
  status: ProspectStatus;
  code: string | null;
  codeUsedAt: string | null;
  lastContactedAt: string | null;
  repliedAt: string | null;
  nextFollowUpAt: string | null;
  createdAt: string;
  requestedAt: string | null;
  requestMessage: string | null;
  /** When the website request got its invite automatically (one of the first N). */
  autoInvitedAt: string | null;
  /** When the applicant accepted the pilot terms on the form, and which wording. */
  termsAcceptedAt: string | null;
  termsVersion: string | null;
  sentCount: number;
  messages: OutreachMessage[];
};

/** The service client for the platform admin (with the user), else null. */
export async function outreachAdmin(): Promise<{ admin: SupabaseClient; user: CurrentUser } | null> {
  const user = await getCurrentUser();
  if (!isPlatformAdmin(user)) return null;
  const admin = createAdminClient();
  return admin ? { admin, user } : null;
}

const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * Brings the prospects up to date from the admin's mailbox and the sign-up
 * codes: logs emails to and from them not yet logged, marks who answered and
 * who signed up. Returns how many new emails were found.
 */
export async function syncOutreach(admin: SupabaseClient, user: CurrentUser): Promise<number> {
  const { data: prospects, error } = await admin
    .from("outreach_prospects")
    .select("id, email, status, last_contacted_at, replied_at, signup_code_id")
    .limit(5000);
  if (error) throw new Error(`Failed to load prospects: ${error.message}`);
  if (!prospects?.length) return 0;
  const byEmail = new Map(prospects.map((p) => [p.email as string, p]));
  const addresses = [...byEmail.keys()];

  // The admin's stored mail with these addresses (the sync keeps it: see outreachAddresses).
  type Row = { id: string; direction: "incoming" | "outgoing"; from_email: string | null; to_emails: string[] | null; subject: string | null; body_text: string | null; snippet: string | null; received_at: string };
  const cols = "id, direction, from_email, to_emails, subject, body_text, snippet, received_at";
  const found = new Map<string, Row>();
  for (const part of chunk(addresses, 100)) {
    const [incoming, outgoing] = await Promise.all([
      admin.from("emails").select(cols).eq("user_id", user.id).eq("direction", "incoming").in("from_email", part).limit(2000),
      admin.from("emails").select(cols).eq("user_id", user.id).eq("direction", "outgoing").overlaps("to_emails", part).limit(2000),
    ]);
    for (const r of [incoming, outgoing]) {
      if (r.error) throw new Error(`Failed to load emails: ${r.error.message}`);
      for (const e of (r.data ?? []) as Row[]) found.set(e.id, e);
    }
  }

  const { data: logged } = found.size
    ? await admin.from("outreach_messages").select("email_id").in("email_id", [...found.keys()])
    : { data: [] as { email_id: string }[] };
  const known = new Set((logged ?? []).map((m) => m.email_id));
  const inserts: Record<string, unknown>[] = [];
  for (const e of found.values()) {
    if (known.has(e.id)) continue;
    const who = e.direction === "incoming" ? [e.from_email?.toLowerCase() ?? ""] : (e.to_emails ?? []).map((t) => t.toLowerCase());
    for (const address of who) {
      const p = byEmail.get(address);
      if (!p) continue;
      inserts.push({
        prospect_id: p.id,
        direction: e.direction,
        subject: e.subject?.slice(0, 1000) ?? null,
        body: (e.body_text ?? e.snippet ?? "").slice(0, 20_000) || null,
        sent_at: e.received_at,
        email_id: e.id,
      });
      break; // One prospect per email (unique email_id).
    }
  }
  if (inserts.length) {
    const { error: insertError } = await admin.from("outreach_messages").upsert(inserts, { onConflict: "email_id", ignoreDuplicates: true });
    if (insertError) throw new Error(`Failed to log emails: ${insertError.message}`);
  }

  // Every prospect's state from all logged messages and their code.
  const ids = prospects.map((p) => p.id);
  const lastOut = new Map<string, string>();
  const lastIn = new Map<string, string>();
  for (const part of chunk(ids, 200)) {
    const { data: msgs } = await admin.from("outreach_messages").select("prospect_id, direction, sent_at, email_id").in("prospect_id", part).limit(10_000);
    for (const m of msgs ?? []) {
      // The website request form is logged without an email: it is not a reply.
      if (m.direction === "incoming" && !m.email_id) continue;
      const map = m.direction === "incoming" ? lastIn : lastOut;
      if (!map.has(m.prospect_id) || map.get(m.prospect_id)! < m.sent_at) map.set(m.prospect_id, m.sent_at);
    }
  }
  const codeIds = prospects.map((p) => p.signup_code_id).filter(Boolean) as string[];
  const usedCodes = new Set<string>();
  for (const part of chunk(codeIds, 200)) {
    const { data: codes } = await admin.from("signup_codes").select("id, used_at").in("id", part);
    for (const c of codes ?? []) if (c.used_at) usedCodes.add(c.id);
  }

  for (const p of prospects) {
    const out = lastOut.get(p.id) ?? null;
    const inc = lastIn.get(p.id) ?? null;
    const patch: Record<string, unknown> = {};
    const lastContact = [out, inc, p.last_contacted_at].filter(Boolean).sort().at(-1) ?? null;
    if (lastContact && lastContact !== p.last_contacted_at) patch.last_contacted_at = lastContact;
    if (inc && inc !== p.replied_at) patch.replied_at = inc;
    let status = p.status as ProspectStatus;
    if (p.signup_code_id && usedCodes.has(p.signup_code_id)) status = "signed_up";
    else if (inc && (status === "new" || status === "contacted")) status = "replied";
    else if (out && status === "new") status = "contacted";
    if (status !== p.status) patch.status = status;
    // An answer or a sign-up ends the follow-up date set at sending.
    if (patch.status === "replied" || patch.status === "signed_up") patch.next_follow_up_at = null;
    if (Object.keys(patch).length) await admin.from("outreach_prospects").update(patch).eq("id", p.id);
  }
  return inserts.length;
}

/** Automatic invites for website pilot requests: on/off, how many in all, how many went out. */
export type AutoAccept = { enabled: boolean; limit: number; used: number };

/** When the selected testers get their codes (by the morning job), or null: only by hand. */
export type PilotStart = { at: string | null };

export async function listOutreach(): Promise<{
  templates: OutreachTemplate[];
  prospects: Prospect[];
  mailbox: { address: string; canSend: boolean; status: string } | null;
  autoAccept: AutoAccept | null;
  pilotStart: PilotStart | null;
  /** Whether the application confirmation can go out (a Brevo key is set). */
  confirmationReady: boolean;
  syncError: boolean;
  now: number;
} | null> {
  const ctx = await outreachAdmin();
  if (!ctx) return null;
  const { admin, user } = ctx;
  let syncError = false;
  await syncOutreach(admin, user).catch((e) => {
    console.error("outreach sync failed", e instanceof Error ? e.message : e);
    syncError = true;
  });

  const [templates, prospects, mailbox, settings] = await Promise.all([
    admin.from("outreach_templates").select("id, name, subject, body, purpose, updated_at").order("created_at"),
    admin
      .from("outreach_prospects")
      .select("id, full_name, email, phone, agency, city, source, personal_note, notes, status, signup_code_id, last_contacted_at, replied_at, next_follow_up_at, created_at, requested_at, request_message, auto_invited_at, pilot_terms_accepted_at, pilot_terms_version")
      .order("created_at", { ascending: false })
      .limit(2000),
    getMailbox(user).catch(() => null),
    admin.from("outreach_settings").select("auto_accept_enabled, auto_accept_limit, auto_accept_used, pilot_start_at").maybeSingle(),
  ]);
  if (templates.error) throw new Error(`Failed to load templates: ${templates.error.message}`);
  if (prospects.error) throw new Error(`Failed to load prospects: ${prospects.error.message}`);
  const rows = prospects.data ?? [];

  const ids = rows.map((p) => p.id);
  const messages = new Map<string, OutreachMessage[]>();
  const templateName = new Map((templates.data ?? []).map((t) => [t.id, t.name]));
  for (const part of chunk(ids, 200)) {
    const { data } = await admin
      .from("outreach_messages")
      .select("id, prospect_id, template_id, direction, subject, body, sent_at")
      .in("prospect_id", part)
      .order("sent_at", { ascending: false })
      .limit(10_000);
    for (const m of data ?? []) {
      const list = messages.get(m.prospect_id) ?? [];
      list.push({ id: m.id, direction: m.direction, subject: m.subject, body: m.body, sentAt: m.sent_at, templateName: m.template_id ? (templateName.get(m.template_id) ?? null) : null });
      messages.set(m.prospect_id, list);
    }
  }
  const codeIds = rows.map((p) => p.signup_code_id).filter(Boolean) as string[];
  const codes = new Map<string, { code: string; used_at: string | null }>();
  for (const part of chunk(codeIds, 200)) {
    const { data } = await admin.from("signup_codes").select("id, code, used_at").in("id", part);
    for (const c of data ?? []) codes.set(c.id, { code: c.code, used_at: c.used_at });
  }

  return {
    templates: (templates.data ?? []).map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body, purpose: t.purpose ?? null, updatedAt: t.updated_at })),
    prospects: rows.map((p) => {
      const msgs = messages.get(p.id) ?? [];
      const code = p.signup_code_id ? codes.get(p.signup_code_id) : undefined;
      return {
        id: p.id,
        fullName: p.full_name,
        email: p.email,
        phone: p.phone,
        agency: p.agency,
        city: p.city,
        source: p.source,
        personalNote: p.personal_note,
        notes: p.notes,
        status: p.status,
        code: code?.code ?? null,
        codeUsedAt: code?.used_at ?? null,
        lastContactedAt: p.last_contacted_at,
        repliedAt: p.replied_at,
        nextFollowUpAt: p.next_follow_up_at,
        createdAt: p.created_at,
        requestedAt: p.requested_at,
        requestMessage: p.request_message,
        autoInvitedAt: p.auto_invited_at,
        termsAcceptedAt: p.pilot_terms_accepted_at,
        termsVersion: p.pilot_terms_version,
        sentCount: msgs.filter((m) => m.direction === "outgoing").length,
        messages: msgs,
      };
    }),
    mailbox: mailbox ? { address: mailbox.email_address, canSend: mailbox.can_send, status: mailbox.status } : null,
    autoAccept: settings.data
      ? { enabled: settings.data.auto_accept_enabled, limit: settings.data.auto_accept_limit, used: settings.data.auto_accept_used }
      : null,
    pilotStart: settings.data ? { at: settings.data.pilot_start_at ?? null } : null,
    confirmationReady: Boolean(process.env.BREVO_API_KEY),
    syncError,
    now: Date.now(),
  };
}
