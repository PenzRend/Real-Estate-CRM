"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Flag,
  Loader2,
  Mail,
  MessageSquareText,
  Phone,
  Search,
  Send,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { setFollowUpInDaysAction } from "@/app/(app)/clients/actions";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { toast } from "@/components/ui/toaster";
import { actionFailed } from "@/lib/action-failed";
import type { CommGroup, CommItem, CommKind, OutreachState } from "@/lib/clients/communication";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/i18n/format";

const icons: Record<CommKind, typeof Phone> = {
  call: Phone,
  meeting: Users,
  viewing: Eye,
  note: FileText,
  other: MessageSquareText,
  email_in: ArrowDownLeft,
  email_out: ArrowUpRight,
  email_logged: Mail,
  outbox: Send,
  task: CheckCircle2,
  status: Flag,
  created: UserPlus,
};

const kindLabels: Record<CommKind, string> = {
  call: "Hívás",
  meeting: "Találkozó",
  viewing: "Megtekintés",
  note: "Jegyzet",
  other: "Egyéb",
  email_in: "Bejövő e-mail",
  email_out: "Kimenő e-mail",
  email_logged: "E-mail (rögzítve)",
  outbox: "Automatikus e-mail",
  task: "Feladat",
  status: "Státusz",
  created: "Létrehozva",
};

const groupOf: Record<CommKind, CommGroup> = {
  call: "calls",
  meeting: "meetings",
  viewing: "meetings",
  note: "notes",
  other: "notes",
  email_in: "emails",
  email_out: "emails",
  email_logged: "emails",
  outbox: "emails",
  task: "changes",
  status: "changes",
  created: "changes",
};

const filters: { id: CommGroup | "all"; label: string }[] = [
  { id: "all", label: "Mind" },
  { id: "emails", label: "E-mailek" },
  { id: "calls", label: "Hívások" },
  { id: "meetings", label: "Találkozók" },
  { id: "notes", label: "Jegyzetek" },
  { id: "changes", label: "Változások" },
];

const PAGE = 40;
const DAY = 86_400_000;

function ago(iso: string, now: string) {
  const days = Math.floor((Date.parse(now) - Date.parse(iso)) / DAY);
  if (days <= 0) return "ma";
  if (days === 1) return "tegnap";
  return `${days} napja`;
}

export function CommunicationTimeline({
  clientId,
  items,
  state,
  nextFollowUpAt,
  now,
  hasEmail,
  editable,
}: {
  clientId: string;
  items: CommItem[];
  state: OutreachState;
  nextFollowUpAt: string | null;
  /** Server time, so "N napja" is the same on server and client. */
  now: string;
  /** The client has an email address (else emails can only be linked by hand). */
  hasEmail: boolean;
  editable: boolean;
}) {
  const [filter, setFilter] = useState<CommGroup | "all">("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [saving, start] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("hu");
    return items.filter(
      (it) =>
        (filter === "all" || groupOf[it.kind] === filter) &&
        (!q || [it.title, it.body, it.detail, it.property?.name].some((t) => t?.toLocaleLowerCase("hu").includes(q))),
    );
  }, [items, filter, query]);

  const followUp = (days: 1 | 3 | 7 | 14) =>
    start(async () => {
      const r = await setFollowUpInDaysAction(clientId, days).catch(actionFailed);
      toast({ message: r.ok ? "Utánkövetés beállítva." : r.error });
    });

  const overdue = nextFollowUpAt != null && nextFollowUpAt < now;
  const waitingDays = state.awaitingReplySince ? Math.floor((Date.parse(now) - Date.parse(state.awaitingReplySince)) / DAY) : null;

  return (
    <div className="flex flex-col gap-6">
      <Card className="grid grid-cols-2 gap-px overflow-hidden bg-border lg:grid-cols-4">
        <Stat label="Utolsó kapcsolat" value={state.lastContactAt ? formatDate(state.lastContactAt) : "Még nem volt"} sub={state.lastContactAt ? ago(state.lastContactAt, now) : null} />
        <Stat
          label="Utolsó válasza"
          value={state.lastIncomingAt ? formatDate(state.lastIncomingAt) : "Nincs bejövő levél"}
          sub={state.lastIncomingAt ? ago(state.lastIncomingAt, now) : null}
        />
        <Stat
          label="Válaszra vár"
          value={waitingDays == null ? "Nem" : waitingDays <= 0 ? "Ma írtál" : `${waitingDays} napja`}
          sub={state.awaitingReplySince ? `Utolsó leveled: ${formatDate(state.awaitingReplySince)}` : null}
          tone={waitingDays != null && waitingDays >= 3 ? "warning" : undefined}
        />
        <Stat
          label="Következő utánkövetés"
          value={nextFollowUpAt ? formatDateTime(nextFollowUpAt) : "Nincs beállítva"}
          sub={overdue ? "Lejárt" : null}
          tone={overdue ? "danger" : undefined}
        />
      </Card>

      {editable && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <CalendarClock className="size-4" />
          <span>Utánkövetés:</span>
          {([1, 3, 7, 14] as const).map((d) => (
            <Button key={d} variant="secondary" size="xs" disabled={saving} onClick={() => followUp(d)}>
              {d === 1 ? "holnap" : d === 7 ? "1 hét" : d === 14 ? "2 hét" : `${d} nap`}
            </Button>
          ))}
          {saving && <Loader2 className="size-4 animate-spin" />}
          <ButtonLink href={`/interactions/new?client=${clientId}`} variant="ghost" size="xs" className="ml-auto">
            + Hívás / jegyzet rögzítése
          </ButtonLink>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {filters.map((f) => {
            const count = f.id === "all" ? items.length : state.counts[f.id];
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setFilter(f.id);
                  setShown(PAGE);
                }}
                aria-pressed={filter === f.id}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors",
                  filter === f.id ? "bg-ink text-background" : "bg-surface text-muted hover:text-ink",
                )}
              >
                {f.label}
                {count > 0 && <span className="text-xs tabular-nums opacity-70">{count}</span>}
              </button>
            );
          })}
        </div>
        <label className="relative sm:w-64">
          <span className="sr-only">Keresés az előzményekben</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Keresés…"
            className="h-9 pl-9"
          />
        </label>
      </div>

      <Card>
        {visible.length ? (
          <ol className="relative px-5 py-2">
            <span aria-hidden className="absolute top-6 bottom-6 left-[35px] w-px bg-border" />
            {visible.slice(0, shown).map((it) => (
              <Entry key={it.id} item={it} />
            ))}
          </ol>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted">{query || filter !== "all" ? "Nincs találat." : "Még nincs előzmény."}</p>
        )}
        {visible.length > shown && (
          <div className="border-t border-border px-5 py-3 text-center">
            <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
              Továbbiak ({visible.length - shown})
            </Button>
          </div>
        )}
      </Card>

      <p className="px-1 text-xs text-subtle">
        Az e-mailek a saját összekapcsolt postafiókodból jönnek{hasEmail ? " (az ügyfélhez rendeltek és az e-mail-címére küldöttek / onnan érkezettek)" : ""}. A kollégák
        leveleit nem látod.{" "}
        {!hasEmail && "Adj meg e-mail-címet az ügyfélnél, hogy a levelezés magától ide kerüljön. "}
        <Link href="/inbox" className="underline underline-offset-2 hover:text-ink">
          Postafiók
        </Link>
      </p>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string | null; tone?: "warning" | "danger" }) {
  return (
    <div className="flex flex-col gap-1 bg-background px-5 py-4">
      <span className="text-xs text-muted">{label}</span>
      <span className={cn("text-[15px] font-medium text-ink", tone === "warning" && "text-warning", tone === "danger" && "text-danger")}>{value}</span>
      {sub && <span className="flex items-center gap-1 text-xs text-subtle">{tone && <Clock className="size-3" />}{sub}</span>}
    </div>
  );
}

function Entry({ item }: { item: CommItem }) {
  const Icon = icons[item.kind];
  const incoming = item.kind === "email_in";
  return (
    <li className="relative flex gap-4 py-4">
      <span
        className={cn(
          "z-10 grid size-8 shrink-0 place-items-center rounded-full border border-border bg-background text-muted",
          incoming && "border-accent/40 text-accent",
        )}
      >
        <Icon className="size-4" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
          <span className="font-medium text-ink">{kindLabels[item.kind]}</span>
          {item.badge && <Badge tone={item.badge === "Nem ment el" ? "danger" : item.badge === "Jóváhagyásra vár" ? "warning" : "neutral"}>{item.badge}</Badge>}
          {item.ai && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-medium text-accent">
              <Sparkles className="size-2.5" /> AI
            </span>
          )}
          <span className="text-xs text-muted">{formatDateTime(item.at)}</span>
          {item.property && (
            <Link href={`/properties/${item.property.id}`} className="text-xs text-accent hover:underline">
              {item.property.name}
            </Link>
          )}
        </p>
        {item.title && <p className="mt-1 text-sm break-words text-text">{item.title}</p>}
        {item.detail && <p className="mt-1 text-xs break-words text-muted">{item.detail}</p>}
        {item.body && (
          <details className="mt-2 text-xs text-muted">
            <summary className="cursor-pointer hover:text-ink">{item.kind.startsWith("email") || item.kind === "outbox" ? "Levél szövege" : "Részletek"}</summary>
            <p className="mt-1.5 rounded-lg bg-surface px-3 py-2 break-words whitespace-pre-line">{item.body}</p>
          </details>
        )}
      </div>
    </li>
  );
}
