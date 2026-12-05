"use client";

import { Check, ChevronDown, MessagesSquare, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteConversationAction } from "@/app/(app)/assistant/actions";
import { toast } from "@/components/ui/toaster";
import { actionFailed } from "@/lib/action-failed";
import type { ConversationSummary } from "@/lib/assistant/conversation";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/i18n/format";

/** The agent's recent assistant conversations above the chat: reopen one, or delete it. */
export function ConversationList({ conversations, currentId }: { conversations: ConversationSummary[]; currentId: string | null }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!conversations.length) return null;

  function remove(id: string) {
    start(async () => {
      const r = await deleteConversationAction(id).catch(actionFailed);
      setAsking(null);
      if (!r.ok) {
        toast({ message: r.error });
        return;
      }
      toast({ message: "Beszélgetés törölve." });
      if (id === currentId) router.push("/assistant", { scroll: false });
    });
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <MessagesSquare className="size-4" /> Korábbi beszélgetések ({conversations.length})
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="pop-in mt-2 flex flex-col divide-y divide-border rounded-2xl border border-border bg-background">
          {conversations.map((c) => (
            <li key={c.id} className={cn("flex items-center gap-2 px-2 py-1", c.id === currentId && "bg-surface/60")}>
              <Link href={`/assistant?c=${c.id}`} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 flex-col rounded-xl px-2 py-1.5 hover:bg-surface">
                <span className="truncate text-sm text-ink">{c.title}</span>
                <span className="text-xs text-muted">{formatDateTime(c.updatedAt)}</span>
              </Link>
              {asking === c.id ? (
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
                  Törlöd?
                  <button type="button" disabled={busy} onClick={() => remove(c.id)} className="grid size-8 place-items-center rounded-full text-danger hover:bg-danger-soft" aria-label="Igen, törlés">
                    <Check className="size-4" />
                  </button>
                  <button type="button" disabled={busy} onClick={() => setAsking(null)} className="grid size-8 place-items-center rounded-full hover:bg-surface hover:text-ink" aria-label="Mégse">
                    <X className="size-4" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setAsking(c.id)}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface hover:text-danger"
                  aria-label={`Törlés: ${c.title}`}
                  title="Törlés"
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
