"use client";

import { Loader2, Zap } from "lucide-react";
import { useState, useTransition } from "react";
import { setAutomationAction } from "@/app/(app)/settings/automation-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { actionFailed } from "@/lib/action-failed";
import { AUTOMATIONS, kindLabels, type AutomationKey } from "@/lib/automation/consent-model";
import type { ConsentEvent, ConsentState } from "@/lib/automation/consents";
import { formatDateTime } from "@/lib/i18n/format";

const kindTone = { operational: "neutral", marketing: "warning", internal: "accent" } as const;

export function AutomationSettings({ states, events }: { states: ConsentState[]; events: ConsentEvent[] }) {
  return (
    <div className="flex flex-col gap-4">
      {states.map((s) => (
        <AutomationCard key={s.key} state={s} events={events.filter((e) => e.key === s.key)} />
      ))}
    </div>
  );
}

function AutomationCard({ state, events }: { state: ConsentState; events: ConsentEvent[] }) {
  const info = AUTOMATIONS[state.key];
  const [asking, setAsking] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [pending, start] = useTransition();
  const save = (key: AutomationKey, enabled: boolean) =>
    start(async () => {
      const r = await setAutomationAction(key, enabled, enabled ? info.version : null).catch(actionFailed);
      if (!r.ok) return void toast({ message: r.error });
      toast({ message: enabled ? `Bekapcsolva: ${info.title}` : `Kikapcsolva: ${info.title}` });
      setAsking(false);
      setAgreed(false);
    });

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base">
            <Zap className="size-4 text-muted" /> {info.title}
            <Badge tone={kindTone[info.kind]}>{kindLabels[info.kind]}</Badge>
            {state.enabled ? <Badge tone="success">Bekapcsolva</Badge> : <Badge>Kikapcsolva</Badge>}
          </h2>
          <p className="mt-2 text-sm text-text">{info.what}</p>
          {state.enabled && state.enabledAt && <p className="mt-1 text-xs text-muted">Bekapcsolva: {formatDateTime(state.enabledAt)} óta.</p>}
          {!state.enabled && !state.current && state.enabledAt && (
            <p className="mt-1 text-xs text-warning">A leírás megváltozott, mióta bekapcsoltad: amíg újra el nem fogadod, ki van kapcsolva.</p>
          )}
        </div>
        {state.enabled ? (
          <Button size="sm" variant="secondary" onClick={() => save(state.key, false)} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} Kikapcsolás
          </Button>
        ) : (
          !asking && (
            <Button size="sm" onClick={() => setAsking(true)} disabled={pending}>
              Bekapcsolás…
            </Button>
          )
        )}
      </div>

      {asking && !state.enabled && (
        <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span>{info.confirm}</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => save(state.key, true)} disabled={!agreed || pending}>
              {pending && <Loader2 className="animate-spin" />} Bekapcsolom
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setAsking(false);
                setAgreed(false);
              }}
            >
              Mégse
            </Button>
          </div>
        </div>
      )}

      {events.length > 0 && (
        <details className="text-xs text-muted">
          <summary className="cursor-pointer">Napló ({events.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {events.map((e, i) => (
              <li key={i}>
                {formatDateTime(e.at)} – {e.action === "on" ? "bekapcsolva" : "kikapcsolva"} (leírás v{e.noticeVersion})
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
