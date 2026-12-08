import { Hourglass } from "lucide-react";
import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import type { AwaitingReply } from "@/lib/clients/awaiting-reply";

const DAY = 86_400_000;

/** On the dashboard: clients who have not answered the agent's last email. */
export function AwaitingReplyCard({ items, total, now }: { items: AwaitingReply[]; total: number; now: Date }) {
  return (
    <Card>
      <CardHeader title="Válaszra vár" count={total} />
      <ul className="divide-y divide-border">
        {items.map((i) => {
          const days = Math.floor((now.getTime() - Date.parse(i.sentAt)) / DAY);
          return (
            <li key={i.clientId}>
              <Link href={`/clients/${i.clientId}?tab=kommunikacio`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
                  <Hourglass className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{i.name}</span>
                  {i.subject && <span className="block truncate text-xs text-muted">{i.subject}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted tabular-nums">{days} napja</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {total > items.length && <p className="border-t border-border px-5 py-3 text-xs text-muted">És még {total - items.length} ügyfél.</p>}
    </Card>
  );
}
