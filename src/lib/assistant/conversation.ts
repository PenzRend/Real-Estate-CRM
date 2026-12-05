// Saved assistant conversations: the shapes stored in assistant_messages and
// how they become the model's context again. Only text and cited records are
// kept; confirmations (sealed one-time tokens) and email drafts never are, so
// reopening a conversation can't replay an old approval.

import type { Source, SourceType } from "./tools";

/** A chat bubble as the browser shows it, minus what is never saved. */
export type SavedMessage = { role: "user"; content: string; spoken?: boolean; label?: string } | { role: "assistant"; content: string; sources: Source[] };

export type ConversationSummary = { id: string; title: string; updatedAt: string };

/** How many earlier messages the model gets when a conversation goes on: enough context, bounded cost. */
export const CONTEXT_MESSAGES = 20;

/** The longest message kept (the database allows 20 000 characters). */
export const MAX_SAVED_CHARS = 20_000;

const TITLE_CHARS = 60;

/** The list's name for a conversation: its first question on one line, cut at about 60 characters. */
export function conversationTitle(question: string): string {
  const line = question.replace(/\s+/g, " ").trim();
  if (!line) return "Beszélgetés";
  if (line.length <= TITLE_CHARS) return line;
  const cut = line.slice(0, TITLE_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > 30 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** The earlier messages plus the new question, as the model's turns: the last CONTEXT_MESSAGES, starting with a question. */
export function contextTurns(earlier: { role: "user" | "assistant"; content: string }[], question: string): { role: "user" | "assistant"; content: string }[] {
  const recent = earlier.slice(-(CONTEXT_MESSAGES - 1));
  // After the context preamble comes an assistant turn, so the history must open with the agent's words.
  while (recent.length && recent[0].role !== "user") recent.shift();
  return [...recent.map((m) => ({ role: m.role, content: m.content })), { role: "user" as const, content: question }];
}

const SOURCE_TYPES: SourceType[] = ["client", "property", "task", "interaction", "email", "page", "document", "contract", "deal"];
const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
/** A path on this site only: "//host" and "/\host" would leave it. */
const SITE_PATH = /^\/([^/\\][^\\]*)?$/;

function readSource(v: unknown): Source | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const ref = str(o.ref, 20);
  const type = SOURCE_TYPES.find((t) => t === o.type);
  const id = str(o.id, 100);
  const label = str(o.label, 300);
  const href = str(o.href, 500);
  if (!ref || !type || id == null || !label || !href || !SITE_PATH.test(href)) return null;
  return { ref, type, id, label, href };
}

/** What goes in a message's meta column. */
export function messageMeta(m: SavedMessage): Record<string, unknown> {
  if (m.role === "assistant") return { sources: m.sources.slice(0, 30).map(({ ref, type, id, label, href }) => ({ ref, type, id, label: label.slice(0, 300), href })) };
  return { ...(m.spoken ? { spoken: true } : {}), ...(m.label ? { label: m.label.slice(0, 300) } : {}) };
}

/** A stored row back into a chat bubble; null for anything malformed. */
export function readSavedMessage(row: { role: unknown; content: unknown; meta: unknown }): SavedMessage | null {
  const content = str(row.content, MAX_SAVED_CHARS);
  if (!content) return null;
  const meta = row.meta && typeof row.meta === "object" ? (row.meta as Record<string, unknown>) : {};
  if (row.role === "assistant") {
    const sources = Array.isArray(meta.sources) ? meta.sources.map(readSource).filter((s): s is Source => s !== null) : [];
    return { role: "assistant", content, sources };
  }
  if (row.role !== "user") return null;
  const label = str(meta.label, 300);
  return { role: "user", content, ...(meta.spoken === true ? { spoken: true } : {}), ...(label ? { label } : {}) };
}
