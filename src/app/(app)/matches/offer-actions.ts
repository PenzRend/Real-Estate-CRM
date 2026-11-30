"use server";

import type { MailProvider } from "@/lib/mail/provider";
import { refresh } from "next/cache";
import { z } from "zod";
import { AiError } from "@/lib/ai/extract";
import { aiLimitMessage, logAiUsage } from "@/lib/ai/usage";
import { getCurrentUser } from "@/lib/auth";
import { insertTasks } from "@/lib/db/activity";
import { sendNewEmail } from "@/lib/mail/send";
import { listMailboxes } from "@/lib/mail/sync";
import { draftOffer } from "@/lib/offers/draft";
import { ensureShare } from "@/lib/shares/data";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FOLLOW_UP_DAYS = 2;

export type OfferPrep =
  | {
      ok: true;
      to: string;
      subject: string;
      body: string;
      link: string;
      clientName: string;
      propertyTitle: string;
      /** The agent's usable mailboxes, the default one first; canSend: it may send from here. */
      senders: Sender[];
    }
  | { ok: false; error: string };

export type Sender = { id: string; email: string; provider: MailProvider; canSend: boolean };

async function names(propertyId: string, clientId: string) {
  const supabase = await createClient();
  const [{ data: property }, { data: client }] = await Promise.all([
    supabase.from("properties").select("title").eq("id", propertyId).maybeSingle(),
    supabase.from("clients").select("full_name, email").eq("id", clientId).maybeSingle(),
  ]);
  return { propertyTitle: property?.title ?? "ingatlan", clientName: client?.full_name ?? "ügyfél", clientEmail: client?.email ?? "" };
}

/** Makes sure the listing has a share link, and drafts the offer email for review. */
export async function prepareOfferAction(propertyId: string, clientId: string): Promise<OfferPrep> {
  if (!UUID.test(propertyId) || !UUID.test(clientId)) return { ok: false, error: "Ismeretlen ingatlan vagy ügyfél." };
  const user = await getCurrentUser();
  const limit = await aiLimitMessage(user);
  if (limit) return { ok: false, error: limit };
  try {
    const [share, n, mailboxes] = await Promise.all([ensureShare(user, propertyId), names(propertyId, clientId), listMailboxes(user)]);
    const draft = await draftOffer(user, propertyId, clientId, share.url, new Date());
    await logAiUsage(user, { status: "success", operation: "next_actions", model: draft.model, inputTokens: draft.inputTokens, outputTokens: draft.outputTokens });
    return {
      ok: true,
      to: n.clientEmail,
      subject: draft.subject,
      body: draft.body,
      link: share.url,
      clientName: n.clientName,
      propertyTitle: n.propertyTitle,
      senders: mailboxes.filter((m) => m.status !== "revoked").map((m) => ({ id: m.id, email: m.email_address, provider: m.provider, canSend: m.can_send })),
    };
  } catch (error) {
    if (error instanceof AiError) {
      await logAiUsage(user, { status: "error", operation: "next_actions" });
      return { ok: false, error: error.userMessage };
    }
    throw error;
  }
}

/** The pair counts as offered: no longer suggested. */
async function markOffered(organizationId: string, propertyId: string, clientId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("property_client_matches")
    .upsert({ organization_id: organizationId, property_id: propertyId, client_id: clientId, status: "task_created" }, { onConflict: "property_id,client_id" });
  if (error) console.error("mark offered failed", error.code);
}

const sendSchema = z.object({ to: z.string().max(2000), subject: z.string().max(1000), body: z.string().max(20_000), mailboxId: z.uuid().nullish() });

/** Sends the reviewed offer from one of the agent's mailboxes; logs it and sets a follow-up. */
export async function sendOfferAction(propertyId: string, clientId: string, input: unknown) {
  if (!UUID.test(propertyId) || !UUID.test(clientId)) return { ok: false as const, error: "Ismeretlen ingatlan vagy ügyfél." };
  const user = await getCurrentUser();
  const parsed = sendSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Hiányos levél." };
  const n = await names(propertyId, clientId);
  const r = await sendNewEmail(
    user,
    { ...parsed.data, clientId, propertyId, followUpDays: FOLLOW_UP_DAYS, taskTitle: `Ajánlat utánkövetése: ${n.propertyTitle} → ${n.clientName}` },
    new Date(),
  );
  if (r.ok) {
    await markOffered(user.organization.id, propertyId, clientId);
    // The client had no email and the agent typed one: keep it on the client, so it isn't asked again.
    if (!n.clientEmail) await rememberEmail(user.organization.id, clientId, parsed.data.to);
    refresh();
  }
  return r;
}

/** Saves a typed address on a client that has none (one address only; a list is ambiguous). */
async function rememberEmail(organizationId: string, clientId: string, to: string) {
  const addresses = to.split(/[,;]/).map((a) => a.trim()).filter(Boolean);
  const email = addresses.length === 1 ? z.email().max(320).safeParse(addresses[0]) : null;
  if (!email?.success) return;
  const supabase = await createClient();
  const { error } = await supabase.from("clients").update({ email: email.data }).eq("id", clientId).eq("organization_id", organizationId).is("email", null);
  if (error) console.error("remember offer email failed", error.code);
}

/** Sent outside the CRM (copied or opened in Gmail): keep the old "Ajánlani" task so it isn't forgotten. */
export async function offerTaskAction(propertyId: string, clientId: string) {
  if (!UUID.test(propertyId) || !UUID.test(clientId)) throw new Error("Invalid match ids");
  const user = await getCurrentUser();
  const n = await names(propertyId, clientId);
  await markOffered(user.organization.id, propertyId, clientId);
  await insertTasks(user, [
    { title: `Ajánlani: ${n.propertyTitle} → ${n.clientName}`, due_at: null, priority: "normal", client_id: clientId, property_id: propertyId, source: "ai_suggestion" },
  ]);
  refresh();
}
