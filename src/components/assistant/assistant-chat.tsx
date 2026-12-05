"use client";

import { ArrowUp, Building2, Check, CheckSquare, Compass, FileSignature, FileText, Handshake, History, Loader2, Mail, Maximize2, MessageSquareText, Mic, Minimize2, RotateCcw, Send, Sparkles, Square, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { askAssistantAction, confirmAssistantAction, finishDraftAction } from "@/app/(app)/assistant/actions";
import { toast } from "@/components/ui/toaster";
import type { Confirmation, EmailDraft } from "@/lib/assistant/actions";
import type { SavedMessage } from "@/lib/assistant/conversation";
import { permissionHref } from "@/lib/mail/provider";
import { Eyebrow } from "@/components/ui/badge";
import { parseAnswer, type Inline } from "@/lib/assistant/format";
import type { Source, SourceType } from "@/lib/assistant/tools";
import { cn } from "@/lib/cn";
import { actionFailed } from "@/lib/action-failed";
import { useVoiceCommand } from "./use-voice-command";
import { ASSISTANT_TASK_EVENT, OPEN_ASSISTANT_EVENT, VOICE_ANSWER_EVENT, VOICE_ASK_EVENT, VOICE_EVENT, type AssistantTask, type VoiceAnswer, type VoiceAsk } from "./voice-event";

type Message = { role: "user"; content: string; spoken?: boolean; label?: string } | { role: "assistant"; content: string; sources: Source[]; confirmations: Confirmation[]; drafts: EmailDraft[] };

/** A saved conversation reopened: its steps to approve and email drafts were never saved. */
const fromSaved = (messages: SavedMessage[]): Message[] => messages.map((m) => (m.role === "assistant" ? { ...m, confirmations: [], drafts: [] } : m));

const EXAMPLES = [
  "Kiket kell ma utánkövetnem?",
  "Írj fel egy feladatot holnap 10-re: ügyfeleket visszahívni",
  "Mely aktív ingatlanok illenek a vevőimhez?",
  "Készíts foglalási megállapodást a legutóbbi ügyletemhez",
];


const icons: Record<SourceType, typeof UserRound> = {
  client: UserRound,
  property: Building2,
  task: CheckSquare,
  interaction: MessageSquareText,
  email: Mail,
  page: Compass,
  document: FileText,
  contract: FileSignature,
  deal: Handshake,
};

/** A step the assistant prepared that reaches other people: runs only when the agent presses "Jóváhagyás". */
function ConfirmCard({ c }: { c: Confirmation }) {
  const [state, setState] = useState<"open" | "done" | "dismissed">("open");
  const [busy, start] = useTransition();
  const router = useRouter();
  if (state === "dismissed") return null;
  return (
    <div className={cn("pop-in rounded-2xl border p-3", state === "done" ? "border-success/30 bg-success-soft/40" : "border-accent/30 bg-accent-soft/40")}>
      <p className="text-sm font-medium text-ink">{c.label}</p>
      <p className="mt-0.5 text-xs text-muted">{c.detail}</p>
      {state === "done" ? (
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-success">
          <Check className="size-3.5" /> Kész
        </p>
      ) : (
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              start(async () => {
                const r = await confirmAssistantAction(c.token).catch(actionFailed);
                if (!r.ok) {
                  toast({ message: r.error });
                  return;
                }
                setState("done");
                toast({ message: r.message });
                if (r.href) router.push(r.href);
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-white hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Jóváhagyás
          </button>
          <button type="button" disabled={busy} onClick={() => setState("dismissed")} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-muted hover:text-ink">
            <X className="size-3.5" /> Mégse
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * An email the assistant wrote, open for editing like a new message in Gmail: it opens in a big
 * window over the page (the chat panel is too small to write in) and shrinks back into the chat.
 * The address goes in Címzett when Flavio has none.
 */
function ComposeCard({ d }: { d: EmailDraft }) {
  const [to, setTo] = useState(d.to);
  const [subject, setSubject] = useState(d.subject);
  const [body, setBody] = useState(d.body);
  const [state, setState] = useState<"open" | "sent" | "saved" | "dismissed">("open");
  const [big, setBig] = useState(true);
  const [problem, setProblem] = useState<{ error: string; href: string | null } | null>(null);
  const [busy, start] = useTransition();
  const toRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state === "open" && !to) toRef.current?.focus();
    // Only when the window opens or changes size, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [big, state]);
  useEffect(() => {
    if (!big || state !== "open") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Shrinks the email only; the assistant panel stays open.
      e.stopPropagation();
      setBig(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [big, state]);
  if (state === "dismissed") return null;
  if (state !== "open") {
    return (
      <div className="pop-in rounded-2xl border border-success/30 bg-success-soft/40 p-3">
        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
          <Check className="size-4" /> {state === "sent" ? `Elküldve: ${to}` : "A Kimenő levelek között vár"}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted">{subject}</p>
      </div>
    );
  }
  const finish = (mode: "send" | "outbox") =>
    start(async () => {
      setProblem(null);
      const r = await finishDraftAction({ clientId: d.clientId, propertyId: d.propertyId, to, subject, body }, mode).catch(actionFailed);
      if (!r.ok) {
        const href = "needsPermission" in r && r.needsPermission ? permissionHref("send", "/inbox") : "needsMailbox" in r && r.needsMailbox ? "/inbox" : null;
        setProblem({ error: r.error, href });
        if (/címzett|e-mail-cím/i.test(r.error)) toRef.current?.focus();
        return;
      }
      setState(mode === "send" ? "sent" : "saved");
      toast({ message: r.message });
    });
  const field = cn("w-full bg-transparent text-ink outline-none placeholder:text-subtle", big ? "text-[15px]" : "text-sm");
  const iconButton = "grid size-7 place-items-center rounded-full text-muted hover:bg-surface hover:text-ink";

  const editor = (
    <>
      <div className="flex items-center gap-2 border-b border-border bg-surface/60 px-3 py-2">
        <Mail className="size-4 text-muted" />
        <span className={cn("min-w-0 flex-1 truncate font-medium text-ink", big ? "text-sm" : "text-xs")}>Új levél · {d.clientName}</span>
        <button type="button" onClick={() => setBig((b) => !b)} className={iconButton} aria-label={big ? "Kis méret" : "Nagy ablakban"} title={big ? "Kis méret (Esc)" : "Nagy ablakban"}>
          {big ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        </button>
        <button type="button" onClick={() => setState("dismissed")} className={iconButton} aria-label="Elvetés" title="Elvetés">
          <X className="size-3.5" />
        </button>
      </div>
      <label className={cn("flex items-center gap-2 border-b px-3 py-2", big && "px-5 py-2.5", !to ? "border-accent/40 bg-accent-soft/30" : "border-border")}>
        <span className="w-14 shrink-0 text-xs text-muted">Címzett</span>
        <input ref={toRef} type="email" inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Írd be az e-mail-címet" className={field} />
      </label>
      {!d.to && <p className={cn("border-b border-border px-3 py-1.5 text-[11px] text-muted", big && "px-5")}>Ennek az ügyfélnek nincs e-mail-címe a Flavióban; amit ide írsz, elmentem hozzá.</p>}
      <label className={cn("flex items-center gap-2 border-b border-border px-3 py-2", big && "px-5 py-2.5")}>
        <span className="w-14 shrink-0 text-xs text-muted">Tárgy</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} className={field} />
      </label>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={big ? undefined : Math.min(14, Math.max(6, body.split("\n").length + 1))}
        className={cn(field, "block leading-relaxed", big ? "min-h-0 flex-1 resize-none px-5 py-4" : "resize-y px-3 py-2.5")}
      />
      {problem && (
        <p className={cn("border-t border-border px-3 py-2 text-xs text-danger", big && "px-5")}>
          {problem.error}{" "}
          {problem.href && (
            <a href={problem.href} className="font-medium text-accent underline">
              Beállítom
            </a>
          )}
        </p>
      )}
      <div className={cn("flex flex-wrap items-center gap-2 border-t border-border px-3 py-2.5", big && "px-5 py-3")}>
        <button
          type="button"
          disabled={busy || !to.trim()}
          onClick={() => finish("send")}
          className={cn("inline-flex items-center gap-1.5 rounded-full bg-primary font-medium text-white hover:bg-primary-hover disabled:opacity-50", big ? "px-5 py-2 text-sm" : "px-4 py-1.5 text-xs")}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Küldés
        </button>
        <button type="button" disabled={busy || !to.trim()} onClick={() => finish("outbox")} className={cn("rounded-full px-3 py-1.5 font-medium text-muted hover:text-ink disabled:opacity-50", big ? "text-sm" : "text-xs")}>
          Mentés később küldésre
        </button>
        {!to.trim() && <span className="text-[11px] text-subtle">Írd be a címzettet a küldéshez.</span>}
      </div>
    </>
  );

  // Drafts only arrive from an answer in the browser, so there is a document to portal into.
  if (big && typeof document !== "undefined") {
    return (
      <>
        {/* What stays in the chat while the big window is open. */}
        <button type="button" onClick={() => setBig(true)} className="flex w-full items-center gap-2 rounded-2xl border border-border bg-surface/60 px-3 py-2 text-left text-xs text-muted hover:text-ink">
          <Mail className="size-4" /> <span className="min-w-0 flex-1 truncate">Új levél · {d.clientName}: {subject}</span>
        </button>
        {createPortal(
          <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink/30 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && setBig(false)}>
            <div role="dialog" aria-label={`Új levél: ${d.clientName}`} className="pop-in flex w-full flex-col overflow-hidden bg-background shadow-float sm:h-[min(760px,calc(100dvh-3rem))] sm:max-w-3xl sm:rounded-3xl sm:border sm:border-border">
              {editor}
            </div>
          </div>,
          document.body,
        )}
      </>
    );
  }
  return <div className="pop-in overflow-hidden rounded-2xl border border-border-strong bg-background">{editor}</div>;
}

function Cite({ source, n }: { source: Source | undefined; n: number }) {
  if (!source) return null;
  return (
    <Link
      href={source.href}
      title={source.label}
      className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-soft px-1.5 align-text-top text-[11px] font-medium text-accent hover:bg-accent hover:text-white"
    >
      {n}
    </Link>
  );
}

function Parts({ parts, numberOf, sourceOf }: { parts: Inline[]; numberOf: (ref: string) => number; sourceOf: (ref: string) => Source | undefined }) {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "text" ? (
          <span key={i}>{p.text}</span>
        ) : p.kind === "bold" ? (
          <strong key={i} className="font-medium text-ink">{p.text}</strong>
        ) : (
          <Cite key={i} source={sourceOf(p.ref)} n={numberOf(p.ref)} />
        ),
      )}
    </>
  );
}

function Answer({ content, sources, confirmations, drafts }: { content: string; sources: Source[]; confirmations: Confirmation[]; drafts: EmailDraft[] }) {
  const sourceOf = (ref: string) => sources.find((s) => s.ref === ref);
  const numberOf = (ref: string) => sources.findIndex((s) => s.ref === ref) + 1;
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-text">
      {parseAnswer(content).map((block, i) =>
        block.kind === "paragraph" ? (
          <p key={i}>
            <Parts parts={block.parts} numberOf={numberOf} sourceOf={sourceOf} />
          </p>
        ) : (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5 marker:text-subtle">
            {block.items.map((item, j) => (
              <li key={j}>
                <Parts parts={item} numberOf={numberOf} sourceOf={sourceOf} />
              </li>
            ))}
          </ul>
        ),
      )}
      {drafts.map((d, i) => (
        <ComposeCard key={i} d={d} />
      ))}
      {confirmations.map((c) => (
        <ConfirmCard key={c.token} c={c} />
      ))}
      {sources.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
          <span className="text-xs text-muted">Források:</span>
          {sources.map((s, i) => {
            const Icon = icons[s.type];
            return (
              <Link
                key={s.ref}
                href={s.href}
                className="inline-flex max-w-64 items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-text hover:border-border-strong hover:bg-surface"
              >
                <span className="font-medium text-accent">{i + 1}</span>
                <Icon className="size-3 shrink-0 text-muted" />
                <span className="truncate">{s.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The chat. `compact` fits it into the corner panel: own scroll area, smaller welcome.
 * `persist` (the assistant page) saves the conversation on the server and keeps its id in
 * the address (?c=…), so a reload reopens it; `conversation` is the one the address names.
 */
export function AssistantChat({
  aiEnabled,
  compact = false,
  listenForVoice = false,
  persist = false,
  conversation = null,
}: {
  aiEnabled: boolean;
  compact?: boolean;
  listenForVoice?: boolean;
  persist?: boolean;
  conversation?: { id: string; messages: SavedMessage[] } | null;
}) {
  const [messages, setMessages] = useState<Message[]>(() => fromSaved(conversation?.messages ?? []));
  const [conversationId, setConversationId] = useState<string | null>(conversation?.id ?? null);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // Bumped whenever the chat switches to another conversation, so a late answer never lands in it.
  const [view, setView] = useState(0);
  const epoch = useRef(0);
  useEffect(() => {
    epoch.current = view;
  }, [view]);

  // Another conversation opened from the list (or "Új beszélgetés"): show it. Our own new
  // conversation getting its id into the address is not a change.
  const shownId = conversation?.id ?? null;
  const [syncedId, setSyncedId] = useState(shownId);
  if (shownId !== syncedId) {
    setSyncedId(shownId);
    if (shownId !== conversationId) {
      setConversationId(shownId);
      setMessages(fromSaved(conversation?.messages ?? []));
      setError(null);
      setView((v) => v + 1);
    }
  }
  const voice = useVoiceCommand((text) => ask(text, false, true));
  const startVoice = voice.start;

  // The sidebar's "Mondd Flaviónak" button.
  useEffect(() => {
    if (!listenForVoice || !aiEnabled) return;
    const go = () => void startVoice();
    window.addEventListener(VOICE_EVENT, go);
    return () => window.removeEventListener(VOICE_EVENT, go);
  }, [listenForVoice, aiEnabled, startVoice]);

  // What the menu's "Mondd Flaviónak" heard on a computer: answered here, with the panel closed.
  const askRef = useRef<(q: string, fromMenu: boolean) => void>(() => {});
  useEffect(() => {
    if (!listenForVoice) return;
    const onAsk = (e: Event) => askRef.current((e as CustomEvent<VoiceAsk>).detail.text, true);
    window.addEventListener(VOICE_ASK_EVENT, onAsk);
    return () => window.removeEventListener(VOICE_ASK_EVENT, onAsk);
  }, [listenForVoice]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  // A job from another screen, e.g. what a dictated note asked for: the panel opens and shows the work.
  const taskRef = useRef<(t: AssistantTask) => void>(() => {});
  useEffect(() => {
    if (!listenForVoice) return;
    const onTask = (e: Event) => {
      window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT));
      taskRef.current((e as CustomEvent<AssistantTask>).detail);
    };
    window.addEventListener(ASSISTANT_TASK_EVENT, onTask);
    return () => window.removeEventListener(ASSISTANT_TASK_EVENT, onTask);
  }, [listenForVoice]);

  useEffect(() => {
    askRef.current = (q, fromMenu) => ask(q, fromMenu);
    taskRef.current = (t) => ask(t.text, false, false, t.label);
  });

  function reply(r: VoiceAnswer) {
    window.dispatchEvent(new CustomEvent<VoiceAnswer>(VOICE_ANSWER_EVENT, { detail: r }));
  }

  /**
   * `spoken`: said aloud, so the chat shows "Hangüzenet" instead of the transcript (the AI still reads it).
   * `label`: shown instead of the text, for a job handed over by another screen.
   */
  function ask(question: string, fromMenu = false, spoken = fromMenu, label?: string) {
    const q = question.trim();
    if (!q || pending) {
      if (fromMenu) reply({ ok: false, error: q ? "Még az előző kérésen dolgozom. Egy pillanat." : "Nem értettem. Próbáld újra." });
      return;
    }
    const next: Message[] = [...messages, { role: "user", content: q, ...(spoken ? { spoken: true } : {}), ...(label ? { label } : {}) }];
    setMessages(next);
    setInput("");
    setError(null);
    const startedIn = view;
    start(async () => {
      const r = await askAssistantAction(
        // A saved conversation's context comes from the server: only the question travels.
        persist ? [{ role: "user", content: q }] : next.map((m) => ({ role: m.role, content: m.content })),
        { fromMenu, ...(persist ? { save: { conversationId, ...(spoken ? { spoken: true } : {}), ...(label ? { label } : {}) } } : {}) },
      ).catch(actionFailed);
      // The agent opened another conversation meanwhile: what was done is done, but this answer belongs elsewhere.
      if (epoch.current !== startedIn) {
        if (fromMenu) reply(r.ok ? { ok: true, answer: r.answer, href: null } : { ok: false, error: r.error });
        return;
      }
      if (r.ok) {
        setMessages([...next, { role: "assistant", content: r.answer, sources: r.sources, confirmations: r.confirmations, drafts: r.drafts }]);
        if (persist && r.conversationId && r.conversationId !== conversationId) {
          setConversationId(r.conversationId);
          // A reload reopens it; the list beside the chat picks it up.
          router.replace(`/assistant?c=${r.conversationId}`, { scroll: false });
        }
        if (!fromMenu) {
          if (r.navigate) router.push(r.navigate);
          return;
        }
        // Spoken into the menu: go to the page that shows the result. A step to approve, or an
        // answer without one page to show (a list of follow-ups, how-to steps), opens the panel.
        const target = r.confirmations.length || r.drafts.length ? null : (r.navigate ?? (r.sources.length === 1 ? r.sources[0].href : null));
        if (target) router.push(target);
        else window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT));
        reply({ ok: true, answer: r.answer, href: target });
      } else {
        setError(r.error);
        setMessages(messages);
        if (!spoken && !label) setInput(q);
        if (fromMenu) reply({ ok: false, error: r.error });
      }
    });
  }

  return (
    <div className={compact ? "flex min-h-0 flex-1 flex-col" : "mx-auto flex min-h-[70dvh] max-w-3xl flex-col"}>
      {messages.length === 0 ? (
        <div className={cn("flex flex-1 flex-col items-center justify-center text-center", compact && "overflow-y-auto px-5 py-6")}>
          {compact ? (
            <h2 className="text-xl leading-tight">Miben segíthetek?</h2>
          ) : (
            <>
              <Eyebrow>AI-asszisztens</Eyebrow>
              <h1 className="mt-5 text-[34px] leading-tight sm:text-[44px] sm:tracking-[-0.05em]">Kérdezz bármit</h1>
            </>
          )}
          <p className={cn("mt-3 max-w-md text-muted", compact && "text-sm")}>
            Kérdezz az ügyfeleidről és ingatlanaidról, vagy kérd meg, hogy csináljon meg valamit: feladatot, jegyzetet, szerződést, levelet. Szólhatsz is hozzá a mikrofonnal.
          </p>
          {aiEnabled && (
            <div className={cn("grid w-full gap-2", compact ? "mt-6" : "mt-10 sm:grid-cols-2")}>
              {EXAMPLES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => ask(q)}
                  className={cn(
                    "rounded-2xl border border-border text-left text-sm text-text transition-colors hover:border-border-strong hover:bg-surface",
                    compact ? "px-4 py-3" : "p-4",
                  )}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className={cn("flex flex-1 flex-col gap-6 pb-6", compact && "gap-5 overflow-y-auto px-4 pt-3")}>
          <div className="flex items-center justify-between">
            <Link href="/activity" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink" title="Mit csinált az asszisztens és az automatizálások">
              <History className="size-3.5" /> Napló
            </Link>
            <button
              type="button"
              onClick={() => {
                setView((v) => v + 1);
                setMessages([]);
                setConversationId(null);
                setError(null);
                if (persist && conversationId) router.push("/assistant", { scroll: false });
              }}
              className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink"
            >
              <RotateCcw className="size-3.5" /> Új beszélgetés
            </button>
          </div>
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="ml-auto max-w-[85%] rounded-2xl bg-primary px-4 py-2.5 text-[15px] text-white">
                {m.spoken ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="size-4" /> Hangüzenet
                  </span>
                ) : m.label ? (
                  <span className="inline-flex items-start gap-1.5">
                    <Mic className="mt-1 size-4 shrink-0" /> {m.label}
                  </span>
                ) : (
                  m.content
                )}
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                  <Sparkles className="size-4" />
                </span>
                <div className="min-w-0 flex-1 rounded-2xl border border-border bg-background px-4 py-3">
                  <Answer content={m.content} sources={m.sources} confirmations={m.confirmations} drafts={m.drafts} />
                </div>
              </div>
            ),
          )}
          {pending && (
            <div className="flex items-center gap-3 text-sm text-muted">
              <span className="grid size-8 place-items-center rounded-full bg-accent-soft text-accent">
                <Loader2 className="size-4 animate-spin" />
              </span>
              Keresem az adataid között…
            </div>
          )}
          <div ref={bottom} />
        </div>
      )}

      <form
        className={compact ? "border-t border-border p-3" : "sticky bottom-4 mt-6"}
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        {(error ?? voice.error) && (
          <p role="alert" className="mb-2 text-center text-sm text-danger">
            {error ?? voice.error}
          </p>
        )}
        {voice.state !== "idle" && (
          <div className="pop-in mb-2 flex items-center justify-center gap-3 rounded-2xl bg-accent-soft/60 px-4 py-2.5 text-sm text-accent">
            {voice.state === "listening" ? (
              <>
                <span className="flex h-5 items-center gap-0.5" aria-hidden>
                  {[0.6, 1, 0.75, 0.9, 0.5].map((k, i) => (
                    <span key={i} className="w-1 rounded-full bg-accent transition-[height] duration-100" style={{ height: `${Math.max(4, voice.level * 20 * k)}px` }} />
                  ))}
                </span>
                Hallgatlak… ha végeztél, koppints a piros gombra
              </>
            ) : (
              <>
                <Loader2 className="size-4 animate-spin" /> Dolgozom rajta…
              </>
            )}
          </div>
        )}
        <div className={cn("flex items-end gap-2 rounded-3xl border border-border-strong bg-background p-2 pl-5 focus-within:border-ink", !compact && "shadow-float")}>
          <Sparkles className="mb-3 size-4 shrink-0 text-accent" />
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(input);
              }
            }}
            rows={1}
            disabled={!aiEnabled}
            placeholder={aiEnabled ? (compact ? "Kérdezz bármit…" : "Kérdezz bármit az ügyfeleidről, ingatlanaidról, feladataidról…") : "Az AI most nem érhető el."}
            aria-label="Kérdés az AI-asszisztensnek"
            className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-ink placeholder:text-subtle focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (voice.state === "listening") return voice.stop();
              voice.clearError();
              void voice.start();
            }}
            disabled={!aiEnabled || pending || voice.state === "transcribing"}
            aria-label={voice.state === "listening" ? "Felvétel befejezése" : "Mondd el hangosan"}
            title={voice.state === "listening" ? "Befejezés" : "Mondd el hangosan"}
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-full disabled:opacity-40",
              voice.state === "listening" ? "bg-danger text-white" : "text-muted hover:bg-surface hover:text-ink",
            )}
          >
            {voice.state === "listening" ? <Square className="size-3.5 fill-current" /> : <Mic className="size-4" />}
          </button>
          <button
            type="submit"
            disabled={!aiEnabled || pending || !input.trim()}
            aria-label="Küldés"
            className={cn("grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white disabled:opacity-40")}
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
        {!compact && (
          <p className="mt-2 text-center text-xs text-muted">
            Feladatot, jegyzetet, ügyfelet és szerződéstervezetet magától létrehoz; a megtekintést és az ügylet léptetését előbb jóváhagyod, levelet pedig sosem küld el magától.{" "}
            {persist ? "A beszélgetést 90 napig megőrizzük az előzményeid között (csak te látod); a jóváhagyásra váró lépések és a levélvázlatok nem kerülnek bele." : "A beszélgetést nem mentjük."}
          </p>
        )}
      </form>
    </div>
  );
}
