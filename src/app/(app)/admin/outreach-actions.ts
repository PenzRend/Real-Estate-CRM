"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { syncMailboxes } from "@/lib/mail/sync";
import { sendPlainEmail } from "@/lib/mail/send";
import { appOrigin } from "@/lib/origin";
import { outreachAdmin, PROSPECT_STATUSES, syncOutreach } from "@/lib/outreach/data";
import { fieldValues, parseProspectLines, renderTemplate, usedFields } from "@/lib/outreach/template";
import { codeFor, loadProspect } from "@/lib/outreach/prospect";
import { zonedLocalToUtc } from "@/lib/i18n/timezone";
import { sendPilotCodes } from "@/lib/outreach/pilot-codes";
import { templatePurposeProblem as purposeProblem } from "@/lib/outreach/pilot-start";

type Result = { ok: true } | { ok: false; error: string };
const DENIED = { ok: false as const, error: "Ehhez nincs jogosultságod." };
const FAILED = { ok: false as const, error: "A mentés nem sikerült. Próbáld újra." };
const UUID = z.uuid();
const DAY = 86_400_000;
/** Days after a sent email when the prospect shows up as due for a follow-up. */
const FOLLOW_UP_DAYS = 4;

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

// ---------------------------------------------------------------- templates

const templateSchema = z.object({
  name: z.string().trim().min(1, "Adj nevet a sablonnak.").max(100),
  subject: z.string().trim().min(1, "Add meg a tárgyat.").max(300),
  body: z.string().trim().min(1, "Írd meg a levél szövegét.").max(10_000),
  /** Used when selecting, declining or (on the start date) inviting pilot testers (one template each). */
  purpose: z.enum(["pilot_accept", "pilot_decline", "pilot_selected", "pilot_received"]).nullable().default(null),
});


export async function saveTemplateAction(id: string | null, input: z.input<typeof templateSchema>): Promise<Result & { id?: string }> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (id && !UUID.safeParse(id).success) return FAILED;
  const problem = purposeProblem(parsed.data.purpose, parsed.data.subject, parsed.data.body);
  if (problem) return { ok: false, error: problem };
  // One template per purpose: the previous one goes back to general use.
  if (parsed.data.purpose) {
    let clear = ctx.admin.from("outreach_templates").update({ purpose: null }).eq("purpose", parsed.data.purpose);
    if (id) clear = clear.neq("id", id);
    const { error: clearError } = await clear;
    if (clearError) return FAILED;
  }
  const q = id
    ? ctx.admin.from("outreach_templates").update(parsed.data).eq("id", id).select("id").single()
    : ctx.admin.from("outreach_templates").insert(parsed.data).select("id").single();
  const { data, error } = await q;
  if (error) return FAILED;
  refresh();
  return { ok: true, id: data.id };
}

export async function deleteTemplateAction(id: string): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  if (!UUID.safeParse(id).success) return FAILED;
  const { error } = await ctx.admin.from("outreach_templates").delete().eq("id", id);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------- prospects

const prospectSchema = z.object({
  fullName: z.string().trim().min(1, "Add meg a nevet.").max(200),
  email: z.string().trim().toLowerCase().email("Érvénytelen e-mail-cím.").max(320),
  phone: opt(50),
  agency: opt(200),
  city: opt(100),
  source: opt(200),
  personalNote: opt(1000),
  notes: opt(5000),
});

const toRow = (p: z.output<typeof prospectSchema>) => ({
  full_name: p.fullName,
  email: p.email,
  phone: p.phone,
  agency: p.agency,
  city: p.city,
  source: p.source,
  personal_note: p.personalNote,
  notes: p.notes,
});

export async function saveProspectAction(id: string | null, input: z.input<typeof prospectSchema>): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = prospectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (id && !UUID.safeParse(id).success) return FAILED;
  const { error } = id
    ? await ctx.admin.from("outreach_prospects").update(toRow(parsed.data)).eq("id", id)
    : await ctx.admin.from("outreach_prospects").insert(toRow(parsed.data));
  if (error) return error.code === "23505" ? { ok: false, error: "Ezzel az e-mail-címmel már van kapcsolat a listában." } : FAILED;
  refresh();
  return { ok: true };
}

/** Pasted lines (név; e-mail; iroda; város; személyes sor). Addresses already on the list are skipped. */
export async function importProspectsAction(text: string, source: string): Promise<{ ok: true; added: number; skipped: number; errors: string[] } | { ok: false; error: string }> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  if (typeof text !== "string" || text.length > 200_000) return { ok: false, error: "Túl hosszú lista." };
  const { rows, errors } = parseProspectLines(text);
  if (!rows.length) return { ok: false, error: errors[0] ?? "Nincs beolvasható sor." };
  const src = typeof source === "string" ? source.trim().slice(0, 200) || null : null;
  const { data, error } = await ctx.admin
    .from("outreach_prospects")
    .upsert(
      rows.map((r) => ({ full_name: r.fullName, email: r.email, agency: r.agency?.slice(0, 200) ?? null, city: r.city?.slice(0, 100) ?? null, personal_note: r.personalNote?.slice(0, 1000) ?? null, source: src })),
      { onConflict: "email", ignoreDuplicates: true },
    )
    .select("id");
  if (error) return FAILED;
  refresh();
  return { ok: true, added: data?.length ?? 0, skipped: rows.length - (data?.length ?? 0), errors };
}

const updateSchema = z.object({
  status: z.enum(PROSPECT_STATUSES).optional(),
  notes: opt(5000).optional(),
  /** Budapest wall-clock "YYYY-MM-DDTHH:mm", or "" to clear. */
  nextFollowUpAt: z.string().max(20).optional(),
});

export async function updateProspectAction(id: string, input: z.input<typeof updateSchema>): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success || !UUID.safeParse(id).success) return FAILED;
  const patch: Record<string, unknown> = {};
  if (parsed.data.status) patch.status = parsed.data.status;
  if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;
  if (parsed.data.nextFollowUpAt !== undefined) {
    const at = parsed.data.nextFollowUpAt ? zonedLocalToUtc(parsed.data.nextFollowUpAt) : null;
    if (parsed.data.nextFollowUpAt && !at) return { ok: false, error: "Érvénytelen időpont." };
    patch.next_follow_up_at = at;
  }
  if (!Object.keys(patch).length) return { ok: true };
  const { error } = await ctx.admin.from("outreach_prospects").update(patch).eq("id", id);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

export async function deleteProspectAction(id: string): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  if (!UUID.safeParse(id).success) return FAILED;
  const { error } = await ctx.admin.from("outreach_prospects").delete().eq("id", id);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------- sending

export type Preview = { ok: true; to: string; subject: string; body: string; missing: string[] } | { ok: false; error: string };

/** The template filled in for one prospect, to read and edit before sending. */
export async function previewOutreachAction(prospectId: string, templateId: string): Promise<Preview> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  if (!UUID.safeParse(prospectId).success || !UUID.safeParse(templateId).success) return FAILED;
  const [p, t] = await Promise.all([
    loadProspect(ctx.admin, prospectId),
    ctx.admin.from("outreach_templates").select("subject, body").eq("id", templateId).maybeSingle(),
  ]);
  if (!p || !t.data) return { ok: false, error: "A kapcsolat vagy a sablon nem található." };
  const needsCode = usedFields(t.data.subject, t.data.body).some((f) => f === "kod" || f === "link");
  const code = needsCode ? await codeFor(ctx.admin, p) : null;
  if (needsCode && !code) return { ok: false, error: "A meghívókód elkészítése nem sikerült. Próbáld újra." };
  const r = renderTemplate(t.data, fieldValues({ fullName: p.full_name, agency: p.agency, city: p.city, personalNote: p.personal_note }, { code, origin: await appOrigin() }));
  return { ok: true, to: p.email, ...r };
}

const sendSchema = z.object({
  prospectId: z.uuid(),
  templateId: z.uuid().nullable(),
  subject: z.string().trim().min(1, "Add meg a tárgyat.").max(300),
  body: z.string().trim().min(1, "A levél üres.").max(10_000),
});

/** Sends one outreach email (already previewed and possibly edited) from the admin's mailbox. */
export async function sendOutreachAction(input: z.input<typeof sendSchema>): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = sendSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { prospectId, templateId, subject, body } = parsed.data;
  if (/\{\{\s*[a-zA-Z_]+\s*\}\}/.test(`${subject}\n${body}`)) return { ok: false, error: "Maradt kitöltetlen {{mező}} a levélben." };
  const [p, tpl] = await Promise.all([
    loadProspect(ctx.admin, prospectId),
    templateId ? ctx.admin.from("outreach_templates").select("purpose").eq("id", templateId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!p) return { ok: false, error: "A kapcsolat nem található." };
  if (p.status === "bounced") return { ok: false, error: "Ez a cím hibásnak van jelölve. Javítsd, mielőtt újra írsz." };

  const now = new Date();
  const sent = await sendPlainEmail(ctx.user, { to: p.email, subject, body }, now);
  if (!sent.ok) return { ok: false, error: sent.error };

  const { error } = await ctx.admin.from("outreach_messages").insert({
    prospect_id: p.id,
    template_id: templateId,
    direction: "outgoing",
    subject,
    body,
    sent_at: sent.sentAt,
    email_id: sent.emailId,
  });
  if (error) console.error("outreach message log failed", error.code);
  await ctx.admin
    .from("outreach_prospects")
    .update({
      status: nextStatus(p.status, tpl.data?.purpose ?? null),
      last_contacted_at: sent.sentAt,
      // A declined request needs no follow-up; a selected one waits for its code on the start date.
      next_follow_up_at: ["pilot_decline", "pilot_selected", "pilot_received"].includes(tpl.data?.purpose ?? "") ? null : new Date(now.getTime() + FOLLOW_UP_DAYS * DAY).toISOString(),
    })
    .eq("id", p.id);
  refresh();
  return { ok: true };
}

/** The contact's status after an email: a selected tester is "selected", an invited one "invited", a declined one "declined". */
function nextStatus(current: string, purpose: string | null): string {
  if (purpose === "pilot_selected") return current === "signed_up" || current === "invited" ? current : "selected";
  if (purpose === "pilot_accept") return current === "signed_up" ? current : "invited";
  if (purpose === "pilot_decline") return "declined";
  return current === "new" || current === "requested" ? "contacted" : current;
}

const autoAcceptSchema = z.object({
  enabled: z.boolean(),
  limit: z.number().int().min(0, "Legalább 0.").max(1000, "Legfeljebb 1000."),
  /** Start counting again from zero. */
  resetUsed: z.boolean().default(false),
});

/** Automatic invites for website pilot requests: switch, how many, start over. */
export async function saveAutoAcceptAction(input: z.input<typeof autoAcceptSchema>): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = autoAcceptSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { enabled, limit, resetUsed } = parsed.data;
  const { error } = await ctx.admin
    .from("outreach_settings")
    .update({ auto_accept_enabled: enabled, auto_accept_limit: limit, ...(resetUsed ? { auto_accept_used: 0 } : {}) })
    .eq("id", true);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

const pilotStartSchema = z.object({
  /** Budapest wall clock, "2027-01-15T10:00", or empty: codes only by hand. */
  start: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/, "Adj meg egy dátumot és időt."),
});

/** When the selected testers get their codes automatically (the every-few-minutes job sends them from then on). */
export async function savePilotStartAction(input: z.input<typeof pilotStartSchema>): Promise<Result> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = pilotStartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const at = parsed.data.start ? zonedLocalToUtc(parsed.data.start) : null;
  if (parsed.data.start && !at) return { ok: false, error: "Érvénytelen dátum." };
  const { error } = await ctx.admin.from("outreach_settings").update({ pilot_start_at: at }).eq("id", true);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

const CODE_ERRORS = {
  no_template: "Nincs „Pilot elfogadása” sablon (a {{kod}} mezővel). Hozd létre lent, a Sablonoknál.",
  no_mailbox: "Nincs csatlakoztatott, küldésre jogosult postafiókod.",
  none_selected: "Nincs kiválasztott tesztelő, aki még nem kapott kódot.",
  not_due: "Még nincs itt a kezdés ideje.",
} as const;

/** "Kódok kiküldése most": the selected testers' codes, without waiting for the start date. */
export async function sendPilotCodesNowAction(): Promise<{ ok: true; sent: number; failed: number } | { ok: false; error: string }> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const r = await sendPilotCodes(ctx.admin, await appOrigin(), new Date(), { force: true }).catch((e) => {
    console.error("pilot codes now failed", e instanceof Error ? e.message : e);
    return null;
  });
  refresh();
  if (!r) return { ok: false, error: "A küldés nem sikerült. Próbáld újra." };
  return r.ok ? { ok: true, sent: r.sent, failed: r.failed } : { ok: false, error: CODE_ERRORS[r.reason] };
}

/** "Frissítés": fetch new mail now, then match replies and sign-ups. */
export async function refreshOutreachAction(): Promise<{ ok: true; found: number; mailError: string | null } | { ok: false; error: string }> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const mail = await syncMailboxes(ctx.user).catch((e) => ({ stored: 0, errors: [e instanceof Error ? e.message : "hiba"] }));
  try {
    const found = await syncOutreach(ctx.admin, ctx.user);
    refresh();
    return { ok: true, found, mailError: mail.errors[0] ?? null };
  } catch (e) {
    console.error("outreach refresh failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "A frissítés nem sikerült. Próbáld újra." };
  }
}
