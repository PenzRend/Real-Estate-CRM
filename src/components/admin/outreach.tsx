"use client";

import { ArrowDownLeft, ArrowUpRight, Check, ChevronDown, ChevronRight, ClipboardPaste, Loader2, Mail, Pencil, Plus, RefreshCw, Search, Send, Trash2, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import {
  deleteProspectAction,
  deleteTemplateAction,
  importProspectsAction,
  previewOutreachAction,
  refreshOutreachAction,
  saveAutoAcceptAction,
  savePilotStartAction,
  saveProspectAction,
  sendPilotCodesNowAction,
  saveTemplateAction,
  sendOutreachAction,
  updateProspectAction,
} from "@/app/(app)/admin/outreach-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { toast } from "@/components/ui/toaster";
import { actionFailed } from "@/lib/action-failed";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/i18n/format";
import { utcToZonedLocal } from "@/lib/i18n/timezone";
import type { AutoAccept, OutreachTemplate, PilotStart, Prospect, ProspectStatus, TemplatePurpose } from "@/lib/outreach/data";
import { PILOT_RECEIVED_STARTER } from "@/lib/outreach/pilot-received";
import { pilotCodesDue } from "@/lib/outreach/pilot-start";
import { OUTREACH_FIELDS } from "@/lib/outreach/template";

// Mirrors of the server's lists (that module is server-only).
const STATUSES: ProspectStatus[] = ["requested", "selected", "new", "contacted", "invited", "replied", "interested", "meeting", "signed_up", "not_interested", "declined", "bounced"];
const statusLabels: Record<ProspectStatus, string> = {
  requested: "Pilot igénylés",
  selected: "Kiválasztva",
  new: "Új",
  invited: "Meghívva",
  declined: "Elutasítva",
  contacted: "Megkeresve",
  replied: "Válaszolt",
  interested: "Érdeklődik",
  meeting: "Egyeztetés",
  signed_up: "Regisztrált",
  not_interested: "Nem érdekli",
  bounced: "Hibás cím",
};

const DAY = 86_400_000;
const BULK_MAX = 25;

const STARTER = {
  name: "Első megkeresés",
  subject: "Hívás után nincs több gépelés – 2 perces videó",
  body: `Szia {{keresztnev}}!

Orosz Géza vagyok. {{szemelyes}} – ezért írok neked.

Ingatlanosoknak építettem egy CRM-et, a Flaviót. A lényege: egy hívás vagy megtekintés után elmondod pár mondatban, mi történt, és a Flavio kitölti az ügyfél adatait, összepárosítja a megfelelő ingatlanokkal, és felírja a teendőket. Nincs esti gépelés, nem marad el a visszahívás.

Két perces videóban megmutatom, hogyan működik (regisztráció nem kell hozzá):
{{bemutato}}

Most néhány ingatlanossal közösen tesztelem, és a visszajelzéseik alapján fejlesztem tovább. Ha kipróbálnád, ezzel a meghívókóddal 30 napig ingyenes, kártya nélkül: {{kod}}
Regisztráció: {{link}}

Ha nem aktuális, egy "nem" is teljesen rendben van – nem fogok többször írni.

Üdv,
Orosz Géza
Flavio – www.flavio.hu`,
};

const purposeLabels: Record<TemplatePurpose, string> = { pilot_received: "Pilot visszaigazolás", pilot_selected: "Pilot kiválasztás", pilot_accept: "Pilot elfogadása", pilot_decline: "Pilot elutasítása" };

const STARTERS: Record<TemplatePurpose, { name: string; subject: string; body: string; purpose: TemplatePurpose }> = {
  pilot_received: { ...PILOT_RECEIVED_STARTER, purpose: "pilot_received" },
  pilot_selected: {
    name: "Pilot kiválasztás",
    purpose: "pilot_selected",
    subject: "Bekerültél a Flavio pilotba!",
    body: `Szia {{keresztnev}}!

Gratulálok, bekerültél a Flavio pilot tesztelői közé!

A pilot január 15-én 10 órakor indul: akkor e-mailben megkapod a meghívókódodat és a regisztrációs linket. Addig nincs teendőd.

30 napig ingyenes, kártya nélkül. Ha előtte megnéznéd, hogyan működik: {{bemutato}}

Üdv,
Orosz Géza
Flavio – www.flavio.hu`,
  },
  pilot_accept: {
    name: "Pilot elfogadása",
    purpose: "pilot_accept",
    subject: "Indul a Flavio pilot – itt a meghívókódod",
    body: `Szia {{keresztnev}}!

Ma indul a Flavio pilot – köszönöm, hogy velem tesztelsz!

A meghívókódod: {{kod}}
Ezzel a linkkel regisztrálhatsz: {{link}}

30 napig ingyenes, kártya nélkül. Ha bármi kérdésed van, vagy szívesen vennéd, hogy az első napokban végigmenjünk együtt a beállításon (postafiók, ügyfelek importja), csak válaszolj erre a levélre.

Ha előtte megnéznéd, hogyan működik: {{bemutato}}

Üdv,
Orosz Géza
Flavio – www.flavio.hu`,
  },
  pilot_decline: {
    name: "Pilot elutasítása",
    purpose: "pilot_decline",
    subject: "A Flavio pilot jelentkezésed",
    body: `Szia {{keresztnev}}!

Köszönöm, hogy jelentkeztél a Flavio pilotra. A mostani tesztkör sajnos betelt, de felírtalak: amint indul a következő, elsőként szólok.

Üdv,
Orosz Géza
Flavio – www.flavio.hu`,
  },
};

function ago(iso: string | null, now: number) {
  if (!iso) return "—";
  const d = Math.floor((now - Date.parse(iso)) / DAY);
  return d <= 0 ? "ma" : d === 1 ? "tegnap" : `${d} napja`;
}

function Section({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OutreachTab({
  templates,
  prospects,
  mailbox,
  autoAccept,
  pilotStart,
  confirmationReady,
  syncError,
  now,
}: {
  templates: OutreachTemplate[];
  prospects: Prospect[];
  mailbox: { address: string; canSend: boolean; status: string } | null;
  autoAccept: AutoAccept | null;
  pilotStart: PilotStart | null;
  confirmationReady: boolean;
  syncError: boolean;
  now: number;
}) {
  const [refreshing, startRefresh] = useTransition();
  const refreshNow = () =>
    startRefresh(async () => {
      const r = await refreshOutreachAction().catch(actionFailed);
      if (!r.ok) {
        toast({ message: r.error });
        return;
      }
      toast({ message: r.mailError ? `Postafiók: ${r.mailError}` : r.found ? `${r.found} új levél a megkeresésekhez.` : "Nincs új levél." });
    });

  const contacted = prospects.filter((p) => p.sentCount > 0 || p.status !== "new");
  const replied = prospects.filter((p) => p.repliedAt || ["replied", "interested", "meeting", "signed_up"].includes(p.status));
  const signedUp = prospects.filter((p) => p.status === "signed_up");
  const due = prospects.filter((p) => p.nextFollowUpAt && Date.parse(p.nextFollowUpAt) <= now && !["signed_up", "not_interested", "declined", "bounced", "requested", "selected"].includes(p.status));
  const rate = contacted.length ? Math.round((replied.length / contacted.length) * 100) : 0;

  const sendReady = mailbox && mailbox.canSend && mailbox.status === "active";
  const requests = prospects.filter((p) => p.status === "requested").sort((a, b) => (b.requestedAt ?? "").localeCompare(a.requestedAt ?? ""));
  const selected = prospects.filter((p) => p.status === "selected");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface px-5 py-3 text-sm">
        <span className="flex items-center gap-2 text-text">
          <Mail className="size-4 text-muted" />
          {sendReady ? (
            <>
              Küldés innen: <span className="font-medium text-ink">{mailbox.address}</span>
            </>
          ) : (
            <>
              {mailbox ? "A postafiókodból nem lehet küldeni (engedély vagy újrakapcsolás kell)." : "Nincs összekapcsolt postafiók."}{" "}
              <Link href="/inbox" className="font-medium text-ink underline underline-offset-2">
                Levelek → postafiók
              </Link>
            </>
          )}
        </span>
        <Button variant="secondary" size="sm" onClick={refreshNow} disabled={refreshing}>
          {refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Válaszok frissítése
        </Button>
      </div>
      {syncError && <p className="rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">A válaszok egyeztetése most nem sikerült. Próbáld a frissítést.</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Pilot igénylés" value={requests.length} warn={requests.length > 0} />
        <Stat label="Kiválasztva" value={selected.length} />
        <Stat label="Kapcsolatok" value={prospects.length} />
        <Stat label="Megkeresve" value={contacted.length} />
        <Stat label="Válaszolt" value={replied.length} sub={contacted.length ? `${rate}%` : undefined} />
        <Stat label="Regisztrált" value={signedUp.length} />
        <Stat label="Utánkövetés esedékes" value={due.length} warn={due.length > 0} />
      </div>

      <Requests requests={requests} templates={templates} canSend={Boolean(sendReady)} confirmationReady={confirmationReady} autoAccept={autoAccept} autoInvited={prospects.filter((p) => p.autoInvitedAt)} />
      <SelectedTesters
        key={pilotStart?.at ?? "none"}
        selected={selected}
        start={pilotStart}
        hasCodeTemplate={templates.some((t) => t.purpose === "pilot_accept")}
        canSend={Boolean(sendReady)}
        now={now}
      />
      <Prospects prospects={prospects} templates={templates} now={now} canSend={Boolean(sendReady)} />
      <Templates templates={templates} />
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: number; sub?: string; warn?: boolean }) {
  return (
    <div className="rounded-2xl border border-border px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("mt-1 text-xl font-medium text-ink tabular-nums", warn && "text-warning")}>
        {value}
        {sub && <span className="ml-1.5 text-sm font-normal text-muted">{sub}</span>}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- pilot requests

function Requests({
  requests,
  templates,
  confirmationReady,
  canSend,
  autoAccept,
  autoInvited,
}: {
  requests: Prospect[];
  templates: OutreachTemplate[];
  confirmationReady: boolean;
  canSend: boolean;
  autoAccept: AutoAccept | null;
  autoInvited: Prospect[];
}) {
  const accept = templates.find((t) => t.purpose === "pilot_selected");
  const decline = templates.find((t) => t.purpose === "pilot_decline");
  return (
    <Section
      title="Pilot igénylések"
      description="A főoldal űrlapjáról. Jelentkezéskor a Brevón keresztül, a flavio.hu címről visszaigazolást kapnak (a „Pilot visszaigazolás” sablon, vagy a beépített szöveg), benne az elfogadott feltételekkel. Kiválasztáskor a „Pilot kiválasztás” sablon megy ki (kód nélkül): bekerült, és mikor indul. A kódot a kezdés napján kapja meg. Elutasításhoz a „Pilot elutasítása” sablon."
    >
      {autoAccept && <AutoAcceptSettings key={`${autoAccept.enabled}-${autoAccept.limit}-${autoAccept.used}`} s={autoAccept} hasTemplate={Boolean(accept)} canSend={canSend} invited={autoInvited} />}
      <p className={cn("rounded-xl px-4 py-3 text-sm", confirmationReady ? "bg-surface text-muted" : "bg-warning-soft text-warning")}>
        {confirmationReady
          ? `Visszaigazolás: ${templates.some((t) => t.purpose === "pilot_received") ? "a „Pilot visszaigazolás” sablonnal" : "a beépített szöveggel (saját sablont lent hozhatsz létre)"} megy ki minden új jelentkezőnek.`
          : "A jelentkezők most nem kapnak visszaigazolást: hiányzik a BREVO_API_KEY a Vercel beállításaiból."}
      </p>
      {(!accept || !decline) && (
        <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
          {!accept && !decline ? "Még nincs kiválasztó és elutasító sablon." : !accept ? "Még nincs kiválasztó sablon." : "Még nincs elutasító sablon."} Lent, a Sablonok
          résznél egy kattintással létrehozhatod őket.
        </p>
      )}
      {requests.length ? (
        <ul className="flex flex-col gap-3">
          {requests.map((p) => (
            <RequestCard key={p.id} p={p} templates={templates} accept={accept} decline={decline} canSend={canSend} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-surface px-4 py-6 text-center text-sm text-muted">Nincs új igénylés.</p>
      )}
    </Section>
  );
}

function SelectedTesters({
  selected,
  start,
  hasCodeTemplate,
  canSend,
  now,
}: {
  selected: Prospect[];
  start: PilotStart | null;
  hasCodeTemplate: boolean;
  canSend: boolean;
  now: number;
}) {
  const [value, setValue] = useState(start?.at ? utcToZonedLocal(start.at) : "");
  const [pending, startTransition] = useTransition();
  const due = pilotCodesDue(start?.at, new Date(now));
  const saveStart = () =>
    startTransition(async () => {
      const r = await savePilotStartAction({ start: value }).catch(actionFailed);
      toast({ message: r.ok ? (value ? "Kezdés mentve." : "Automatikus küldés kikapcsolva.") : r.error });
    });
  const sendNow = () =>
    startTransition(async () => {
      if (!window.confirm(`Most kiküldöd a meghívókódot mind a(z) ${selected.length} kiválasztott tesztelőnek?`)) return;
      const r = await sendPilotCodesNowAction().catch(actionFailed);
      toast({ message: r.ok ? (r.failed ? `${r.sent} kód kiment, ${r.failed} nem.` : `${r.sent} kód kiment.`) : r.error });
    });
  return (
    <Section
      title={`Kiválasztott tesztelők (${selected.length})`}
      description="Ők már tudják, hogy bekerültek. A beállított kezdéskor (pár percen belül) a „Pilot elfogadása” sablonnal megkapják a meghívókódot; ha valaki addig nem kap kódot, itt marad."
    >
      <div className="flex flex-wrap items-end gap-3 rounded-xl bg-surface px-4 py-3">
        <Field label="Kódok kiküldése (Budapest)" htmlFor="pilot-start">
          <Input id="pilot-start" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} className="w-56" />
        </Field>
        <Button size="sm" variant="secondary" onClick={saveStart} disabled={pending}>
          Mentés
        </Button>
        <Button size="sm" onClick={sendNow} disabled={pending || !selected.length || !hasCodeTemplate || !canSend}>
          {pending ? <Loader2 className="animate-spin" /> : <Send />} Kódok kiküldése most
        </Button>
        <p className="w-full text-sm text-muted">
          {!start?.at
            ? "Nincs beállított kezdés: a kódok csak a gombbal mennek ki."
            : due
              ? "A kezdés ideje elmúlt: a még várakozók pár percen belül megkapják a kódot."
              : `A kódok ${formatDateTime(start.at)}-kor, pár percen belül mennek ki.`}
        </p>
        {(!hasCodeTemplate || !canSend) && (
          <p className="w-full text-sm text-warning">
            {!hasCodeTemplate ? "Kell egy „Pilot elfogadása” sablon a {{kod}} mezővel (lent, a Sablonoknál)" : "Kell egy csatlakoztatott, küldésre jogosult postafiók"} – nélküle a kódok nem mennek ki.
          </p>
        )}
      </div>
      {selected.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
          {selected.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium text-ink">{p.fullName}</span>
                <span className="text-muted"> · {[p.agency, p.city].filter(Boolean).join(" · ") || p.email}</span>
              </span>
              <span className="text-xs text-subtle break-all">{p.email}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-surface px-4 py-6 text-center text-sm text-muted">Még nincs kiválasztott tesztelő.</p>
      )}
    </Section>
  );
}

function AutoAcceptSettings({ s, hasTemplate, canSend, invited }: { s: AutoAccept; hasTemplate: boolean; canSend: boolean; invited: Prospect[] }) {
  const [enabled, setEnabled] = useState(s.enabled);
  const [limit, setLimit] = useState(String(s.limit));
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const left = Math.max(s.limit - s.used, 0);
  const save = (resetUsed = false) =>
    start(async () => {
      if (resetUsed && !window.confirm("Újrakezded a számlálást? Ezután újra az első igénylések kapnak automatikusan meghívót.")) return;
      const r = await saveAutoAcceptAction({ enabled, limit: Number(limit) || 0, resetUsed }).catch(actionFailed);
      toast({ message: r.ok ? "Mentve." : r.error });
    });
  const active = s.enabled && left > 0;
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text">
          <b className="text-ink">Automatikus meghívó:</b>{" "}
          {!s.enabled
            ? "kikapcsolva, minden igénylést te bírálsz el."
            : left > 0
              ? `az első ${s.limit} igénylő azonnal megkapja a kódot e-mailben. Eddig ${s.used} ment ki, még ${left} van hátra; utána te bírálod el őket.`
              : `mind a ${s.limit} automatikus meghívó kiment. Az újakat te bírálod el.`}
        </p>
        <Button size="xs" variant="ghost" onClick={() => setOpen((o) => !o)}>
          {open ? "Bezárás" : "Beállítás"}
        </Button>
      </div>
      {active && (!hasTemplate || !canSend) && (
        <p className="text-sm text-warning">
          {!hasTemplate ? "Kell hozzá egy „Pilot elfogadása” sablon" : "Kell hozzá egy csatlakoztatott, küldésre jogosult postafiók"} – addig az igénylések
          ide kerülnek, elbírálásra.
        </p>
      )}
      {open && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 text-sm text-text">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-ink" /> Bekapcsolva
          </label>
          <Field label="Hány igénylő kapjon automatikusan" htmlFor="auto-limit">
            <Input id="auto-limit" type="number" min={0} max={1000} value={limit} onChange={(e) => setLimit(e.target.value)} className="w-28" />
          </Field>
          <Button size="sm" onClick={() => save()} disabled={pending}>
            Mentés
          </Button>
          <Button size="sm" variant="ghost" onClick={() => save(true)} disabled={pending || s.used === 0}>
            Számláló nullázása
          </Button>
        </div>
      )}
      {open && invited.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted">
          {invited.map((p) => (
            <li key={p.id}>
              {p.fullName} · {p.email} · {p.autoInvitedAt ? formatDateTime(p.autoInvitedAt) : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RequestCard({
  p,
  templates,
  accept,
  decline,
  canSend,
}: {
  p: Prospect;
  templates: OutreachTemplate[];
  accept: OutreachTemplate | undefined;
  decline: OutreachTemplate | undefined;
  canSend: boolean;
}) {
  const [mode, setMode] = useState<"accept" | "decline" | null>(null);
  const [pending, start] = useTransition();
  const markDeclined = () =>
    start(async () => {
      if (!window.confirm(`Elutasítod ${p.fullName} igénylését levél nélkül?`)) return;
      const r = await updateProspectAction(p.id, { status: "declined" }).catch(actionFailed);
      toast({ message: r.ok ? "Elutasítva." : r.error });
    });
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-ink">{p.fullName}</p>
          <p className="text-sm break-all text-muted">
            <a href={`mailto:${p.email}`} className="hover:text-ink">
              {p.email}
            </a>
            {p.phone && (
              <>
                {" · "}
                <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="hover:text-ink">
                  {p.phone}
                </a>
              </>
            )}
          </p>
          {(p.agency || p.city) && <p className="text-sm text-muted">{[p.agency, p.city].filter(Boolean).join(" · ")}</p>}
        </div>
        <span className="text-xs text-subtle">{p.requestedAt ? formatDateTime(p.requestedAt) : ""}</span>
      </div>
      {p.requestMessage && <p className="rounded-lg bg-surface px-3 py-2 text-sm whitespace-pre-line text-text">{p.requestMessage}</p>}
      <p className={cn("text-xs", p.termsAcceptedAt ? "text-muted" : "text-warning")}>
        {p.termsAcceptedAt
          ? `Elfogadta a pilot feltételeit (tesztverzió, titoktartás, záró visszajelző hívás): ${formatDateTime(p.termsAcceptedAt)}${p.termsVersion ? `, ${p.termsVersion} változat` : ""}`
          : "A pilot feltételeit még nem fogadta el (a régi űrlapon jelentkezett)."}
      </p>
      {mode === null ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setMode("accept")} disabled={!accept}>
            <Check /> Kiválasztás
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setMode("decline")} disabled={!decline}>
            <X /> Elutasítás levéllel
          </Button>
          <Button size="sm" variant="ghost" onClick={markDeclined} disabled={pending}>
            Elutasítás levél nélkül
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Composer
            prospect={p}
            templates={templates}
            canSend={canSend}
            initialTemplateId={(mode === "accept" ? accept : decline)?.id}
            onSent={() => setMode(null)}
          />
          <Button size="xs" variant="ghost" className="self-start" onClick={() => setMode(null)}>
            Mégse
          </Button>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- templates

function Templates({ templates }: { templates: OutreachTemplate[] }) {
  const [editing, setEditing] = useState<OutreachTemplate | "new" | null>(templates.length ? null : "new");
  const [pending, start] = useTransition();
  const remove = (t: OutreachTemplate) =>
    start(async () => {
      if (!window.confirm(`Törlöd a(z) „${t.name}” sablont?`)) return;
      const r = await deleteTemplateAction(t.id).catch(actionFailed);
      toast({ message: r.ok ? "Sablon törölve." : r.error });
    });

  return (
    <Section
      title="Sablonok"
      description="A {{mező}} helyére küldéskor a kapcsolat adata kerül. Küldés előtt minden levelet látsz és átírhatsz."
      action={
        editing === null && (
          <div className="flex flex-wrap gap-2">
            {(["pilot_received", "pilot_selected", "pilot_accept", "pilot_decline"] as const)
              .filter((k) => !templates.some((t) => t.purpose === k))
              .map((k) => (
                <Button key={k} size="sm" variant="secondary" onClick={() => setEditing({ id: "", updatedAt: "", ...STARTERS[k] })}>
                  <Plus /> {purposeLabels[k]} sablon
                </Button>
              ))}
            <Button size="sm" variant="secondary" onClick={() => setEditing("new")}>
              <Plus /> Új sablon
            </Button>
          </div>
        )
      }
    >
      {editing && <TemplateEditor template={editing === "new" ? null : editing} starter={!templates.length} onDone={() => setEditing(null)} />}
      {templates.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {templates.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                  {t.name}
                  {t.purpose && <Badge tone="accent">{purposeLabels[t.purpose]}</Badge>}
                </p>
                <p className="truncate text-xs text-muted">{t.subject}</p>
              </div>
              <span className="hidden text-xs text-subtle sm:inline">{formatDate(t.updatedAt)}</span>
              <Button size="xs" variant="ghost" onClick={() => setEditing(t)} aria-label="Szerkesztés">
                <Pencil />
              </Button>
              <Button size="xs" variant="ghost" onClick={() => remove(t)} disabled={pending} aria-label="Törlés">
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function TemplateEditor({ template, starter, onDone }: { template: OutreachTemplate | null; starter: boolean; onDone: () => void }) {
  const init = template ?? (starter ? { ...STARTER, purpose: null } : { name: "", subject: "", body: "", purpose: null });
  // A starter for a purpose arrives without an id: it is saved as new.
  const id = template?.id || null;
  const [purpose, setPurpose] = useState<TemplatePurpose | "">(init.purpose ?? "");
  const [name, setName] = useState(init.name);
  const [subject, setSubject] = useState(init.subject);
  const [body, setBody] = useState(init.body);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const insert = (key: string) => setBody((b) => `${b}{{${key}}}`);
  const save = () =>
    start(async () => {
      const r = await saveTemplateAction(id, { name, subject, body, purpose: purpose || null }).catch(actionFailed);
      if (!r.ok) return setError(r.error);
      toast({ message: "Sablon mentve." });
      onDone();
    });
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
        <Field label="Használat" htmlFor="tpl-purpose">
          <Select id="tpl-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value as TemplatePurpose | "")}>
            <option value="">Megkeresés (általános)</option>
            <option value="pilot_received">Pilot visszaigazolás (jelentkezéskor, Brevón át)</option>
            <option value="pilot_selected">Pilot kiválasztás (kód nélkül)</option>
            <option value="pilot_accept">Pilot elfogadása (meghívókóddal, a kezdés napján)</option>
            <option value="pilot_decline">Pilot igénylés elutasítása</option>
          </Select>
        </Field>
        <Field label="Sablon neve" htmlFor="tpl-name">
          <Input id="tpl-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Első megkeresés" />
        </Field>
        <Field label="Tárgy" htmlFor="tpl-subject">
          <Input id="tpl-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
      </div>
      <Field label="Szöveg" htmlFor="tpl-body">
        <Textarea id="tpl-body" value={body} onChange={(e) => setBody(e.target.value)} rows={14} className="font-mono text-[13px]" />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {OUTREACH_FIELDS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => insert(f.key)}
            title={f.hint || f.label}
            className="rounded-full bg-background px-2.5 py-1 text-xs text-muted hover:text-ink"
          >
            {`{{${f.key}}}`} <span className="text-subtle">· {f.label}</span>
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Mentés
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Mégse
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- prospects

type Filter = "all" | "due" | ProspectStatus;

function Prospects({ prospects, templates, now, canSend }: { prospects: Prospect[]; templates: OutreachTemplate[]; now: number; canSend: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<"one" | "paste" | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const isDue = (p: Prospect) => Boolean(p.nextFollowUpAt && Date.parse(p.nextFollowUpAt) <= now && !["signed_up", "not_interested", "declined", "bounced", "requested"].includes(p.status));
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: prospects.length, due: prospects.filter(isDue).length };
    for (const s of STATUSES) c[s] = prospects.filter((p) => p.status === s).length;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, now]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("hu");
    return prospects.filter(
      (p) =>
        (filter === "all" || (filter === "due" ? isDue(p) : p.status === filter)) &&
        (!q || [p.fullName, p.email, p.agency, p.city, p.notes].some((t) => t?.toLocaleLowerCase("hu").includes(q))),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospects, filter, query, now]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allVisibleSelected = visible.length > 0 && visible.every((p) => selected.has(p.id));

  return (
    <Section
      title="Kapcsolatok"
      description="Kiknek írtál, ki válaszolt, ki regisztrált. A válaszok a postafiókodból jönnek (a Gmailből közvetlenül küldött leveleid is), a regisztráció a meghívókódból."
      action={
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAdding(adding === "paste" ? null : "paste")}>
            <ClipboardPaste /> Lista beillesztése
          </Button>
          <Button size="sm" onClick={() => setAdding(adding === "one" ? null : "one")}>
            <UserPlus /> Új kapcsolat
          </Button>
        </div>
      }
    >
      {adding === "one" && <ProspectForm prospect={null} onDone={() => setAdding(null)} />}
      {adding === "paste" && <PasteImport onDone={() => setAdding(null)} />}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]">
          {(["all", "due", ...STATUSES] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium",
                filter === f ? "bg-ink text-background" : "bg-surface text-muted hover:text-ink",
              )}
            >
              {f === "all" ? "Mind" : f === "due" ? "Utánkövetés" : statusLabels[f]}
              {counts[f] > 0 && <span className="text-xs tabular-nums opacity-70">{counts[f]}</span>}
            </button>
          ))}
        </div>
        <label className="relative lg:w-64">
          <span className="sr-only">Keresés</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Név, iroda, város…" className="h-9 pl-9" />
        </label>
      </div>

      {selected.size > 0 && <BulkSend ids={[...selected]} prospects={prospects} templates={templates} canSend={canSend} onDone={() => setSelected(new Set())} />}

      {visible.length ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-surface text-left text-xs text-muted">
              <tr>
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Mind kijelölése"
                    checked={allVisibleSelected}
                    onChange={() => setSelected(allVisibleSelected ? new Set() : new Set(visible.map((p) => p.id)))}
                  />
                </th>
                <th className="px-3 py-2 font-medium">Név</th>
                <th className="px-3 py-2 font-medium">Státusz</th>
                <th className="px-3 py-2 font-medium">Utolsó kapcsolat</th>
                <th className="px-3 py-2 font-medium">Levelek</th>
                <th className="px-3 py-2 font-medium">Utánkövetés</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((p) => (
                <ProspectRow
                  key={p.id}
                  p={p}
                  now={now}
                  due={isDue(p)}
                  open={open === p.id}
                  selected={selected.has(p.id)}
                  onToggle={() => toggle(p.id)}
                  onOpen={() => setOpen(open === p.id ? null : p.id)}
                  templates={templates}
                  canSend={canSend}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-xl bg-surface px-4 py-8 text-center text-sm text-muted">
          {prospects.length ? "Nincs találat." : "Még nincs kapcsolat. Adj hozzá egyet, vagy illessz be egy listát."}
        </p>
      )}
    </Section>
  );
}

function ProspectRow({
  p,
  now,
  due,
  open,
  selected,
  onToggle,
  onOpen,
  templates,
  canSend,
}: {
  p: Prospect;
  now: number;
  due: boolean;
  open: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  templates: OutreachTemplate[];
  canSend: boolean;
}) {
  const [pending, start] = useTransition();
  const setStatus = (status: ProspectStatus) =>
    start(async () => {
      const r = await updateProspectAction(p.id, { status }).catch(actionFailed);
      if (!r.ok) toast({ message: r.error });
    });
  const received = p.messages.filter((m) => m.direction === "incoming").length;
  return (
    <>
      <tr className={cn("align-middle", open && "bg-surface/60")}>
        <td className="px-3 py-2.5">
          <input type="checkbox" aria-label={`${p.fullName} kijelölése`} checked={selected} onChange={onToggle} />
        </td>
        <td className="px-3 py-2.5">
          <button type="button" onClick={onOpen} className="text-left">
            <span className="block font-medium text-ink hover:underline">{p.fullName}</span>
            <span className="block text-xs text-muted">{[p.agency, p.city].filter(Boolean).join(" · ") || p.email}</span>
          </button>
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <Select
              aria-label="Státusz"
              value={p.status}
              disabled={pending}
              onChange={(e) => setStatus(e.target.value as ProspectStatus)}
              className="h-8 w-[136px] py-0 text-[13px]"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabels[s]}
                </option>
              ))}
            </Select>
            {pending && <Loader2 className="size-3.5 animate-spin text-muted" />}
          </div>
        </td>
        <td className="px-3 py-2.5 text-xs text-muted">{ago(p.lastContactedAt, now)}</td>
        <td className="px-3 py-2.5 text-xs text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="inline-flex items-center gap-0.5" title="Elküldve">
              <ArrowUpRight className="size-3.5" /> {p.sentCount}
            </span>
            <span className={cn("inline-flex items-center gap-0.5", received > 0 && "font-medium text-accent")} title="Válasz">
              <ArrowDownLeft className="size-3.5" /> {received}
            </span>
          </span>
        </td>
        <td className={cn("px-3 py-2.5 text-xs", due ? "font-medium text-warning" : "text-muted")}>{p.nextFollowUpAt ? formatDate(p.nextFollowUpAt) : "—"}</td>
        <td className="px-2">
          <button type="button" onClick={onOpen} aria-label="Részletek" className="text-muted hover:text-ink">
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="bg-surface/60">
          <td colSpan={7} className="px-4 pb-5">
            <ProspectDetail p={p} templates={templates} canSend={canSend} />
          </td>
        </tr>
      )}
    </>
  );
}

function ProspectDetail({ p, templates, canSend }: { p: Prospect; templates: OutreachTemplate[]; canSend: boolean }) {
  const [editing, setEditing] = useState(false);
  const [followUp, setFollowUp] = useState(p.nextFollowUpAt ? utcToZonedLocal(p.nextFollowUpAt).slice(0, 16) : "");
  const [pending, start] = useTransition();
  const saveFollowUp = () =>
    start(async () => {
      const r = await updateProspectAction(p.id, { nextFollowUpAt: followUp }).catch(actionFailed);
      toast({ message: r.ok ? "Utánkövetés mentve." : r.error });
    });
  const remove = () =>
    start(async () => {
      if (!window.confirm(`Törlöd ${p.fullName} kapcsolatot és a levelezése naplóját? (A levelek a postafiókodban maradnak.)`)) return;
      const r = await deleteProspectAction(p.id).catch(actionFailed);
      toast({ message: r.ok ? "Törölve." : r.error });
    });

  if (editing) return <ProspectForm prospect={p} onDone={() => setEditing(false)} />;

  return (
    <div className="grid gap-5 pt-2 lg:grid-cols-[1fr_1.4fr]">
      <div className="flex flex-col gap-3 text-sm">
        <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-muted">E-mail</dt>
          <dd className="break-all text-ink">{p.email}</dd>
          {p.phone && (
            <>
              <dt className="text-muted">Telefon</dt>
              <dd>
                <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="text-ink hover:underline">
                  {p.phone}
                </a>
              </dd>
            </>
          )}
          {p.source && (
            <>
              <dt className="text-muted">Forrás</dt>
              <dd className="text-ink">{p.source}</dd>
            </>
          )}
          <dt className="text-muted">Személyes sor</dt>
          <dd className={p.personalNote ? "text-ink" : "text-warning"}>{p.personalNote ?? "Nincs megadva – a {{szemelyes}} mező nem tölthető ki."}</dd>
          <dt className="text-muted">Meghívókód</dt>
          <dd className="text-ink">{p.code ? `${p.code}${p.codeUsedAt ? ` · felhasználva ${formatDate(p.codeUsedAt)}` : ""}` : "Az első küldéskor készül"}</dd>
          {p.notes && (
            <>
              <dt className="text-muted">Jegyzet</dt>
              <dd className="whitespace-pre-line text-ink">{p.notes}</dd>
            </>
          )}
          <dt className="text-muted">Felvéve</dt>
          <dd className="text-ink">{formatDate(p.createdAt)}</dd>
        </dl>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Következő utánkövetés" htmlFor={`fu-${p.id}`}>
            <Input id={`fu-${p.id}`} type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="h-9" />
          </Field>
          <Button size="sm" variant="secondary" onClick={saveFollowUp} disabled={pending}>
            Mentés
          </Button>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            <Pencil /> Adatok szerkesztése
          </Button>
          <Button size="sm" variant="ghost" onClick={remove} disabled={pending}>
            <Trash2 /> Törlés
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <Composer prospect={p} templates={templates} canSend={canSend} />
        <div>
          <p className="mb-2 text-xs font-medium text-muted">Levelezés ({p.messages.length})</p>
          {p.messages.length ? (
            <ol className="flex flex-col gap-2">
              {p.messages.map((m) => (
                <li key={m.id} className={cn("rounded-xl border px-3 py-2", m.direction === "incoming" ? "border-accent/40 bg-accent-soft/40" : "border-border bg-background")}>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    {m.direction === "incoming" ? <ArrowDownLeft className="size-3.5 text-accent" /> : <ArrowUpRight className="size-3.5" />}
                    <span className="font-medium text-ink">{m.direction === "incoming" ? "Válasz" : "Elküldve"}</span>
                    {formatDateTime(m.sentAt)}
                    {m.templateName && <Badge>{m.templateName}</Badge>}
                  </p>
                  {m.subject && <p className="mt-1 text-sm text-ink">{m.subject}</p>}
                  {m.body && (
                    <details className="mt-1 text-xs text-muted">
                      <summary className="cursor-pointer hover:text-ink">Szöveg</summary>
                      <p className="mt-1 whitespace-pre-line">{m.body}</p>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">Még nincs levél.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Composer({
  prospect,
  templates,
  canSend,
  initialTemplateId,
  onSent,
}: {
  prospect: Prospect;
  templates: OutreachTemplate[];
  canSend: boolean;
  initialTemplateId?: string;
  onSent?: () => void;
}) {
  const [templateId, setTemplateId] = useState(initialTemplateId ?? templates.find((t) => !t.purpose)?.id ?? templates[0]?.id ?? "");
  const [draft, setDraft] = useState<{ subject: string; body: string; missing: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const preview = () =>
    start(async () => {
      setError(null);
      const r = await previewOutreachAction(prospect.id, templateId).catch(actionFailed);
      if (!r.ok) return setError(r.error);
      setDraft({ subject: r.subject, body: r.body, missing: r.missing });
    });
  const send = () =>
    start(async () => {
      if (!draft) return;
      setError(null);
      const r = await sendOutreachAction({ prospectId: prospect.id, templateId: templateId || null, subject: draft.subject, body: draft.body }).catch(actionFailed);
      if (!r.ok) return setError(r.error);
      toast({ message: `Elküldve: ${prospect.fullName}` });
      setDraft(null);
      onSent?.();
    });

  if (!templates.length) return <p className="rounded-xl bg-background px-3 py-2 text-sm text-muted">Küldéshez előbb készíts egy sablont lent.</p>;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Sablon" value={templateId} onChange={(e) => {
            setTemplateId(e.target.value);
            setDraft(null);
          }} className="h-9 max-w-[240px]">
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="secondary" onClick={preview} disabled={pending || !templateId}>
          {pending && !draft ? <Loader2 className="animate-spin" /> : <Mail />} {draft ? "Újra a sablonból" : "Levél megírása"}
        </Button>
      </div>
      {draft && (
        <>
          {draft.missing.length > 0 && (
            <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
              Hiányzó adat: {draft.missing.map((m) => `{{${m}}}`).join(", ")}. Írd be a szövegbe, vagy add meg a kapcsolat adatainál.
            </p>
          )}
          <Input aria-label="Tárgy" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
          <Textarea aria-label="Szöveg" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={12} className="text-[13px]" />
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={send} disabled={pending || !canSend}>
              {pending ? <Loader2 className="animate-spin" /> : <Send />} Küldés: {prospect.email}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              <X /> Elvetés
            </Button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

function BulkSend({ ids, prospects, templates, canSend, onDone }: { ids: string[]; prospects: Prospect[]; templates: OutreachTemplate[]; canSend: boolean; onDone: () => void }) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const chosen = prospects.filter((p) => ids.includes(p.id));
  const run = async () => {
    if (!templateId) return;
    const list = chosen.slice(0, BULK_MAX);
    if (!window.confirm(`${list.length} levelet küldesz el a(z) „${templates.find((t) => t.id === templateId)?.name}” sablonnal, egyenként, átnézés nélkül. Mehet?`)) return;
    setRunning(true);
    setLog([]);
    let sent = 0;
    for (const p of list) {
      const pre = await previewOutreachAction(p.id, templateId).catch(actionFailed);
      if (!pre.ok) {
        setLog((l) => [...l, `${p.fullName}: ${pre.error}`]);
        continue;
      }
      if (pre.missing.length) {
        setLog((l) => [...l, `${p.fullName}: kihagyva, hiányzik ${pre.missing.map((m) => `{{${m}}}`).join(", ")}`]);
        continue;
      }
      const r = await sendOutreachAction({ prospectId: p.id, templateId, subject: pre.subject, body: pre.body }).catch(actionFailed);
      if (r.ok) sent++;
      setLog((l) => [...l, r.ok ? `${p.fullName}: elküldve` : `${p.fullName}: ${r.error}`]);
      if (!r.ok && /napi küldési keret|postafiók|engedélyezd/i.test(r.error)) break;
    }
    setRunning(false);
    toast({ message: `${sent} levél elküldve.` });
    if (sent === list.length) onDone();
  };
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-accent/40 bg-accent-soft/30 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-ink">{ids.length} kijelölve</span>
        <Select aria-label="Sablon" value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="h-9 max-w-[220px]" disabled={running}>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Button size="sm" onClick={run} disabled={running || !canSend || !templates.length}>
          {running ? <Loader2 className="animate-spin" /> : <Send />} Küldés mindenkinek
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone} disabled={running}>
          Kijelölés törlése
        </Button>
      </div>
      <p className="text-xs text-muted">
        Egyszerre legfeljebb {BULK_MAX}. Akinél hiányzik egy mező (pl. a személyes sor), azt kihagyja. Tipp: az első leveleket inkább egyenként küldd, átírva.
      </p>
      {log.length > 0 && (
        <ul className="max-h-40 overflow-y-auto text-xs text-text">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProspectForm({ prospect, onDone }: { prospect: Prospect | null; onDone: () => void }) {
  const [v, setV] = useState({
    fullName: prospect?.fullName ?? "",
    email: prospect?.email ?? "",
    phone: prospect?.phone ?? "",
    agency: prospect?.agency ?? "",
    city: prospect?.city ?? "",
    source: prospect?.source ?? "",
    personalNote: prospect?.personalNote ?? "",
    notes: prospect?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const id = prospect?.id ?? "new";
  const save = () =>
    start(async () => {
      const r = await saveProspectAction(prospect?.id ?? null, v).catch(actionFailed);
      if (!r.ok) return setError(r.error);
      toast({ message: prospect ? "Mentve." : "Kapcsolat hozzáadva." });
      onDone();
    });
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Név" htmlFor={`pf-name-${id}`}>
          <Input id={`pf-name-${id}`} value={v.fullName} onChange={set("fullName")} placeholder="Kovács Anna" />
        </Field>
        <Field label="E-mail" htmlFor={`pf-email-${id}`}>
          <Input id={`pf-email-${id}`} type="email" value={v.email} onChange={set("email")} />
        </Field>
        <Field label="Telefon" htmlFor={`pf-phone-${id}`}>
          <Input id={`pf-phone-${id}`} type="tel" value={v.phone} onChange={set("phone")} />
        </Field>
        <Field label="Iroda" htmlFor={`pf-agency-${id}`}>
          <Input id={`pf-agency-${id}`} value={v.agency} onChange={set("agency")} />
        </Field>
        <Field label="Város" htmlFor={`pf-city-${id}`}>
          <Input id={`pf-city-${id}`} value={v.city} onChange={set("city")} />
        </Field>
        <Field label="Forrás" htmlFor={`pf-source-${id}`}>
          <Input id={`pf-source-${id}`} value={v.source} onChange={set("source")} placeholder="ingatlan.com, ajánlás…" />
        </Field>
      </div>
      <Field label="Személyes sor" htmlFor={`pf-note-${id}`} hint="A {{szemelyes}} helyére kerül, pl. „Láttam a budai hirdetéseidet az ingatlan.com-on”.">
        <Input id={`pf-note-${id}`} value={v.personalNote} onChange={set("personalNote")} />
      </Field>
      <Field label="Jegyzet (csak neked)" htmlFor={`pf-notes-${id}`}>
        <Textarea id={`pf-notes-${id}`} value={v.notes} onChange={set("notes")} rows={2} />
      </Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Mentés
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Mégse
        </Button>
      </div>
    </div>
  );
}

function PasteImport({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const r = await importProspectsAction(text, source).catch(actionFailed);
      if (!r.ok) return setResult(r.error);
      toast({ message: `${r.added} kapcsolat hozzáadva${r.skipped ? `, ${r.skipped} már szerepelt` : ""}.` });
      if (r.errors.length) setResult(r.errors.join("\n"));
      else onDone();
    });
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      <Field label="Soronként egy kapcsolat" htmlFor="paste-list" hint="Név; e-mail; iroda; város; személyes sor – pontosvesszővel, vesszővel vagy tabulátorral (Excelből másolva). Csak a név és az e-mail kötelező.">
        <Textarea
          id="paste-list"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          className="font-mono text-[13px]"
          placeholder={"Kovács Anna; anna@iroda.hu; Duna Ingatlan; Budapest; Láttam a budai hirdetéseidet\nNagy Péter; peter@pelda.hu"}
        />
      </Field>
      <Field label="Forrás (mindegyikhez)" htmlFor="paste-source">
        <Input id="paste-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="pl. ingatlan.com" />
      </Field>
      {result && <p className="text-sm whitespace-pre-line text-warning">{result}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={run} disabled={pending || !text.trim()}>
          {pending && <Loader2 className="animate-spin" />} Beolvasás
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Mégse
        </Button>
      </div>
    </div>
  );
}
