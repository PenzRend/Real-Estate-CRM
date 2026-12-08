import type { CurrentUser } from "@/lib/auth";
import { getClientCommunication } from "@/lib/clients/communication";
import { clientStatusLabels } from "@/lib/i18n/labels";
import { CommunicationTimeline } from "./communication-timeline";

/** The client's Kommunikáció tab: outreach state, then the full history. */
export async function ClientCommunication({
  user,
  client,
}: {
  user: CurrentUser;
  client: { id: string; email: string | null; createdAt: string; lastContactedAt: string | null; nextFollowUpAt: string | null; archivedAt: string | null };
}) {
  const { items, state } = await getClientCommunication(user, client, clientStatusLabels);
  return (
    <CommunicationTimeline
      clientId={client.id}
      items={items}
      state={state}
      nextFollowUpAt={client.nextFollowUpAt}
      now={new Date().toISOString()}
      hasEmail={Boolean(client.email)}
      editable={!client.archivedAt}
    />
  );
}
