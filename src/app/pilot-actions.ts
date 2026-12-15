"use server";

import { after } from "next/server";
import { z } from "zod";
import { pushToUser } from "@/lib/push/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { asBackgroundJob } from "@/lib/supabase/db";

// The landing page's "30 napos pilot igénylése" form. Anyone can send it, so it
// writes with the service key after its own checks: a hidden trap field, a
// minimum fill time, a cap on requests per hour, and one request per address
// a day. The request joins the admin's outreach contacts (Admin → Megkeresések).

export type PilotRequestState = { ok: true } | { ok: false; error: string; fields?: Record<string, string> } | null;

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
  const fields = { fullName: get("fullName"), email: get("email"), phone: get("phone"), agency: get("agency"), city: get("city"), message: get("message") };

  // Bots: the hidden field is filled, or the form came back faster than a person types.
  const started = Number(get("started"));
  if (get("website") || !Number.isFinite(started) || Date.now() - started < MIN_FILL_MS) return { ok: true };

  const parsed = schema.safeParse(fields);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, fields };
  if (get("consent") !== "on") return { ok: false, error: "Az igényléshez fogadd el az adatkezelési tájékoztatót.", fields };
  const d = parsed.data;

  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "Az igénylés most nem fogadható. Írj nekünk e-mailt.", fields };
  const now = new Date();
  const nowIso = now.toISOString();

  const { count } = await admin
    .from("outreach_prospects")
    .select("id", { count: "exact", head: true })
    .gte("requested_at", new Date(now.getTime() - 3_600_000).toISOString());
  if ((count ?? 0) >= HOURLY_CAP) return { ok: false, error: "Most nagyon sok igénylés érkezik. Próbáld újra egy óra múlva, vagy írj nekünk e-mailt.", fields };

  const { data: existing, error: findError } = await admin
    .from("outreach_prospects")
    .select("id, status, requested_at, phone, agency, city")
    .eq("email", d.email)
    .maybeSingle();
  if (findError) return failed(fields, findError.code);

  // Sent twice: the first one counts.
  if (existing?.requested_at && now.getTime() - Date.parse(existing.requested_at) < DAY) return { ok: true };

  let prospectId: string;
  if (existing) {
    const { error } = await admin
      .from("outreach_prospects")
      .update({
        requested_at: nowIso,
        request_message: d.message,
        phone: existing.phone ?? d.phone,
        agency: existing.agency ?? d.agency,
        city: existing.city ?? d.city,
        // Someone already invited or using Flavio keeps their status.
        ...(["new", "contacted", "replied", "interested", "not_interested", "declined"].includes(existing.status) ? { status: "requested", next_follow_up_at: null } : {}),
      })
      .eq("id", existing.id);
    if (error) return failed(fields, error.code);
    prospectId = existing.id;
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

  // A phone notification for the admin, after the answer has gone back.
  after(() => notifyAdmins(admin, d.fullName, d.agency).catch((e) => console.error("pilot request push failed", e instanceof Error ? e.message : e)));
  return { ok: true };
}

function failed(fields: Record<string, string>, code: string | undefined): PilotRequestState {
  console.error("pilot request failed", code);
  return { ok: false, error: "Az igénylést most nem sikerült elküldeni. Próbáld újra pár perc múlva.", fields };
}

async function notifyAdmins(admin: NonNullable<ReturnType<typeof createAdminClient>>, name: string, agency: string | null) {
  const emails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!emails.length) return;
  const { data } = await admin.from("profiles").select("id").in("email", emails);
  await asBackgroundJob(admin, async () => {
    for (const p of data ?? []) {
      await pushToUser(p.id, { title: "Új pilot igénylés", body: agency ? `${name} (${agency})` : name, url: "/admin?tab=megkeresesek", tag: "pilot-request" });
    }
  });
}
