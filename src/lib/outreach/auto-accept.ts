import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jobUser } from "@/lib/cron/job-user";
import { sendPlainEmail } from "@/lib/mail/send";
import { asBackgroundJob } from "@/lib/supabase/db";
import { codeFor, loadProspect } from "@/lib/outreach/prospect";
import { fieldValues, renderTemplate } from "@/lib/outreach/template";

// The first N pilot requests from the website get their invite at once: a
// sign-up code and the "Pilot elfogadása" template, sent from the admin's own
// mailbox. A slot is taken before sending and given back when the email
// cannot go out, so the request then simply waits for review.

const DAY = 86_400_000;
const FOLLOW_UP_DAYS = 4;

export type AutoAcceptResult =
  | { sent: true }
  | { sent: false; reason: "off" | "no_template" | "no_mailbox" | "missing_fields" | "send_failed" | "not_requested" };

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** The platform admin's account with a working mailbox, as a background job sees it. */
export async function senderUser(admin: SupabaseClient) {
  const emails = adminEmails();
  if (!emails.length) return null;
  const { data: profiles } = await admin.from("profiles").select("id").in("email", emails);
  const ids = (profiles ?? []).map((p) => p.id as string);
  if (!ids.length) return null;
  const { data: boxes } = await admin
    .from("mailboxes")
    .select("user_id, organization_id, status")
    .in("user_id", ids)
    .eq("status", "active")
    .limit(5);
  for (const b of boxes ?? []) {
    const user = await jobUser(admin, b.user_id as string, b.organization_id as string);
    if (user) return user;
  }
  return null;
}

export async function autoAcceptPilot(admin: SupabaseClient, prospectId: string, origin: string, now = new Date()): Promise<AutoAcceptResult> {
  const { data: tpl } = await admin.from("outreach_templates").select("id, subject, body").eq("purpose", "pilot_accept").maybeSingle();
  if (!tpl) return { sent: false, reason: "no_template" };
  const p = await loadProspect(admin, prospectId);
  if (!p || p.status !== "requested") return { sent: false, reason: "not_requested" };

  const { data: claimed, error: claimError } = await admin.rpc("claim_pilot_auto_accept");
  if (claimError || claimed !== true) return { sent: false, reason: "off" };
  const giveBack = async <R extends AutoAcceptResult>(r: R): Promise<R> => {
    await admin.rpc("release_pilot_auto_accept");
    return r;
  };

  const user = await senderUser(admin);
  if (!user) return giveBack({ sent: false, reason: "no_mailbox" });

  const code = await codeFor(admin, p);
  const mail = renderTemplate(tpl, fieldValues({ fullName: p.full_name, agency: p.agency, city: p.city, personalNote: p.personal_note }, { code, origin }));
  if (mail.missing.length || !code) return giveBack({ sent: false, reason: "missing_fields" });

  const sent = await asBackgroundJob(admin, () => sendPlainEmail(user, { to: p.email, subject: mail.subject, body: mail.body }, now)).catch(() => null);
  if (!sent?.ok) {
    console.error("pilot auto-accept send failed", sent && !sent.ok ? sent.error : "error");
    return giveBack({ sent: false, reason: "send_failed" });
  }

  const { error: logError } = await admin.from("outreach_messages").insert({
    prospect_id: p.id,
    template_id: tpl.id,
    direction: "outgoing",
    subject: mail.subject,
    body: mail.body,
    sent_at: sent.sentAt,
    email_id: sent.emailId,
  });
  if (logError) console.error("pilot auto-accept log failed", logError.code);
  const { error } = await admin
    .from("outreach_prospects")
    .update({
      status: "invited",
      auto_invited_at: sent.sentAt,
      last_contacted_at: sent.sentAt,
      next_follow_up_at: new Date(now.getTime() + FOLLOW_UP_DAYS * DAY).toISOString(),
    })
    .eq("id", p.id);
  if (error) console.error("pilot auto-accept status failed", error.code);
  return { sent: true };
}
