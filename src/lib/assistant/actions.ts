import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import type { CurrentUser } from "@/lib/auth";
import { onEvent } from "@/lib/automation/events";
import { createDraft } from "@/lib/contracts/data";
import { CONTRACT_KINDS, CONTRACT_ORDER, type ContractKind } from "@/lib/contracts/kinds";
import { closeDueFollowUps, FOLLOW_UP_CLEARED, insertTasks, saveManualInteraction } from "@/lib/db/activity";
import { addOffer, createDeal, listDeals, moveDeal } from "@/lib/deals/data";
import { setTaskStatus } from "@/lib/db/activity";
import { ensureShare } from "@/lib/shares/data";
import { propertyStatusLabels } from "@/lib/i18n/labels";
import { DEAL_STAGES, stageLabels, type DealStage } from "@/lib/deals/logic";
import { zonedLocalToUtc } from "@/lib/i18n/timezone";
import { isMailCryptoConfigured } from "@/lib/mail/crypto";
import { sendNewEmail } from "@/lib/mail/send";
import { spokenAddress, withListingLink } from "./address";
import { createClient } from "@/lib/supabase/server";
import { bookViewing, cancelViewing, saveFeedback, updateViewing } from "@/lib/viewings/data";
import type { SourceRegistry } from "./tools";

// What the assistant may do, not only read. Everything runs as the signed-in
// user (RLS) in their workspace, like the screens do.
//   - Inside Flavio and easy to undo: done at once (a task, a note, a
//     follow-up date, a client, a contract draft for review, opening a page).
//   - An email opens in an editor under the answer, like a new message in
//     Gmail: the agent fills in the address if Flavio has none, edits, and
//     sends it (or keeps it in "Kimenő levelek").
//   - Anything that reaches other people (booking a viewing can send the
//     office's automatic emails; moving a deal can too): the assistant only
//     prepares it, and the agent presses "Jóváhagyás" in the chat.
// Nothing is ever sent by the assistant itself.

export type Confirmation = { label: string; detail: string; token: string };
/** An email the assistant wrote, shown in an editor in the chat; `to` is empty when Flavio has no address for the client. */
export type EmailDraft = { clientId: string; clientName: string; propertyId: string | null; to: string; subject: string; body: string };
/** What the chat needs after the answer: a page to open, steps to confirm, emails to edit and send, and the refs of what was done (for an answer if the AI stops halfway). */
export type ActionOutcome = { navigate: string | null; confirmations: Confirmation[]; drafts: EmailDraft[]; changed: boolean; done: string[] };

export const emptyOutcome = (): ActionOutcome => ({ navigate: null, confirmations: [], drafts: [], changed: false, done: [] });
type Ctx = { user: CurrentUser; sources: SourceRegistry; now: Date; outcome: ActionOutcome };

const UUID = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "must be an id returned by another tool");
const LOCAL_DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const LOCAL_TIME = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "YYYY-MM-DDTHH:mm (Budapest)");
const kinds = CONTRACT_ORDER as [ContractKind, ...ContractKind[]];

/** What a client is looking for: the same fields as the client form's "Keresési igények". */
const needsShape = {
  budget_min_million_huf: z.number().positive().optional(),
  budget_max_million_huf: z.number().positive().optional(),
  locations: z.array(z.string().max(100)).max(10).optional().describe("Cities, districts or areas, e.g. ['Budapest XI. kerület', 'Budaörs']."),
  property_types: z.array(z.enum(["apartment", "house", "plot", "commercial", "other"])).max(5).optional(),
  min_rooms: z.number().min(0).max(50).optional(),
  min_area_sqm: z.number().min(0).max(100000).optional(),
  max_area_sqm: z.number().min(0).max(100000).optional(),
  move_by: LOCAL_DAY.optional().describe("When they want to move in / buy by."),
  other_requirements: z.string().max(1000).optional().describe("Other wishes in a few words: balcony, lift, parking, quiet street…"),
};

export const actionSchemas = {
  search_deals: z.object({
    query: z.string().max(100).optional().describe("Buyer's or seller's name, or the listing's title, address or reference number (e.g. TESZT-001), in base form."),
    status: z.enum(["open", "won", "lost"]).optional().describe("Leave out to search all, open ones first."),
  }),
  create_task: z.object({
    title: z.string().min(2).max(200).describe("Short, in Hungarian, starting with a verb: 'Visszahívni Kiss Annát'."),
    due: z.union([LOCAL_DAY, LOCAL_TIME]).optional().describe("Budapest date and time YYYY-MM-DDTHH:mm whenever the agent says a time ('10-re' → T10:00, 'délután 3' → T15:00); date only (YYYY-MM-DD, means 9:00) if no time was said. Days from the context's day table."),
    priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
    client_id: UUID.optional(),
    property_id: UUID.optional(),
  }),
  add_note: z.object({
    client_id: UUID,
    property_id: UUID.optional(),
    type: z.enum(["call", "email", "meeting", "viewing", "note", "other"]).default("note"),
    summary: z.string().min(2).max(2000).describe("What happened, in Hungarian, as the agent said it."),
    follow_up: LOCAL_DAY.optional().describe("Next follow-up day, if the agent gave one."),
  }),
  set_follow_up: z.object({ client_id: UUID, date: LOCAL_DAY }),
  create_client: z.object({
    full_name: z.string().min(2).max(200),
    client_type: z.enum(["buyer", "seller", "owner", "investor", "tenant", "other"]).default("buyer"),
    phone: z.string().max(40).optional(),
    email: z.string().max(200).optional().describe("As said; a spoken one ('kukac', 'pont') is fine."),
    ...needsShape,
    note: z.string().max(2000).optional().describe("Anything else the agent said about them."),
  }),
  update_client: z.object({
    client_id: UUID,
    full_name: z.string().min(2).max(200).optional().describe("Only to correct the name (e.g. a misheard one)."),
    phone: z.string().max(40).optional(),
    email: z.string().max(200).optional().describe("As said; a spoken one ('kukac', 'pont') is fine."),
    note: z.string().max(1000).optional().describe("A lasting fact to add to the client's notes ('kutyája van', 'csak hétvégén ér rá'), not a conversation."),
    client_type: z.enum(["buyer", "seller", "owner", "investor", "tenant", "other"]).optional(),
    status: z.enum(["new_lead", "contacted", "qualified", "active", "negotiation", "converted", "lost"]).optional(),
    ...needsShape,
    add_locations: z.boolean().default(true).describe("true: add the locations to the ones already saved; false: replace them."),
  }),
  create_contract: z
    .object({
      kind: z.enum(kinds),
      deal_id: UUID.optional(),
      property_id: UUID.optional(),
      client_id: UUID.optional(),
    })
    .refine((v) => v.deal_id || v.property_id || v.client_id, "Give a deal_id, property_id or client_id."),
  draft_email: z.object({
    client_id: UUID,
    subject: z.string().min(2).max(300),
    body: z.string().min(2).max(10_000).describe("The whole email in Hungarian (formal 'Ön'), with greeting and the agent's name as signature."),
    property_id: UUID.optional().describe("The listing the email is about: Flavio puts its share link (photos, details) in the email, so write no link or placeholder yourself."),
    to_email: z
      .string()
      .max(200)
      .optional()
      .describe("Only when the agent said an address in this conversation (spoken 'kukac' = @, 'pont' = .). Leave out otherwise."),
  }),
  book_viewing: z
    .object({
      client_id: UUID.optional(),
      new_client: z
        .object({ full_name: z.string().min(2).max(200), phone: z.string().max(40).optional(), email: z.string().max(200).optional() })
        .optional()
        .describe("Someone who is not a client yet (search_clients found nobody): booking adds them."),
      property_id: UUID,
      start: LOCAL_TIME.optional().describe("Leave out when the agent said no time: the tool then asks for it."),
      duration_minutes: z.number().int().min(15).max(240).default(60),
    })
    .refine((v) => v.client_id || v.new_client, "Give client_id, or new_client for someone who is not a client yet."),
  move_deal: z.object({ deal_id: UUID, stage: z.enum(DEAL_STAGES) }),
  update_task: z.object({
    task_id: UUID.describe("From list_tasks."),
    done: z.boolean().optional().describe("true: mark it done; false: open it again."),
    due: z.union([LOCAL_DAY, LOCAL_TIME]).optional().describe("A new due day or day and time (Budapest), to move it."),
  }),
  create_deal: z.object({
    property_id: UUID,
    buyer_client_id: UUID.optional(),
    seller_client_id: UUID.optional().describe("Leave out to use the listing's owner."),
    agreed_price_million_huf: z.number().positive().optional(),
    first_offer_million_huf: z.number().positive().optional().describe("An offer that was just made, if any."),
    offer_by: z.enum(["buyer", "seller"]).default("buyer"),
    note: z.string().max(1000).optional(),
  }),
  log_offer: z.object({
    deal_id: UUID,
    amount_million_huf: z.number().positive(),
    made_by: z.enum(["buyer", "seller"]).default("buyer"),
    note: z.string().max(500).optional(),
  }),
  update_property: z
    .object({
      property_id: UUID,
      price_million_huf: z.number().positive().optional().describe("New asking price in millions, in the listing's currency."),
      status: z.enum(["draft", "active", "reserved", "under_negotiation", "sold", "rented", "inactive"]).optional(),
      title: z.string().min(3).max(300).optional(),
      description: z.string().min(10).max(5000).optional().describe("The full new listing text."),
    })
    .refine((v) => v.price_million_huf || v.status || v.title || v.description, "Give at least one change."),
  move_viewing: z.object({
    viewing_id: UUID.describe("From list_viewings."),
    start: LOCAL_TIME,
    duration_minutes: z.number().int().min(15).max(240).optional(),
  }),
  cancel_viewing: z.object({ viewing_id: UUID.describe("From list_viewings.") }),
  viewing_feedback: z.object({
    viewing_id: UUID.describe("From list_viewings."),
    outcome: z.enum(["high", "medium", "low", "none", "no_show"]).describe("high = nagyon tetszett, medium = érdekli/gondolkodik, low = inkább nem, none = nem kéri, no_show = nem jött el."),
    feedback: z.string().max(2000).optional().describe("What the client said, in the agent's words."),
  }),
  share_link: z.object({ property_id: UUID }),
  open_page: z.object({
    href: z
      .string()
      .regex(/^\/(dashboard|summary|clients|properties|deals|tasks|calendar|inbox|interactions|matches|messages|documents|contracts|office|settings|assistant|activity)(\/[\w\-/?=&.%]*)?$/, "an in-app path such as /clients/<id>")
      .describe("A page from a tool result (its href) or a screen: /clients, /deals, /tasks, /calendar, /contracts, /documents, /inbox/automation…"),
  }),
} as const;

export type ActionName = keyof typeof actionSchemas;

export const actionDescriptions: Record<ActionName, string> = {
  search_deals: "Find deals (ügyletek) by buyer, seller or listing: stage, agreed price, deposit, dates and the agent's commission (jutalék: percent, amount, paid date). Use for 'mennyi a jutalékom'. Needed before create_contract or move_deal for a deal.",
  create_task: "DOES IT: creates a task for the agent (optionally for a client or listing).",
  add_note: "DOES IT: logs a call, meeting, email or note on a client's timeline (like 'Rögzítés'), optionally with the next follow-up day.",
  set_follow_up: "DOES IT: sets when to contact a client next.",
  create_client: "DOES IT: adds a new client with what is known: contact details and what they are looking for. Search first with search_clients so you don't create a duplicate.",
  update_client: "DOES IT: saves new details about an existing client: a corrected name, phone, email, type, status (lost = no longer looking), a lasting note, and what they are looking for (budget, locations, property types, rooms, size, move date, other wishes). Only the fields you pass change.",
  create_contract: `DOES IT: drafts a contract for the agent to review and approve (never final). Kinds: ${CONTRACT_ORDER.map((k) => `${k} = ${CONTRACT_KINDS[k].label}`).join("; ")}. foglalasi, adasveteli and atadas take a deal_id; megbizasi a property_id; megtekintesi a client_id and a property_id; berleti a deal_id. No deal yet for that buyer and listing: create_deal first.`,
  draft_email: "DOES IT: writes an email to a client and opens it in an editor under your answer, like a new message in Gmail: the agent reads and edits it, types the address if Flavio has none, and presses Küldés (or keeps it in 'Kimenő levelek'). It is NOT sent by you. Always write it, even when the client has no email address.",
  book_viewing: "PREPARES (the agent confirms with a button): a viewing for a client (or a new person, new_client) at a listing. Without a time it asks for one. Booking may send the office's automatic emails, so it waits for the agent. For a viewing that already happened, use add_note with type viewing.",
  update_task: "DOES IT: marks a task done (or open again) or moves it to another day/time. The task_id comes from list_tasks.",
  create_deal: "DOES IT: starts a deal (ügylet) for a listing and a buyer, optionally with the agreed price or the first offer. Use when the agent says an offer was made or a deal starts and search_deals finds none.",
  log_offer: "DOES IT: records an offer on a deal (amount in millions, by the buyer or the seller).",
  update_property: "PREPARES (the agent confirms with a button): changes a listing's asking price, status, title or listing text. A price drop or going active may notify interested clients, so it waits for the agent.",
  move_viewing: "PREPARES (the agent confirms with a button): moves a viewing to a new time (its calendar event follows).",
  cancel_viewing: "PREPARES (the agent confirms with a button): cancels a viewing.",
  viewing_feedback: "DOES IT: records how a viewing went (the client's reaction, or that they did not come); Flavio adds the follow-up task.",
  share_link: "DOES IT: the listing's public share link (a page with photos and details for clients), created if it does not exist yet. Put it in emails or messages that send the listing to someone.",
  move_deal: `PREPARES (the agent confirms with a button): moves a deal to a stage: ${DEAL_STAGES.map((s) => `${s} = ${stageLabels[s]}`).join(", ")}.`,
  open_page: "Opens a page for the agent (after the answer is shown). Use when the agent asks to open, show or go to something.",
};

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
const millions = (n: number | undefined) => (n == null ? null : Math.round(n * 1_000_000));
const dueAt = (due: string | undefined) => (due ? zonedLocalToUtc(due.length === 10 ? `${due}T09:00` : due) : null);

async function clientName(user: CurrentUser, id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("clients").select("full_name, email").eq("id", id).eq("organization_id", user.organization.id).maybeSingle();
  return data;
}

async function propertyTitle(user: CurrentUser, id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("properties").select("title").eq("id", id).eq("organization_id", user.organization.id).maybeSingle();
  return (data?.title as string | undefined) ?? null;
}

// --- Confirmations: the prepared step travels sealed to the browser and back. ---

const sealedSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("book_viewing"), args: actionSchemas.book_viewing }),
  z.object({ type: z.literal("move_deal"), args: actionSchemas.move_deal }),
  z.object({ type: z.literal("update_property"), args: actionSchemas.update_property }),
  z.object({ type: z.literal("move_viewing"), args: actionSchemas.move_viewing }),
  z.object({ type: z.literal("cancel_viewing"), args: actionSchemas.cancel_viewing }),
]);
type Step = z.infer<typeof sealedSchema>;
type Sealed = Step & { user: string; org: string; exp: number; nonce: string };
type StepResult = { ok: true; message: string; href: string | null } | { ok: false; error: string };

const CONFIRM_TTL_MS = 30 * 60_000;
const EXPIRED = "Ez a jóváhagyás már nem érvényes. Kérd újra az asszisztenstől.";

// Its own key, derived from MAIL_TOKEN_KEY: a confirmation can never be read
// as a stored mail credential (or forged from one), and the reverse.
function confirmKey() {
  const raw = Buffer.from(process.env.MAIL_TOKEN_KEY ?? "", "base64");
  if (raw.length !== 32) throw new Error("MAIL_TOKEN_KEY must be 32 bytes, base64-encoded");
  return Buffer.from(hkdfSync("sha256", raw, Buffer.alloc(0), "flavio/assistant-confirmation/v1", 32));
}

/** "c1.<iv>.<tag>.<ciphertext>": AES-256-GCM, base64url. */
function seal(user: CurrentUser, step: Step, now: Date) {
  const payload: Sealed = { ...step, user: user.id, org: user.organization.id, exp: now.getTime() + CONFIRM_TTL_MS, nonce: randomUUID() };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", confirmKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return ["c1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

function unseal(token: string): Sealed {
  const [version, iv, tag, data] = token.split(".");
  if (version !== "c1" || !iv || !tag || !data) throw new Error("Unknown confirmation format");
  const decipher = createDecipheriv("aes-256-gcm", confirmKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8")) as Sealed;
}

/**
 * Marks the confirmation used; false when it already was (a double click, a
 * replayed request). `release` gives it back when the step then fails, so the
 * agent can press again.
 */
async function claimConfirmation(user: CurrentUser, nonce: string, exp: number) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("assistant_confirmations_used")
    .insert({ nonce, user_id: user.id, organization_id: user.organization.id, expires_at: new Date(exp).toISOString() });
  if (error && error.code !== "23505") console.error("assistant confirmation claim failed", error.code);
  const release = async () => {
    await supabase.from("assistant_confirmations_used").delete().eq("nonce", nonce).eq("user_id", user.id);
  };
  return { ok: !error, used: error?.code === "23505", release };
}

/** The agent pressed "Jóváhagyás": run the prepared step once, if it is theirs and still fresh. */
export async function runConfirmation(user: CurrentUser, token: string, now: Date): Promise<StepResult> {
  let raw: Sealed;
  try {
    raw = unseal(token);
  } catch {
    return { ok: false, error: EXPIRED };
  }
  const step = sealedSchema.safeParse(raw);
  if (!step.success || raw.user !== user.id || raw.org !== user.organization.id || raw.exp < now.getTime() || !UUID.safeParse(raw.nonce).success) {
    return { ok: false, error: EXPIRED };
  }
  const claim = await claimConfirmation(user, raw.nonce, raw.exp);
  if (claim.used) return { ok: false, error: "Ezt a lépést már jóváhagytad (vagy épp folyamatban van)." };
  if (!claim.ok) return { ok: false, error: "A jóváhagyás most nem sikerült. Próbáld újra." };
  let result: StepResult;
  try {
    result = await runStep(user, step.data, now);
  } catch (error) {
    await claim.release().catch(() => undefined);
    throw error;
  }
  if (!result.ok) await claim.release().catch(() => undefined);
  return result;
}

async function runStep(user: CurrentUser, step: Step, now: Date): Promise<StepResult> {
  if (step.type === "update_property") return applyPropertyChange(user, step.args);
  if (step.type === "move_viewing") {
    const a = step.args;
    const v = await viewingRow(user, a.viewing_id);
    if (!v) return { ok: false, error: "Ez a megtekintés már nincs meg." };
    const r = await updateViewing(user, a.viewing_id, { start: a.start, durationMinutes: a.duration_minutes ?? v.duration_minutes, location: v.location, notes: v.notes }, now);
    if (!r.ok) return r;
    return { ok: true, message: "Megtekintés áthelyezve.", href: "/calendar" };
  }
  if (step.type === "cancel_viewing") {
    const r = await cancelViewing(user, step.args.viewing_id);
    if (!r.ok) return r;
    return { ok: true, message: "Megtekintés lemondva.", href: "/calendar" };
  }
  if (step.type === "book_viewing") {
    const a = step.args;
    if (!a.start) return { ok: false, error: "Nincs megadva időpont. Kérd újra az asszisztenstől." };
    const nc = a.new_client;
    const newClient = nc ? { full_name: nc.full_name, phone: nc.phone ?? null, email: validEmail(nc.email) } : null;
    const r = await bookViewing(
      user,
      { clientId: a.client_id ?? null, newClient, propertyId: a.property_id, start: a.start, durationMinutes: a.duration_minutes, location: null, notes: null, addToCalendar: true, inviteClient: false, emailId: null },
      now,
    );
    if (!r.ok) return r;
    after(() => onEvent(user, { type: "viewing_booked", viewingId: r.viewingId, clientId: r.clientId, propertyId: a.property_id, startsAt: r.startsAt }));
    return { ok: true, message: "Megtekintés lefoglalva.", href: "/calendar" };
  }
  const a = step.args;
  const r = await moveDeal(user, a.deal_id, a.stage);
  if (!r.ok) return { ok: false, error: r.error };
  if (a.stage === "handover") after(() => onEvent(user, { type: "deal_handover", dealId: a.deal_id }));
  if (a.stage === "closed") after(() => onEvent(user, { type: "deal_won", dealId: a.deal_id }));
  return { ok: true, message: `Ügylet áthelyezve: ${stageLabels[a.stage]}.`, href: `/deals/${a.deal_id}` };
}

// --- The tools ---

const statusLabels = { open: "folyamatban", won: "sikeresen lezárva", lost: "elveszett" } as const;

async function searchDeals(ctx: Ctx, a: z.infer<typeof actionSchemas.search_deals>) {
  const statuses = a.status ? [a.status] : (["open", "won", "lost"] as const);
  const deals = (await Promise.all(statuses.map(async (st) => (await listDeals(ctx.user, st)).map((d) => ({ ...d, statusKey: st }))))).flat();
  // The listing's reference number and address, which the deal list doesn't carry.
  const supabase = await createClient();
  const ids = [...new Set(deals.map((d) => d.property.id))];
  const { data: props } = ids.length
    ? await supabase.from("properties").select("id, reference_number, address, city, district").in("id", ids)
    : { data: [] as { id: string; reference_number: string | null; address: string | null; city: string | null; district: string | null }[] };
  const where = new Map((props ?? []).map((p) => [p.id as string, [p.reference_number, p.address, p.city, p.district].filter(Boolean).join(" ")]));
  const words = fold(a.query ?? "").split(/\s+/).filter(Boolean);
  const hits = deals.filter((d) => {
    const hay = fold([d.property.name, where.get(d.property.id), d.buyer?.name, d.seller?.name].filter(Boolean).join(" "));
    return words.every((w) => hay.includes(w));
  });
  return {
    deals: hits.slice(0, 15).map((d) => ({
      ref: ctx.sources.add("deal", d.id, `${d.property.name}${d.buyer ? ` – ${d.buyer.name}` : ""}`, `/deals/${d.id}`),
      deal_id: d.id,
      status: statusLabels[d.statusKey],
      stage: stageLabels[d.stage as DealStage] ?? d.stage,
      listing: d.property.name,
      property_id: d.property.id,
      buyer: d.buyer?.name ?? null,
      buyer_client_id: d.buyer?.id ?? null,
      seller: d.seller?.name ?? null,
      agreed_price_huf: d.agreed_price,
      deposit_huf: d.deposit_amount,
      handover_on: d.handover_on,
      // The agent's fee: fixed amount, or percent of the agreed price; commission_huf is the result.
      commission_percent: d.commission_percent,
      commission_fixed_huf: d.commission_amount,
      commission_huf: d.commissionValue,
      commission_paid_on: d.commission_paid_on,
    })),
  };
}

async function createTask(ctx: Ctx, a: z.infer<typeof actionSchemas.create_task>) {
  await insertTasks(ctx.user, [{ title: a.title, due_at: dueAt(a.due), priority: a.priority, client_id: a.client_id ?? null, property_id: a.property_id ?? null, source: "manual" }]);
  ctx.outcome.changed = true;
  return { done: true, ref: ctx.sources.add("task", `new:${a.title}`, a.title, "/tasks") };
}

async function addNote(ctx: Ctx, a: z.infer<typeof actionSchemas.add_note>) {
  const client = await clientName(ctx.user, a.client_id);
  if (!client) return { error: "Unknown client." };
  await saveManualInteraction(ctx.user, {
    client_id: a.client_id,
    property_id: a.property_id ?? null,
    interaction_type: a.type,
    occurred_at: ctx.now.toISOString(),
    summary: a.summary,
    notes: null,
    outcome: null,
    next_follow_up_at: a.follow_up ? dueAt(a.follow_up) : null,
    task_title: null,
  });
  // Talked to the client: their call-back / follow-up tasks due by today are done.
  const closed = (await closeDueFollowUps(ctx.user, a.client_id, { interaction_type: a.type, occurred_at: ctx.now.toISOString() })).filter((t) => t !== FOLLOW_UP_CLEARED);
  ctx.outcome.changed = true;
  return {
    done: true,
    ...(closed.length ? { follow_up_tasks_marked_done: closed } : {}),
    ref: ctx.sources.add("client", a.client_id, client.full_name as string, `/clients/${a.client_id}`),
  };
}

async function setFollowUp(ctx: Ctx, a: z.infer<typeof actionSchemas.set_follow_up>) {
  const client = await clientName(ctx.user, a.client_id);
  if (!client) return { error: "Unknown client." };
  const supabase = await createClient();
  const { error } = await supabase.from("clients").update({ next_follow_up_at: dueAt(a.date) }).eq("id", a.client_id).eq("organization_id", ctx.user.organization.id);
  if (error) return { error: "Could not save." };
  ctx.outcome.changed = true;
  return { done: true, ref: ctx.sources.add("client", a.client_id, client.full_name as string, `/clients/${a.client_id}`) };
}

async function createClientRecord(ctx: Ctx, a: z.infer<typeof actionSchemas.create_client>) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clients")
    .insert({
      organization_id: ctx.user.organization.id,
      full_name: a.full_name.trim(),
      client_type: a.client_type,
      status: "new_lead",
      phone: a.phone ?? null,
      email: validEmail(a.email),
      ...needsColumns(a),
      preferred_locations: a.locations ?? [],
      notes: a.note ?? null,
      lead_source: "AI-asszisztens",
      assigned_to: ctx.user.id,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "Could not create the client (check the budget: min must not exceed max)." };
  const id = data.id as string;
  after(() => onEvent(ctx.user, { type: "client_created", clientId: id }));
  ctx.outcome.changed = true;
  return { done: true, ref: ctx.sources.add("client", id, a.full_name, `/clients/${id}`), ...emailProblem(a.email) };
}

type Needs = { [K in keyof typeof needsShape]?: z.infer<(typeof needsShape)[K]> };

/** The needs the agent gave, as client columns; fields not given are left out (unchanged). */
function needsColumns(a: Needs) {
  const out: Record<string, unknown> = {};
  if (a.budget_min_million_huf != null) out.budget_min = millions(a.budget_min_million_huf);
  if (a.budget_max_million_huf != null) out.budget_max = millions(a.budget_max_million_huf);
  if (a.property_types?.length) out.preferred_property_types = a.property_types;
  if (a.min_rooms != null) out.min_rooms = a.min_rooms;
  if (a.min_area_sqm != null) out.min_area_sqm = a.min_area_sqm;
  if (a.max_area_sqm != null) out.max_area_sqm = a.max_area_sqm;
  if (a.move_by) out.desired_move_date = a.move_by;
  if (a.other_requirements) out.other_requirements = a.other_requirements;
  return out;
}

async function updateClientRecord(ctx: Ctx, a: z.infer<typeof actionSchemas.update_client>) {
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("clients")
    .select("full_name, notes, preferred_locations, other_requirements, budget_min, budget_max")
    .eq("id", a.client_id)
    .eq("organization_id", ctx.user.organization.id)
    .maybeSingle();
  if (!current) return { error: "Unknown client." };
  const changes: Record<string, unknown> = { ...needsColumns(a) };
  if (a.full_name) changes.full_name = a.full_name.trim();
  if (a.phone) changes.phone = a.phone;
  const email = validEmail(a.email);
  if (email) changes.email = email;
  if (a.note) changes.notes = (current.notes ? `${current.notes as string}\n${a.note}` : a.note).slice(0, 5000);
  if (a.client_type) changes.client_type = a.client_type;
  if (a.status) changes.status = a.status;
  if (a.locations?.length) {
    const before = (current.preferred_locations as string[] | null) ?? [];
    changes.preferred_locations = a.add_locations ? [...new Set([...before, ...a.locations])].slice(0, 20) : a.locations;
  }
  if (a.other_requirements && current.other_requirements && a.other_requirements !== current.other_requirements) {
    changes.other_requirements = `${current.other_requirements}; ${a.other_requirements}`.slice(0, 2000);
  }
  // A new maximum below the saved minimum (or the other way) replaces the stale end.
  const min = (changes.budget_min ?? current.budget_min) as number | null;
  const max = (changes.budget_max ?? current.budget_max) as number | null;
  if (min != null && max != null && Number(min) > Number(max)) {
    if ("budget_max" in changes) changes.budget_min = null;
    else changes.budget_max = null;
  }
  if (!Object.keys(changes).length) {
    return { done: false, ...emailProblem(a.email), note: "Nothing was changed: the details given are already saved or could not be used. Ask the agent in one short question what to change." };
  }
  const { error } = await supabase.from("clients").update(changes).eq("id", a.client_id).eq("organization_id", ctx.user.organization.id);
  if (error) return { error: "Could not save (check that the minimums are not above the maximums)." };
  ctx.outcome.changed = true;
  return { done: true, saved: Object.keys(changes), ref: ctx.sources.add("client", a.client_id, (changes.full_name as string | undefined) ?? (current.full_name as string), `/clients/${a.client_id}`), ...emailProblem(a.email) };
}

async function createContract(ctx: Ctx, a: z.infer<typeof actionSchemas.create_contract>) {
  const r = await createDraft(ctx.user, a.kind, { dealId: a.deal_id ?? null, propertyId: a.property_id ?? null, clientId: a.client_id ?? null });
  if (!r.ok) return { error: r.error };
  ctx.outcome.changed = true;
  return { done: true, note: "A draft to review; missing fields are marked on its page.", ref: ctx.sources.add("contract", r.id, CONTRACT_KINDS[a.kind].label, `/contracts/${r.id}`) };
}

async function draftEmail(ctx: Ctx, a: z.infer<typeof actionSchemas.draft_email>) {
  const client = await clientName(ctx.user, a.client_id);
  if (!client) return { error: "Unknown client." };
  const to = spokenAddress(a.to_email) || (client.email as string | null) || "";
  // An email about a listing carries its real share link (the AI only writes "[link]" or nothing).
  let body = a.body;
  let linked = false;
  if (a.property_id && (await propertyTitle(ctx.user, a.property_id))) {
    try {
      body = withListingLink(body, (await ensureShare(ctx.user, a.property_id)).url);
      linked = true;
    } catch (e) {
      console.error("draftEmail: share link failed", e instanceof Error ? e.message : e);
    }
  }
  ctx.outcome.drafts.push({ clientId: a.client_id, clientName: client.full_name as string, propertyId: a.property_id ?? null, to, subject: a.subject, body });
  return {
    done: true,
    sent: false,
    ...(linked ? { link: "The listing's share link is in the email." } : {}),
    note: to
      ? "The email is open in an editor under your answer. Say in one short sentence that it is ready to check and send. Do not repeat its text."
      : "The email is open in an editor under your answer, with an empty 'Címzett' field: Flavio has no email address for this client. Say in one short sentence that it is ready and the agent only needs to type the address in Címzett (it is then saved on the client). Do not repeat its text.",
  };
}

const draftInput = z.object({
  clientId: UUID,
  propertyId: UUID.nullable(),
  to: z.string().trim().email("Adj meg egy érvényes e-mail-címet a Címzett mezőben.").max(320),
  subject: z.string().trim().min(1, "Adj meg egy tárgyat.").max(300),
  body: z.string().trim().min(1, "A levél üres.").max(20_000),
});

export type FinishDraftResult = { ok: true; message: string } | { ok: false; error: string; needsPermission?: boolean; needsMailbox?: boolean };

/**
 * The agent pressed Küldés (or "Kimenő levelekbe") on an email the assistant wrote.
 * An address typed for a client who had none is saved on the client.
 */
export async function finishDraft(user: CurrentUser, input: unknown, mode: "send" | "outbox", now: Date): Promise<FinishDraftResult> {
  const parsed = draftInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Hiányos levél." };
  const d = parsed.data;
  const client = await clientName(user, d.clientId);
  if (!client) return { ok: false, error: "Ez az ügyfél már nincs meg." };
  const supabase = await createClient();
  let saved = false;
  if (!client.email) {
    const { error } = await supabase.from("clients").update({ email: d.to }).eq("id", d.clientId).eq("organization_id", user.organization.id);
    saved = !error;
  }
  const savedNote = saved ? " Az e-mail-címet elmentettem az ügyfélhez." : "";
  if (mode === "outbox") {
    const { error } = await supabase.from("email_outbox").insert({
      organization_id: user.organization.id,
      user_id: user.id,
      client_id: d.clientId,
      property_id: d.propertyId,
      event_key: `assistant:${crypto.randomUUID()}`,
      to_email: d.to,
      subject: d.subject,
      body: d.body,
      status: "awaiting_approval",
      scheduled_at: now.toISOString(),
    });
    if (error) return { ok: false, error: "Nem sikerült elmenteni. Próbáld újra." };
    return { ok: true, message: `A levél a Kimenő levelek között vár.${savedNote}` };
  }
  const r = await sendNewEmail(user, { to: d.to, subject: d.subject, body: d.body, clientId: d.clientId, propertyId: d.propertyId, followUpDays: null, taskTitle: "" }, now);
  if (!r.ok) return { ok: false, error: r.error, needsPermission: r.needsPermission, needsMailbox: /Nincs összekapcsolt postafiók/.test(r.error) };
  return { ok: true, message: `Elküldve: ${client.full_name as string}.${savedNote}` };
}

const longWhen = (local: string) =>
  new Intl.DateTimeFormat("hu-HU", { month: "long", day: "numeric", weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Budapest" }).format(new Date(zonedLocalToUtc(local) ?? local));

async function prepareViewing(ctx: Ctx, a: z.infer<typeof actionSchemas.book_viewing>) {
  const [client, title] = await Promise.all([a.client_id ? clientName(ctx.user, a.client_id) : Promise.resolve(null), propertyTitle(ctx.user, a.property_id)]);
  if (!title) return { error: "Unknown listing: use a property_id from search_properties." };
  if (a.client_id && !client) return { error: "Unknown client: use a client_id from search_clients, or new_client for someone new." };
  const who = (client?.full_name as string | undefined) ?? a.new_client?.full_name ?? "";
  if (!a.start) {
    return { done: false, needs: "the day and time", note: `Ask in one short question when the viewing of ${title} with ${who} should be (day and time), then call book_viewing again.` };
  }
  const startsAt = zonedLocalToUtc(a.start);
  if (startsAt && new Date(startsAt).getTime() < ctx.now.getTime() - 3600_000) {
    return { done: false, needs: "a future time", note: "That time is in the past. If the viewing already happened, log it with add_note (type viewing); otherwise ask for the right day and time." };
  }
  if (!isMailCryptoConfigured()) return { error: "Confirmations are not available on this server." };
  ctx.outcome.confirmations.push({
    label: a.new_client ? "Megtekintés foglalása (új ügyféllel)" : "Megtekintés foglalása",
    detail: `${who} · ${title} · ${longWhen(a.start)}, ${a.duration_minutes} perc`,
    token: seal(ctx.user, { type: "book_viewing", args: a }, ctx.now),
  });
  return { prepared: true, waiting_for: "the agent's 'Jóváhagyás' button below the answer" };
}

async function prepareMove(ctx: Ctx, a: z.infer<typeof actionSchemas.move_deal>) {
  if (!isMailCryptoConfigured()) return { error: "Confirmations are not available on this server." };
  const deal = (await listDeals(ctx.user, "open")).find((d) => d.id === a.deal_id);
  if (!deal) return { error: "Unknown or closed deal." };
  ctx.outcome.confirmations.push({
    label: `Ügylet áthelyezése: ${stageLabels[a.stage]}`,
    detail: `${deal.property.name}${deal.buyer ? ` – ${deal.buyer.name}` : ""} · most: ${stageLabels[deal.stage as DealStage] ?? deal.stage}`,
    token: seal(ctx.user, { type: "move_deal", args: a }, ctx.now),
  });
  return { prepared: true, waiting_for: "the agent's 'Jóváhagyás' button below the answer" };
}

/** A usable address from what was said, or null. */
function validEmail(raw: string | undefined): string | null {
  const e = spokenAddress(raw);
  return e && z.string().email().safeParse(e).success ? e : null;
}

/** Tells the model an address it passed could not be used, so it asks for it instead of dropping it silently. */
function emailProblem(raw: string | undefined) {
  return raw && !validEmail(raw) ? { email_not_saved: `"${raw}" is not a usable email address; everything else was saved. Ask the agent to spell the address.` } : {};
}

async function updateTask(ctx: Ctx, a: z.infer<typeof actionSchemas.update_task>) {
  const supabase = await createClient();
  const org = ctx.user.organization.id;
  const { data: t } = await supabase.from("tasks").select("id, title").eq("id", a.task_id).eq("organization_id", org).maybeSingle();
  if (!t) return { error: "Unknown task: take the task_id from list_tasks." };
  if (a.done == null && !a.due) return { done: false, note: "Nothing to change: ask whether to mark it done or move it, and to when." };
  if (a.done != null) await setTaskStatus(ctx.user, a.task_id, a.done);
  if (a.due) {
    const { error } = await supabase.from("tasks").update({ due_at: dueAt(a.due) }).eq("id", a.task_id).eq("organization_id", org);
    if (error) return { error: "Could not move the task." };
  }
  ctx.outcome.changed = true;
  return { done: true, ref: ctx.sources.add("task", t.id as string, t.title as string, "/tasks") };
}

async function createDealRecord(ctx: Ctx, a: z.infer<typeof actionSchemas.create_deal>) {
  const title = await propertyTitle(ctx.user, a.property_id);
  if (!title) return { error: "Unknown listing: use a property_id from search_properties." };
  const offer = a.first_offer_million_huf ? { amount: millions(a.first_offer_million_huf) as number, madeBy: a.offer_by } : null;
  const r = await createDeal(
    ctx.user,
    {
      propertyId: a.property_id,
      buyerClientId: a.buyer_client_id ?? null,
      sellerClientId: a.seller_client_id ?? null,
      agreedPrice: millions(a.agreed_price_million_huf),
      currency: "HUF",
      commissionPercent: null,
      commissionAmount: null,
      notes: a.note ?? null,
    },
    offer,
  );
  if (!r.ok) return { error: r.error };
  ctx.outcome.changed = true;
  return { done: true, deal_id: r.id, ref: ctx.sources.add("deal", r.id, title, `/deals/${r.id}`) };
}

async function logOffer(ctx: Ctx, a: z.infer<typeof actionSchemas.log_offer>) {
  const r = await addOffer(ctx.user, a.deal_id, { amount: millions(a.amount_million_huf) as number, madeBy: a.made_by, madeOn: null, note: a.note ?? null });
  if (!r.ok) return { error: r.error };
  ctx.outcome.changed = true;
  return { done: true, ref: ctx.sources.add("deal", a.deal_id, "Ügylet", `/deals/${a.deal_id}`) };
}

async function prepareProperty(ctx: Ctx, a: z.infer<typeof actionSchemas.update_property>) {
  const supabase = await createClient();
  const { data: p } = await supabase.from("properties").select("title, price, status, currency").eq("id", a.property_id).eq("organization_id", ctx.user.organization.id).maybeSingle();
  if (!p) return { error: "Unknown listing: use a property_id from search_properties." };
  if (!isMailCryptoConfigured()) return { error: "Confirmations are not available on this server." };
  const money = (n: number) => `${new Intl.NumberFormat("hu-HU").format(n)} ${p.currency === "EUR" ? "€" : "Ft"}`;
  const parts = [
    a.price_million_huf ? `ár: ${p.price != null ? `${money(Number(p.price))} → ` : ""}${money(millions(a.price_million_huf) as number)}` : null,
    a.status ? `státusz: ${propertyStatusLabels[p.status as keyof typeof propertyStatusLabels] ?? p.status} → ${propertyStatusLabels[a.status]}` : null,
    a.title ? `új cím: „${a.title}”` : null,
    a.description ? "új hirdetésszöveg" : null,
  ].filter(Boolean);
  ctx.outcome.confirmations.push({ label: "Ingatlan módosítása", detail: `${p.title as string} · ${parts.join(" · ")}`, token: seal(ctx.user, { type: "update_property", args: a }, ctx.now) });
  return { prepared: true, waiting_for: "the agent's 'Jóváhagyás' button below the answer" };
}

/** The agent confirmed a listing change: saved like the edit form does, with the same notifications. */
async function applyPropertyChange(user: CurrentUser, a: z.infer<typeof actionSchemas.update_property>): Promise<{ ok: true; message: string; href: string | null } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: current } = await supabase.from("properties").select("status, price").eq("id", a.property_id).eq("organization_id", user.organization.id).maybeSingle();
  if (!current) return { ok: false, error: "Ez az ingatlan már nincs meg." };
  const changes: Record<string, unknown> = {};
  if (a.price_million_huf) changes.price = millions(a.price_million_huf);
  if (a.status) changes.status = a.status;
  if (a.title) changes.title = a.title;
  if (a.description) changes.description = a.description;
  const { error } = await supabase.from("properties").update(changes).eq("id", a.property_id).eq("organization_id", user.organization.id);
  if (error) return { ok: false, error: "Nem sikerült menteni. Próbáld újra." };
  const wasActive = current.status === "active";
  const nowActive = (a.status ?? current.status) === "active";
  const oldPrice = current.price == null ? null : Number(current.price);
  const newPrice = a.price_million_huf ? (millions(a.price_million_huf) as number) : oldPrice;
  if (nowActive && !wasActive) after(() => onEvent(user, { type: "listing_active", propertyId: a.property_id }));
  else if (nowActive && oldPrice != null && newPrice != null && newPrice < oldPrice) after(() => onEvent(user, { type: "price_drop", propertyId: a.property_id, oldPrice, newPrice }));
  return { ok: true, message: "Ingatlan módosítva.", href: `/properties/${a.property_id}` };
}

async function viewingRow(user: CurrentUser, id: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("viewings")
    .select("id, starts_at, duration_minutes, location, notes, status, clients(full_name), properties(title)")
    .eq("id", id)
    .eq("organization_id", user.organization.id)
    .maybeSingle();
  if (!data) return null;
  const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? (v[0] ?? null) : v);
  return {
    ...(data as { id: string; starts_at: string; duration_minutes: number; location: string | null; notes: string | null; status: string }),
    client: (one(data.clients as { full_name: string } | { full_name: string }[] | null)?.full_name ?? "") as string,
    property: (one(data.properties as { title: string } | { title: string }[] | null)?.title ?? "") as string,
  };
}

async function prepareViewingMove(ctx: Ctx, a: z.infer<typeof actionSchemas.move_viewing>) {
  const v = await viewingRow(ctx.user, a.viewing_id);
  if (!v || v.status !== "scheduled") return { error: "Unknown or past viewing: take the viewing_id from list_viewings." };
  if (!isMailCryptoConfigured()) return { error: "Confirmations are not available on this server." };
  ctx.outcome.confirmations.push({ label: "Megtekintés áthelyezése", detail: `${v.client} · ${v.property} · új időpont: ${longWhen(a.start)}`, token: seal(ctx.user, { type: "move_viewing", args: a }, ctx.now) });
  return { prepared: true, waiting_for: "the agent's 'Jóváhagyás' button below the answer" };
}

async function prepareViewingCancel(ctx: Ctx, a: z.infer<typeof actionSchemas.cancel_viewing>) {
  const v = await viewingRow(ctx.user, a.viewing_id);
  if (!v || v.status !== "scheduled") return { error: "Unknown or past viewing: take the viewing_id from list_viewings." };
  if (!isMailCryptoConfigured()) return { error: "Confirmations are not available on this server." };
  ctx.outcome.confirmations.push({ label: "Megtekintés lemondása", detail: `${v.client} · ${v.property}`, token: seal(ctx.user, { type: "cancel_viewing", args: a }, ctx.now) });
  return { prepared: true, waiting_for: "the agent's 'Jóváhagyás' button below the answer" };
}

async function viewingFeedback(ctx: Ctx, a: z.infer<typeof actionSchemas.viewing_feedback>) {
  const v = await viewingRow(ctx.user, a.viewing_id);
  if (!v) return { error: "Unknown viewing: take the viewing_id from list_viewings." };
  const r = await saveFeedback(ctx.user, a.viewing_id, { outcome: a.outcome, feedback: a.feedback ?? null }, ctx.now);
  if (!r.ok) return { error: r.error };
  ctx.outcome.changed = true;
  return { done: true, follow_up_task: r.task, ref: ctx.sources.add("page", `viewing-${a.viewing_id}`, `Megtekintés: ${v.client} – ${v.property}`, "/calendar") };
}

async function shareLink(ctx: Ctx, a: z.infer<typeof actionSchemas.share_link>) {
  const title = await propertyTitle(ctx.user, a.property_id);
  if (!title) return { error: "Unknown listing: use a property_id from search_properties." };
  const share = await ensureShare(ctx.user, a.property_id);
  return { url: share.url, ref: ctx.sources.add("property", a.property_id, title, `/properties/${a.property_id}`) };
}

async function openPage(ctx: Ctx, a: z.infer<typeof actionSchemas.open_page>) {
  ctx.outcome.navigate = a.href;
  return { opening: a.href };
}

export const actionHandlers: { [K in ActionName]: (ctx: Ctx, args: z.infer<(typeof actionSchemas)[K]>) => Promise<unknown> } = {
  search_deals: searchDeals,
  create_task: createTask,
  add_note: addNote,
  set_follow_up: setFollowUp,
  create_client: createClientRecord,
  update_client: updateClientRecord,
  create_contract: createContract,
  draft_email: draftEmail,
  book_viewing: prepareViewing,
  move_deal: prepareMove,
  update_task: updateTask,
  create_deal: createDealRecord,
  log_offer: logOffer,
  update_property: prepareProperty,
  move_viewing: prepareViewingMove,
  cancel_viewing: prepareViewingCancel,
  viewing_feedback: viewingFeedback,
  share_link: shareLink,
  open_page: openPage,
};
