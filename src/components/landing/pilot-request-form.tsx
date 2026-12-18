"use client";

import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Send } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { requestPilotAction, type PilotRequestState } from "@/app/pilot-actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { PILOT_ACKS, PILOT_STEPS } from "@/lib/outreach/pilot-terms";

/**
 * The pilot application, in two pages: the applicant's details, then what
 * happens next and the acknowledgments (test product, confidentiality, a
 * feedback call at the end). Applicants are picked by hand; the pilot starts
 * on 15 January.
 */
export function PilotRequestForm() {
  const [state, action, pending] = useActionState<PilotRequestState, FormData>(requestPilotAction, null);
  const [step, setStep] = useState<1 | 2>(1);
  // A server error about the details takes the applicant back to the first page.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state && !state.ok && state.step) setStep(state.step);
  }
  const started = useRef<HTMLInputElement>(null);
  const details = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (started.current) started.current.value = String(Date.now());
  }, []);

  if (state?.ok) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-background px-6 py-12 text-center">
        <CheckCircle2 className="size-10 text-success" />
        <p className="text-xl font-medium text-ink">Köszönöm, megkaptam a jelentkezésed!</p>
        <p className="max-w-md text-[15px] text-muted">
          Minden jelentkezést személyesen nézek át, és e-mailben értesítelek, hogy bekerültél-e. A pilot január 15-én 10 órakor indul. Addig is
          megnézheted a{" "}
          <Link href="/bemutato" className="font-medium text-ink underline underline-offset-2">
            2 perces bemutatót
          </Link>
          .
        </p>
      </div>
    );
  }

  // Next only when the first page is filled in correctly (the browser shows what is missing).
  const next = () => {
    const inputs = details.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea") ?? [];
    for (const el of inputs) {
      if (!el.checkValidity()) {
        el.reportValidity();
        return;
      }
    }
    setStep(2);
  };

  const v = state && !state.ok ? (state.fields ?? {}) : {};
  return (
    <form action={action} className="relative flex flex-col gap-5 rounded-3xl border border-border bg-background p-6 text-left sm:p-8">
      <input ref={started} type="hidden" name="started" defaultValue="" />
      {/* A trap for bots: hidden from people and screen readers. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Weboldal
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <ol className="flex items-center gap-2 text-xs font-medium text-muted" aria-label="Lépések">
        {["Adataid", "Mi fog történni?"].map((label, i) => (
          <li key={label} className="flex items-center gap-2" aria-current={step === i + 1 ? "step" : undefined}>
            {i > 0 && <span aria-hidden className="h-px w-6 bg-border" />}
            <span className={cn("grid size-6 place-items-center rounded-full border", step === i + 1 ? "border-ink bg-ink text-background" : "border-border")}>{i + 1}</span>
            <span className={step === i + 1 ? "text-ink" : undefined}>{label}</span>
          </li>
        ))}
      </ol>

      {/* Page 1 stays in the form (hidden) on page 2, so everything is sent together. */}
      <div ref={details} className={cn("flex flex-col gap-4", step !== 1 && "hidden")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Név" htmlFor="pilot-name">
            <Input id="pilot-name" name="fullName" required minLength={2} autoComplete="name" defaultValue={v.fullName} placeholder="Kovács Anna" />
          </Field>
          <Field label="E-mail-cím" htmlFor="pilot-email">
            <Input id="pilot-email" name="email" type="email" required autoComplete="email" defaultValue={v.email} placeholder="nev@iroda.hu" />
          </Field>
          <Field label="Telefon (nem kötelező)" htmlFor="pilot-phone">
            <Input id="pilot-phone" name="phone" type="tel" autoComplete="tel" defaultValue={v.phone} placeholder="+36 30 123 4567" />
          </Field>
          <Field label="Iroda (nem kötelező)" htmlFor="pilot-agency">
            <Input id="pilot-agency" name="agency" autoComplete="organization" defaultValue={v.agency} />
          </Field>
        </div>
        <Field label="Város (nem kötelező)" htmlFor="pilot-city">
          <Input id="pilot-city" name="city" autoComplete="address-level2" defaultValue={v.city} />
        </Field>
        <Field label="Mire használnád?" htmlFor="pilot-message">
          <Textarea id="pilot-message" name="message" required minLength={10} maxLength={2000} rows={3} defaultValue={v.message} placeholder="Pl. egyedül dolgozom, havi 30-40 hívás, főleg eladók…" />
        </Field>
      </div>

      {step === 2 && (
        <div className="flex flex-col gap-5">
          <ol className="flex flex-col gap-3">
            {PILOT_STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-medium text-ink">{i + 1}</span>
                <span className="text-sm">
                  <span className="font-medium text-ink">{s.title}</span>
                  <span className="block text-muted">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
            {PILOT_ACKS.map((a) => (
              <label key={a.name} className="flex items-start gap-2.5 text-sm text-text">
                <input type="checkbox" name={a.name} required defaultChecked={v[a.name] === "on"} className="mt-0.5 size-4 shrink-0" />
                <span>{a.text}</span>
              </label>
            ))}
            <label className="flex items-start gap-2.5 text-sm text-text">
              <input type="checkbox" name="consent" required defaultChecked={v.consent === "on"} className="mt-0.5 size-4 shrink-0" />
              <span>
                Elolvastam az{" "}
                <Link href="/adatvedelem" className="underline underline-offset-2 hover:text-ink">
                  adatkezelési tájékoztatót
                </Link>
                , és hozzájárulok, hogy a jelentkezésem miatt felvegyétek velem a kapcsolatot.
              </span>
            </label>
          </div>
        </div>
      )}

      {state && !state.ok && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}

      {step === 1 ? (
        <Button type="button" size="lg" onClick={next} className="w-full sm:w-auto sm:self-start">
          Tovább <ArrowRight />
        </Button>
      ) : (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <Button type="button" size="lg" variant="ghost" onClick={() => setStep(1)} disabled={pending}>
            <ArrowLeft /> Vissza
          </Button>
          <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
            {pending ? <Loader2 className="animate-spin" /> : <Send />} Jelentkezés elküldése
          </Button>
        </div>
      )}
      <p className="text-xs text-muted">30 napig ingyenes, kártya nélkül. Utána csak akkor fizetsz, ha maradsz.</p>
    </form>
  );
}
