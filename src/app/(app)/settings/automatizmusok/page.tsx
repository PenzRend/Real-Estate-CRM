import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutomationSettings } from "@/components/settings/automations";
import { PageHeader } from "@/components/ui/page";
import { PageSuspense } from "@/components/ui/page-suspense";
import { getCurrentUser } from "@/lib/auth";
import { listConsents } from "@/lib/automation/consents";

export const metadata: Metadata = { title: "Automatizmusok" };

async function AutomationsContent() {
  const user = await getCurrentUser();
  const { states, events } = await listConsents(user);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/settings" className="flex w-fit items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Beállítások
      </Link>
      <PageHeader
        title="Automatizmusok"
        description="Ami a nevedben, kattintás nélkül ír az ügyfeleidnek vagy módosít adatot. Mind ki van kapcsolva, amíg egyenként be nem kapcsolod; bármikor visszavonhatod. Az AI-választervezetek ide nem tartoznak: azok csak tervezetek, elküldeni te küldöd."
      />
      <AutomationSettings states={states} events={events} />
    </div>
  );
}

export default function AutomationSettingsPage() {
  return (
    <PageSuspense>
      <AutomationsContent />
    </PageSuspense>
  );
}
