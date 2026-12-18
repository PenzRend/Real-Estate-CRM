"use server";

import { after } from "next/server";
import { z } from "zod";
import { appOrigin } from "@/lib/origin";
import { adminEmails, autoAcceptPilot, type AutoAcceptResult } from "@/lib/outreach/auto-accept";
import { pushToUser } from "@/lib/push/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { asBackgroundJob } from "@/lib/supabase/db";
import { PILOT_ACKS, PILOT_TERMS_VERSION } from "@/lib/outreach/pilot-terms";
import { pilotReceivedEmail } from "@/lib/outreach/pilot-received";
import { brevoConfigured, sendBrevoEmail } from "@/lib/email/brevo";

// The landing page's pilot application (two pages: details, then what happens
// next and the acknowledgments). Anyone can send it, so it
// writes with the service key after its own checks: a hidden trap field, a
// minimum fill time, a cap on requests per hour, and one request per address
// a day. The request joins the admin's outreach contacts (Admin → Megkeresések)
// and waits for the admin's review (automatic invites are off by default).
// The acknowledgments are required, and the accepted wording's version is
// stored with the request. Someone waiting for review gets a confirmation
// email through Brevo ("Pilot visszaigazolás" template, or the built-in text).

/** `step`: which page of the form the error belongs to. */
export type PilotRequestState = { ok: true } | { ok: false; error: string; step?: 1 | 2; fields?: Record<string, string> } | null;

const MIN_FILL_MS = 2500;
const HOURLY_CAP = 30;
const DAY = 86_400_000;

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "Túl hosszú.")
    .transform((v) => v || null);

const schema = z.object({
  fullName: z.string().trim().min(2, "Add meg a neved.").max(200, "Túl hosszú."),
  email: z.string().trim().toLowerCase().email("Adj meg egy érvényes e-mail-címet.").max(320),
  phone: opt(50),
  agency: opt(200),
  city: opt(100),
  message: z.string().trim().min(10, "Írd le pár szóban, mire használnád a Flaviót.").max(2000, "Túl hosszú."),
});

export async function requestPilotAction(_prev: PilotRequestState, form: FormData): Promise<PilotRequestState> {
  const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  const fields: Record<string, string> = { fullName: get("fullName"), email: get("email"), phone: get("phone"), agency: get("agency"), city: get("city"), message: get("message") };
  for (const k of ["consent", ...PILOT_ACKS.map((a) => a.name)]) fields[k] = get(k);

  // Bots: the hidden field is filled, or the form came back faster than a person types.
  const started = Number(get("started"));
  if (get("website") || !Number.isFinite(started) || Date.now() - started < MIN_FILL_MS) return { ok: true };

  const parsed = schema.safeParse(fields);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, step: 1, fields };
  const missingAck = PILOT_ACKS.find((a) => get(a.name) !== "on");
  if (missingAck) return { ok: false, error: missingAck.error, step: 2, fields };
  if (get("consent") !== "on") return { ok: false, error: "A jelentkezéshez fogadd el az adatkezelési tájékoztatót.", step: 2, fields };
  const d = parsed.data;

  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "A jelentkezés most nem fogadható. Írj nekünk e-mailt.", fields };
  const now = new Date();
  const nowIso = now.toISOString();

  const { count } = await admin
    .from("outreach_prospects")
    .select("id", { count: "exact", head: true })
    .gte("requested_at", new Date(now.getTime() - 3_600_000).toISOString());
  if ((count ?? 0) >= HOURLY_CAP) return { ok: false, error: "Most nagyon sok jelentkezés érkezik. Próbáld újra egy óra múlva, vagy írj nekünk e-mailt.", fields };

  const { data: existing, error: findError } = await admin
    .from("outreach_prospects")
    .select("id, status, requested_at, phone, agency, city")
    .eq("email", d.email)
    .maybeSingle();
  if (findError) return failed(fields, findError.code);

  // Sent twice: the first one counts.
  if (existing?.requested_at && now.getTime() - Date.parse(existing.requested_at) < DAY) return { ok: true };

  let prospectId: string;
  let waiting = true;
  if (existing) {
    const { error } = await admin
      .from("outreach_prospects")
      .update({
        requested_at: nowIso,
        request_message: d.message,
        pilot_terms_version: PILOT_TERMS_VERSION,
        pilot_terms_accepted_at: nowIso,
        phone: existing.phone ?? d.phone,
        agency: existing.agency ?? d.agency,
        city: existing.city ?? d.city,
        // Someone already invited or using Flavio keeps their status.
        ...(["new", "contacted", "replied", "interested", "not_interested", "declined"].includes(existing.status) ? { status: "requested", next_follow_up_at: null } : {}),
      })
      .eq("id", existing.id);
    if (error) return failed(fields, error.code);
    prospectId = existing.id;
    waiting = ["requested", "new", "contacted", "replied", "interested", "not_interested", "declined"].includes(existing.status);
  } else {
    const { data, error } = await admin
      .from("outreach_prospects")
      .insert({
        full_name: d.fullName,
        email: d.email,
        phone: d.phone,
        agency: d.agency,
        city: d.city,
        source: "Weboldal – pilot igénylés",
        status: "requested",
        requested_at: nowIso,
        request_message: d.message,
        pilot_terms_version: PILOT_TERMS_VERSION,
        pilot_terms_accepted_at: nowIso,
      })
      .select("id")
      .single();
    if (error) return failed(fields, error.code);
    prospectId = data.id;
  }

  const { error: logError } = await admin.from("outreach_messages").insert({
    prospect_id: prospectId,
    direction: "incoming",
    subject: "Pilot igénylés a weboldalon",
    body: [d.message, [d.agency, d.city, d.phone].filter(Boolean).join(" · ")].filter(Boolean).join("\n\n") || null,
    sent_at: nowIso,
  });
  if (logError) console.error("pilot request log failed", logError.code);

  // After the answer has gone back: the confirmation, the automatic invite while slots last (off by default),
  // then a phone notification for the admin.
  const origin = await appOrigin().catch(() => "https://www.flavio.hu");
  after(async () => {
    const confirmed = waiting
      ? await sendConfirmation(admin, prospectId, { fullName: d.fullName, email: d.email, agency: d.agency, city: d.city }, origin, now).catch((e) => {
          console.error("pilot confirmation failed", e instanceof Error ? e.message : e);
          return false;
        })
      : null;
    const auto: AutoAcceptResult = waiting
      ? await autoAcceptPilot(admin, prospectId, origin).catch((e) => {
          console.error("pilot auto-accept failed", e instanceof Error ? e.message : e);
          return { sent: false, reason: "send_failed" } as const;
        })
      : { sent: false, reason: "not_requested" };
    await notifyAdmins(admin, d.fullName, d.agency, auto, confirmed).catch((e) => console.error("pilot request push failed", e instanceof Error ? e.message : e));
  });
  return { ok: true };
}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/** "Megkaptam a jelentkezésed" through Brevo, logged in the contact's history. False: not sent (no key, or Brevo failed). */
async function sendConfirmation(
  admin: Admin,
  prospectId: string,
  a: { fullName: string; email: string; agency: string | null; city: string | null },
  origin: string,
  now: Date,
): Promise<boolean> {
  if (!brevoConfigured()) return false;
  const { data: tpl } = await admin.from("outreach_templates").select("id, subject, body").eq("purpose", "pilot_received").maybeSingle();
  const mail = pilotReceivedEmail(tpl, a, { origin, acceptedAt: now });
  const sent = await sendBrevoEmail({ to: { email: a.email, name: a.fullName }, subject: mail.subject, text: mail.text });
  if (!sent.ok) {
    console.error("pilot confirmation not sent", sent.error);
    return false;
  }
  const { error } = await admin.from("outreach_messages").insert({
    prospect_id: prospectId,
    template_id: mail.usedTemplate ? (tpl?.id ?? null) : null,
    direction: "outgoing",
    subject: mail.subject,
    body: mail.text,
    sent_at: new Date().toISOString(),
  });
  if (error) console.error("pilot confirmation log failed", error.code);
  return true;
}

function failed(fields: Record<string, string>, code: string | undefined): PilotRequestState {
  console.error("pilot request failed", code);
  return { ok: false, error: "A jelentkezést most nem sikerült elküldeni. Próbáld újra pár perc múlva.", fields };
}

const AUTO_NOTES: Partial<Record<AutoAcceptResult extends { reason: infer R } ? R & string : never, string>> = {
  no_template: "Nincs „Pilot elfogadása” sablon, ezért nem ment ki automatikusan.",
  no_mailbox: "A postafiókod nincs csatlakoztatva, ezért nem ment ki automatikusan.",
  send_failed: "Az automatikus meghívó nem ment ki, nézd meg.",
  missing_fields: "A sablonban kitöltetlen mező maradt, ezért nem ment ki automatikusan.",
};

async function notifyAdmins(admin: Admin, name: string, agency: string | null, auto: AutoAcceptResult, confirmed: boolean | null) {
  const emails = adminEmails();
  if (!emails.length) return;
  const who = agency ? `${name} (${agency})` : name;
  const note = auto.sent ? null : AUTO_NOTES[auto.reason as keyof typeof AUTO_NOTES];
  const title = auto.sent ? "Új pilot: meghívó elküldve" : "Új pilot jelentkezés";
  const unconfirmed = confirmed === false ? "A visszaigazoló e-mail nem ment ki (Brevo)." : null;
  const body = auto.sent ? `${who} automatikusan megkapta a meghívókódot.` : [who, note, unconfirmed].filter(Boolean).join(" – ");
  const { data } = await admin.from("profiles").select("id").in("email", emails);
  await asBackgroundJob(admin, async () => {
    for (const p of data ?? []) {
      await pushToUser(p.id, { title, body, url: "/admin?tab=megkeresesek", tag: "pilot-request" });
    }
  });
}
