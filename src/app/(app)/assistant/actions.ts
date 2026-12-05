"use server";

import { logActivity } from "@/lib/activity-log";
import { z } from "zod";
import { AiError } from "@/lib/ai/extract";
import { aiLimitMessage, logAiUsage } from "@/lib/ai/usage";
import { refresh } from "next/cache";
import { finishDraft, runConfirmation, type Confirmation, type EmailDraft, type FinishDraftResult } from "@/lib/assistant/actions";
import { contextTurns, type SavedMessage } from "@/lib/assistant/conversation";
import { deleteConversation, loadConversation, saveExchange } from "@/lib/assistant/history";
import { askAssistant } from "@/lib/assistant/run";
import type { Source } from "@/lib/assistant/tools";
import { getCurrentUser } from "@/lib/auth";

const historySchema = z
  .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
  .min(1)
  .max(20)
  .refine((h) => h[h.length - 1].role === "user", "The last message must be the question.");

const saveSchema = z.object({
  conversationId: z.uuid().nullable(),
  spoken: z.boolean().optional(),
  label: z.string().max(300).optional(),
});

export type AskResult =
  | { ok: true; answer: string; sources: Source[]; confirmations: Confirmation[]; drafts: EmailDraft[]; navigate: string | null; conversationId: string | null }
  | { ok: false; error: string };

/**
 * One assistant turn. Without `save` the conversation lives in the browser
 * (the corner panel). With `save` (the assistant page) the question and the
 * answer are stored in the agent's conversation history, and the model's
 * context comes from the stored conversation, not from the browser. Prepared
 * steps (confirmations) and email drafts are never stored or replayed.
 */
export async function askAssistantAction(history: unknown, options?: { fromMenu?: boolean; save?: unknown }): Promise<AskResult> {
  const user = await getCurrentUser();
  const parsed = historySchema.safeParse(history);
  if (!parsed.success) return { ok: false, error: "A kérdés üres vagy túl hosszú." };
  const save = options?.save === undefined ? null : saveSchema.safeParse(options.save);
  if (save && !save.success) return { ok: false, error: "A beszélgetés nem azonosítható. Kezdj újat." };

  const limit = await aiLimitMessage(user);
  if (limit) return { ok: false, error: limit };

  const question = parsed.data[parsed.data.length - 1].content;
  let turns = parsed.data.slice(-10);
  let conversationId: string | null = null;
  if (save?.success && save.data.conversationId) {
    // A saved conversation: its stored messages are the context (the last 20).
    const stored = await loadConversation(user, save.data.conversationId);
    if (stored) {
      conversationId = stored.id;
      turns = contextTurns(stored.messages, question);
    } else {
      // Deleted or not the agent's: this question starts a new one.
      turns = [{ role: "user", content: question }];
    }
  } else if (save?.success) {
    turns = [{ role: "user", content: question }];
  }

  try {
    const result = await askAssistant(user, turns, new Date(), { fromMenu: options?.fromMenu === true });
    await logAiUsage(user, {
      status: "success",
      operation: "assistant",
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    });
    if (save?.success) {
      const asked: SavedMessage = { role: "user", content: question, ...(save.data.spoken ? { spoken: true } : {}), ...(save.data.label ? { label: save.data.label } : {}) };
      conversationId = await saveExchange(user, conversationId, asked, { role: "assistant", content: result.answer, sources: result.sources }).catch((e) => {
        console.error("assistant history save failed", e instanceof Error ? e.message : e);
        return null;
      });
    }
    // The assistant created or changed something: the open page shows it.
    if (result.changed) refresh();
    return { ok: true, answer: result.answer, sources: result.sources, confirmations: result.confirmations, drafts: result.drafts, navigate: result.navigate, conversationId };
  } catch (error) {
    if (error instanceof AiError) {
      await logAiUsage(user, { status: "error", operation: "assistant" });
      console.error("assistant", error.message);
      return { ok: false, error: error.userMessage };
    }
    throw error;
  }
}

/** "Törlés" on a saved conversation in the assistant page's list. */
export async function deleteConversationAction(id: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (typeof id !== "string") return { ok: false, error: "A beszélgetés nem található." };
  const removed = await deleteConversation(user, id);
  if (!removed) return { ok: false, error: "A beszélgetés nem található, vagy már törölted." };
  refresh();
  return { ok: true };
}

/** The agent confirmed a step the assistant prepared (a viewing, a deal move). */
export async function confirmAssistantAction(token: unknown) {
  const user = await getCurrentUser();
  if (typeof token !== "string" || token.length > 4000) return { ok: false as const, error: "Ez a jóváhagyás már nem érvényes." };
  const r = await runConfirmation(user, token, new Date());
  if (r.ok) {
    await logActivity(user, "assistant", `Jóváhagyásod után: ${r.message}`, r.href);
    refresh();
  }
  return r;
}

/** The agent pressed Küldés (or "Kimenő levelekbe") on an email the assistant wrote. */
export async function finishDraftAction(draft: unknown, mode: unknown): Promise<FinishDraftResult> {
  const user = await getCurrentUser();
  const r = await finishDraft(user, draft, mode === "outbox" ? "outbox" : "send", new Date());
  if (r.ok) {
    const d = draft as { subject?: unknown; to?: unknown; clientId?: unknown };
    const what = `${typeof d.subject === "string" ? `„${d.subject}”` : "levél"}${typeof d.to === "string" ? ` → ${d.to}` : ""}`;
    const href = typeof d.clientId === "string" && /^[0-9a-f-]{36}$/i.test(d.clientId) ? `/clients/${d.clientId}` : null;
    await logActivity(user, "assistant", mode === "outbox" ? `Az asszisztens levele a Kimenő levelekbe került: ${what}` : `Elküldted az asszisztens levelét: ${what}`, href);
    refresh();
  }
  return r;
}
