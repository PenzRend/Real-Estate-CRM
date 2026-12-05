"use client";

import { AlarmClock, CalendarClock, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { deleteTaskAction, restoreTaskDueAction, snoozeTaskAction } from "@/app/(app)/(teendok)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { failedToast, toast } from "@/components/ui/toaster";
import { actionFailed } from "@/lib/action-failed";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/i18n/format";
import { utcToZonedLocal } from "@/lib/i18n/timezone";
import { snoozeChoices } from "@/lib/tasks/snooze";

const item = "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-surface disabled:opacity-50 [&_svg]:size-4 [&_svg]:text-muted";

function DeleteButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="danger" disabled={pending}>
      {pending ? "Folyamatban…" : "Törlés"}
    </Button>
  );
}

/** The "…" of a task row: edit, snooze ("Halasztás") and delete. */
export function TaskMenu({ id, title, dueAt, done }: { id: string; title: string; dueAt: string | null; done: boolean }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [pending, startTransition] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const customInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) {
        setOpen(false);
        setCustom(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function snooze(to: string) {
    setOpen(false);
    setCustom(false);
    startTransition(async () => {
      const r = await snoozeTaskAction(id, to).catch(actionFailed);
      if (!r.ok) return failedToast(r);
      const previous = r.previous;
      toast({
        message: `Halasztva: ${formatDateTime(r.dueAt)}`,
        undo: async () => {
          const u = await restoreTaskDueAction(id, previous);
          if (!u.ok) throw Object.assign(new Error(u.error), { name: "UserMessage" });
        },
        undoneMessage: "A határidő visszaállt.",
      });
    });
  }

  return (
    <div ref={root} className="relative -my-1 shrink-0">
      <button
        type="button"
        aria-label={`${title} – műveletek`}
        title="Szerkesztés, halasztás, törlés"
        aria-expanded={open}
        disabled={pending}
        onClick={() => setOpen((o) => !o)}
        className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-strong hover:text-ink disabled:opacity-50"
      >
        <MoreHorizontal className="size-4" />
      </button>
      <div
        className={cn(
          "menu-motion absolute right-0 top-full z-30 mt-1 flex w-60 flex-col gap-0.5 rounded-2xl border border-border bg-background p-1.5 shadow-float",
          !open && "hidden",
        )}
      >
        <button
          type="button"
          className={item}
          onClick={() => {
            setOpen(false);
            router.push(`/tasks/${id}/edit?back=${encodeURIComponent(location.pathname + location.search)}`);
          }}
        >
          <Pencil /> Szerkesztés
        </button>
        {!done && (
          <>
            <p className="px-3 pt-2 pb-1 text-xs text-subtle">Halasztás</p>
            {snoozeChoices.map((c) => (
              <button key={c.value} type="button" className={item} onClick={() => snooze(c.value)}>
                <AlarmClock /> {c.label}
              </button>
            ))}
            {custom ? (
              <form
                className="flex items-center gap-1.5 px-1.5 py-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = customInput.current?.value ?? "";
                  if (v) snooze(v);
                }}
              >
                <Input
                  ref={customInput}
                  type="datetime-local"
                  aria-label="Új határidő"
                  required
                  autoFocus
                  defaultValue={utcToZonedLocal(dueAt)}
                  className="h-9 min-w-0 flex-1 px-2 text-sm"
                />
                <Button type="submit" size="sm">OK</Button>
              </form>
            ) : (
              <button type="button" className={item} onClick={() => setCustom(true)}>
                <CalendarClock /> Egyedi időpont…
              </button>
            )}
          </>
        )}
        <div className="my-1 border-t border-border" />
        <button
          type="button"
          className={cn(item, "text-danger [&_svg]:text-danger")}
          onClick={() => {
            setOpen(false);
            dialog.current?.showModal();
          }}
        >
          <Trash2 /> Törlés
        </button>
      </div>
      {/* Outside the menu: a hidden parent would keep the dialog from showing. */}
      <dialog
        ref={dialog}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl border border-border bg-background p-6 text-text shadow-float backdrop:bg-ink/30"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="text-lg">
          Törlöd a feladatot?
        </h2>
        <p className="mt-2 text-sm text-muted">„{title}” véglegesen törlődik, nem lehet visszaállítani.</p>
        <form
          action={async () => {
            const r = await deleteTaskAction(id).catch(actionFailed);
            dialog.current?.close();
            failedToast(r);
          }}
          className="mt-6 flex justify-end gap-2"
        >
          <Button variant="ghost" onClick={() => dialog.current?.close()}>
            Mégse
          </Button>
          <DeleteButton />
        </form>
      </dialog>
    </div>
  );
}
