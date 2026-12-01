import { Bot, Mic, Sparkles, Workflow } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { ListSuspense, PageTransition } from "@/components/ui/list-suspense";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { ViewTabs, ViewTabsPlaceholder } from "@/components/ui/view-tabs";
import { listActivity, type Actor } from "@/lib/activity-log";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Napló" };

const VIEWS = [
  { value: "all", label: "Mind" },
  { value: "assistant", label: "Asszisztens" },
  { value: "automation", label: "Automatizálás" },
  { value: "dictation", label: "Diktálás" },
];
const ACTORS: Record<Actor, { label: string; icon: typeof Bot }> = {
  assistant: { label: "Asszisztens", icon: Sparkles },
  automation: { label: "Automatizálás", icon: Workflow },
  dictation: { label: "Diktálás", icon: Mic },
};

const day = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", day: "numeric", weekday: "long", timeZone: "Europe/Budapest" });
const time = new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Budapest" });

async function Content({ searchParams }: Pick<PageProps<"/activity">, "searchParams">) {
  const params = await searchParams;
  const actor = (["assistant", "automation", "dictation"] as const).find((a) => a === params.view) ?? null;
  const before = typeof params.before === "string" && !Number.isNaN(Date.parse(params.before)) ? params.before : null;
  const user = await getCurrentUser();
  const entries = await listActivity(user, { actor, before });

  if (!entries.length) {
    return (
      <Card>
        <EmptyState
          icon={Bot}
          title={before ? "Nincs korábbi bejegyzés" : "Még nincs bejegyzés"}
          description="Itt látod, mit csinált az asszisztens, az automatizálások és a diktálás: minden levelet, tervezetet, módosítást és kipipált teendőt."
        />
      </Card>
    );
  }

  // Grouped by day, newest first.
  const groups = new Map<string, typeof entries>();
  for (const e of entries) {
    const key = day.format(new Date(e.createdAt));
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const showNames = new Set(entries.map((e) => e.userName)).size > 1;
  const older = entries.length === 200 ? entries[entries.length - 1].createdAt : null;

  return (
    <div className="flex flex-col gap-6">
      {[...groups].map(([label, list]) => (
        <section key={label} className="flex flex-col gap-2">
          <h2 className="px-1 text-sm font-medium text-muted first-letter:uppercase">{label}</h2>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border">
              {list.map((e) => {
                const a = ACTORS[e.actor];
                const body = (
                  <>
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent" title={a.label}>
                      <a.icon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-ink">{e.summary}</span>
                      <span className="text-xs text-muted">
                        {a.label}
                        {showNames && e.userName ? ` · ${e.userName}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted tabular-nums">{time.format(new Date(e.createdAt))}</span>
                  </>
                );
                return (
                  <li key={e.id}>
                    {e.href ? (
                      <Link href={e.href} className="flex items-start gap-3 px-5 py-3 hover:bg-surface">
                        {body}
                      </Link>
                    ) : (
                      <div className="flex items-start gap-3 px-5 py-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      ))}
      {older && (
        <Link href={`/activity?${actor ? `view=${actor}&` : ""}before=${encodeURIComponent(older)}`} className="w-fit px-1 text-sm font-medium text-muted hover:text-ink">
          Korábbiak
        </Link>
      )}
    </div>
  );
}

export default function ActivityPage({ searchParams }: PageProps<"/activity">) {
  return (
    <PageTransition>
      <div className="flex flex-col gap-6">
        <PageHeader title="Napló" description="Mit csinált az AI és az automatizálások: minden levél, tervezet, módosítás és kipipált teendő, időrendben." />
        <Suspense fallback={<ViewTabsPlaceholder label="Ki csinálta" items={VIEWS} />}>
          <ViewTabs label="Ki csinálta" items={VIEWS} />
        </Suspense>
        <ListSuspense>
          <Content searchParams={searchParams} />
        </ListSuspense>
      </div>
    </PageTransition>
  );
}
