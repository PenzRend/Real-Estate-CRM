import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { conversationTitle, MAX_SAVED_CHARS, messageMeta, readSavedMessage, type ConversationSummary, type SavedMessage } from "./conversation";

// The agent's saved assistant conversations. RLS keeps each one private to
// the agent who had it; the queries name the user and workspace anyway.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The newest conversations, for the list on the assistant page. */
export async function listConversations(user: CurrentUser, limit = 20): Promise<ConversationSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assistant_conversations")
    .select("id, title, updated_at")
    .eq("user_id", user.id)
    .eq("organization_id", user.organization.id)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) {
    // The table may not exist yet on an older database: the chat still works.
    console.error("assistant conversations list failed", error.code);
    return [];
  }
  return (data ?? []).map((c) => ({ id: c.id as string, title: c.title as string, updatedAt: c.updated_at as string }));
}

/** One conversation with its messages in order; null when missing or not the agent's. */
export async function loadConversation(user: CurrentUser, id: string): Promise<{ id: string; title: string; messages: SavedMessage[] } | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data: conversation } = await supabase
    .from("assistant_conversations")
    .select("id, title")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("organization_id", user.organization.id)
    .maybeSingle();
  if (!conversation) return null;
  const { data: rows, error } = await supabase
    .from("assistant_messages")
    .select("role, content, meta")
    .eq("conversation_id", id)
    // The newest 500, put back in order: a long chat keeps its latest turns.
    .order("seq", { ascending: false })
    .limit(500);
  if (error) {
    console.error("assistant messages load failed", error.code);
    return null;
  }
  return {
    id: conversation.id as string,
    title: conversation.title as string,
    messages: [...(rows ?? [])].reverse().map(readSavedMessage).filter((m): m is SavedMessage => m !== null),
  };
}

/**
 * Saves a question and its answer. Starts a conversation (titled after the
 * question) when `conversationId` is null or no longer the agent's. Returns
 * the conversation's id, or null when saving failed: the answer is shown
 * either way.
 */
export async function saveExchange(user: CurrentUser, conversationId: string | null, question: SavedMessage, answer: SavedMessage): Promise<string | null> {
  const supabase = await createClient();
  let id = conversationId && UUID.test(conversationId) ? conversationId : null;
  if (id) {
    const { data } = await supabase.from("assistant_conversations").select("id").eq("id", id).eq("user_id", user.id).eq("organization_id", user.organization.id).maybeSingle();
    if (!data) id = null;
  }
  if (!id) {
    const { data, error } = await supabase
      .from("assistant_conversations")
      .insert({ organization_id: user.organization.id, user_id: user.id, title: conversationTitle(question.role === "user" && question.label ? question.label : question.content) })
      .select("id")
      .single();
    if (error || !data) {
      console.error("assistant conversation create failed", error?.code);
      return null;
    }
    id = data.id as string;
  }
  // One statement: the question and the answer get consecutive seq numbers.
  const { error } = await supabase.from("assistant_messages").insert(
    [question, answer].map((m) => ({
      conversation_id: id,
      organization_id: user.organization.id,
      role: m.role,
      content: m.content.slice(0, MAX_SAVED_CHARS),
      meta: messageMeta(m),
    })),
  );
  if (error) {
    console.error("assistant messages save failed", error.code);
    return null;
  }
  return id;
}

/** Removes a conversation and its messages. False when nothing was removed. */
export async function deleteConversation(user: CurrentUser, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assistant_conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("organization_id", user.organization.id)
    .select("id");
  if (error) console.error("assistant conversation delete failed", error.code);
  return Boolean(data?.length);
}
