import type { Metadata } from "next";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { ConversationList } from "@/components/assistant/conversation-list";
import { PageSuspense } from "@/components/ui/page-suspense";
import { llmConfig } from "@/lib/ai/config";
import { listConversations, loadConversation } from "@/lib/assistant/history";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "AI-asszisztens" };

/** ?c=<id> reopens a saved conversation; without it the chat starts empty. */
async function Assistant({ searchParams }: Pick<PageProps<"/assistant">, "searchParams">) {
  const query = await searchParams;
  const user = await getCurrentUser();
  const id = typeof query.c === "string" ? query.c : null;
  const [conversations, conversation] = await Promise.all([listConversations(user), id ? loadConversation(user, id) : Promise.resolve(null)]);
  return (
    <div className="flex flex-col gap-4">
      <ConversationList conversations={conversations} currentId={conversation?.id ?? null} />
      <AssistantChat aiEnabled={llmConfig() != null} listenForVoice persist conversation={conversation} />
    </div>
  );
}

export default function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  return (
    <PageSuspense>
      <Assistant searchParams={searchParams} />
    </PageSuspense>
  );
}
