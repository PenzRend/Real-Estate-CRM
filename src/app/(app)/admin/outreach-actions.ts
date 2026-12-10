"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { newSignupCode } from "@/lib/admin";
import { syncMailboxes } from "@/lib/mail/sync";
import { sendPlainEmail } from "@/lib/mail/send";
import { appOrigin } from "@/lib/origin";
import { outreachAdmin, PROSPECT_STATUSES, syncOutreach } from "@/lib/outreach/data";
import { fieldValues, parseProspectLines, renderTemplate, usedFields } from "@/lib/outreach/template";
import { zonedLocalToUtc } from "@/lib/i18n/timezone";
import type { SupabaseClient } from "@supabase/supabase-js";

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
  /** Used when accepting or declining a pilot request from the website (one template each). */
  purpose: z.enum(["pilot_accept", "pilot_decline"]).nullable().default(null),
});

export async function saveTemplateAction(id: string | null, input: z.input<typeof templateSchema>): Promise<Result & { id?: string }> {
  const ctx = await outreachAdmin();
  if (!ctx) return DENIED;
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (id && !UUID.safeParse(id).success) return FAILED;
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

type ProspectRow = { id: string; full_name: string; email: string; agency: string | null; city: string | null; personal_note: string | null; status: string; signup_code_id: string | null };

async function loadProspect(admin: SupabaseClient, id: string) {
  const { data } = await admin
    .from("outreach_prospects")
    .select("id, full_name, email, agency, city, personal_note, status, signup_code_id")
    .eq("id", id)
    .maybeSingle();
  return data as ProspectRow | null;
}

/** The prospect's sign-up code; made (not locked to an address, 60 days) on first need. */
async function codeFor(admin: SupabaseClient, p: ProspectRow): Promise<string | null> {
  if (p.signup_code_id) {
    const { data } = await admin.from("signup_codes").select("code").eq("id", p.signup_code_id).maybeSingle();
    if (data) return data.code;
  }
  for (let i = 0; i < 3; i++) {
    const code = newSignupCode();
    const { data, error } = await admin
      .from("signup_codes")
      .insert({ code, note: `Megkeresés: ${p.full_name}`.slice(0, 200), email: null })
      .select("id")
      .single();
    if (!error) {
      await admin.from("outreach_prospects").update({ signup_code_id: data.id }).eq("id", p.id);
      return code;
    }
    if (error.code !== "23505") break;
  }
  return null;
}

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
      // A declined request needs no follow-up.
      next_follow_up_at: tpl.data?.purpose === "pilot_decline" ? null : new Date(now.getTime() + FOLLOW_UP_DAYS * DAY).toISOString(),
    })
    .eq("id", p.id);
  refresh();
  return { ok: true };
}

/** The contact's status after an email: an accepted request is "invited", a declined one "declined". */
function nextStatus(current: string, purpose: string | null): string {
  if (purpose === "pilot_accept") return current === "signed_up" ? current : "invited";
  if (purpose === "pilot_decline") return "declined";
  return current === "new" || current === "requested" ? "contacted" : current;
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
