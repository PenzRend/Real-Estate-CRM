import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPlainEmail } from "@/lib/mail/send";
import { asBackgroundJob } from "@/lib/supabase/db";
import { senderUser } from "@/lib/outreach/auto-accept";
import { codeFor, loadProspect } from "@/lib/outreach/prospect";
import { pilotCodesDue } from "@/lib/outreach/pilot-start";
import { fieldValues, renderTemplate } from "@/lib/outreach/template";

// The selected pilot testers get their sign-up codes on the start date: the
// "Pilot elfogadása" template (with {{kod}} and {{link}}), from the admin's
// own mailbox. Each person is claimed first (selected -> invited), so the
// morning job and the Admin button never send twice; a failed send puts them
// back to "selected" for the next try.

const DAY = 86_400_000;
const FOLLOW_UP_DAYS = 4;

export type PilotCodesResult =
  | { ok: true; sent: number; failed: number; waiting: number }
  | { ok: false; reason: "not_due" | "no_template" | "no_mailbox" | "none_selected" };

export async function sendPilotCodes(admin: SupabaseClient, origin: string, now = new Date(), opts: { force?: boolean } = {}): Promise<PilotCodesResult> {
  if (!opts.force) {
    const { data: settings } = await admin.from("outreach_settings").select("pilot_start_at").maybeSingle();
    if (!pilotCodesDue(settings?.pilot_start_at, now)) return { ok: false, reason: "not_due" };
  }
  const { data: selected } = await admin.from("outreach_prospects").select("id").eq("status", "selected").limit(500);
  if (!selected?.length) return { ok: false, reason: "none_selected" };
  const { data: tpl } = await admin.from("outreach_templates").select("id, subject, body").eq("purpose", "pilot_accept").maybeSingle();
  if (!tpl) return { ok: false, reason: "no_template" };
  const user = await senderUser(admin);
  if (!user) return { ok: false, reason: "no_mailbox" };

  let sent = 0;
  let failed = 0;
  for (const { id } of selected) {
    // Claim: only one sender gets this person.
    const { data: claimed } = await admin.from("outreach_prospects").update({ status: "invited" }).eq("id", id).eq("status", "selected").select("id");
    if (!claimed?.length) continue;
    const back = async () => {
      failed++;
      await admin.from("outreach_prospects").update({ status: "selected" }).eq("id", id).eq("status", "invited");
    };
    const p = await loadProspect(admin, id);
    const code = p ? await codeFor(admin, p) : null;
    if (!p || !code) {
      await back();
      continue;
    }
    const mail = renderTemplate(tpl, fieldValues({ fullName: p.full_name, agency: p.agency, city: p.city, personalNote: p.personal_note }, { code, origin }));
    if (mail.missing.length) {
      await back();
      continue;
    }
    const res = await asBackgroundJob(admin, () => sendPlainEmail(user, { to: p.email, subject: mail.subject, body: mail.body }, now)).catch(() => null);
    if (!res?.ok) {
      console.error("pilot code send failed", res && !res.ok ? res.error : "error");
      await back();
      continue;
    }
    const { error: logError } = await admin.from("outreach_messages").insert({
      prospect_id: p.id,
      template_id: tpl.id,
      direction: "outgoing",
      subject: mail.subject,
      body: mail.body,
      sent_at: res.sentAt,
      email_id: res.emailId,
    });
    if (logError) console.error("pilot code log failed", logError.code);
    await admin
      .from("outreach_prospects")
      .update({ last_contacted_at: res.sentAt, next_follow_up_at: new Date(now.getTime() + FOLLOW_UP_DAYS * DAY).toISOString() })
      .eq("id", p.id);
    sent++;
  }
  return { ok: true, sent, failed, waiting: selected.length - sent };
}
