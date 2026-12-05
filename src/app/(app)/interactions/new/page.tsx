import type { Metadata } from "next";
import { CaptureWorkspace } from "@/components/capture/capture-workspace";
import { Eyebrow } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page";
import { PageSuspense } from "@/components/ui/page-suspense";
import { llmConfig, transcriptionConfig } from "@/lib/ai/config";
import { getCurrentUser } from "@/lib/auth";
import { findMentionedProperty } from "@/lib/away/logic";
import { listClientOptions, listPropertyOptions } from "@/lib/db/activity";
import { emailAsNote, getEmail } from "@/lib/db/mail";
import { interactionTypeLabels } from "@/lib/i18n/labels";

export const metadata: Metadata = { title: "Rögzítés" };

async function CaptureContent({ searchParams }: Pick<PageProps<"/interactions/new">, "searchParams">) {
  const params = await searchParams;
  const user = await getCurrentUser();
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const [clients, properties] = await Promise.all([listClientOptions(user, { include: one("client") }), listPropertyOptions(user, { include: one("property") })]);
  const clientId = clients.some((c) => c.id === one("client")) ? one("client") : undefined;
  const propertyId = properties.some((p) => p.id === one("property")) ? one("property") : undefined;
  const type = one("type") && one("type")! in interactionTypeLabels ? one("type") : undefined;
  const emailRow = one("email") ? await getEmail(user, one("email")!) : null;
  const email =
    emailRow && emailRow.status === "new"
      ? { id: emailRow.id, text: emailAsNote(emailRow), receivedAt: emailRow.receivedAt, hint: emailRow.portal ? ("portal" as const) : ("email" as const) }
      : null;
  const pinnedClientId = clientId ?? (email ? emailRow?.client?.id : undefined);
  // An email that names one of our listings (by reference number or exact title) links to it.
  const mentionedProperty = email ? findMentionedProperty(email.text, properties) : undefined;
  const client = clients.find((c) => c.id === pinnedClientId);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={<Eyebrow>Rögzítés</Eyebrow>}
        title={email ? (emailRow?.portal ? `Érdeklődés: ${emailRow.portal}` : "Levél feldolgozása") : client ? `Beszélgetés: ${client.name}` : "Mi történt?"}
        description="Írd le vagy mondd el pár mondatban. Az AI kitölti az ügyfél adatait, a határidőket és a teendőket, te csak jóváhagyod."
      />
      {(clients.truncated || properties.truncated) && (
        <p className="text-sm text-muted">
          A választólisták csak a legutóbb módosított ügyfeleket és a legújabb ingatlanokat mutatják. Régebbihez nyisd meg az ügyfél vagy az ingatlan oldalát, és onnan rögzíts.
        </p>
      )}
      <CaptureWorkspace
        clients={clients}
        properties={properties}
        defaults={{ clientId: pinnedClientId, propertyId: propertyId ?? mentionedProperty?.id, type: email ? "email" : type }}
        aiEnabled={llmConfig() != null}
        transcriptionEnabled={transcriptionConfig() != null}
        email={email}
      />
    </div>
  );
}

export default function CapturePage({ searchParams }: PageProps<"/interactions/new">) {
  return (
    <PageSuspense>
      <CaptureContent searchParams={searchParams} />
    </PageSuspense>
  );
}
