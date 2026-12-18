"use client";

import { CheckCircle2, Loader2, Send } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { requestPilotAction, type PilotRequestState } from "@/app/pilot-actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";

/** The pilot application: name and email, the rest optional. Applicants are picked by hand; the pilot starts on 15 January. */
export function PilotRequestForm() {
  const [state, action, pending] = useActionState<PilotRequestState, FormData>(requestPilotAction, null);
  const started = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (started.current) started.current.value = String(Date.now());
  }, []);

  if (state?.ok) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-background px-6 py-12 text-center">
        <CheckCircle2 className="size-10 text-success" />
        <p className="text-xl font-medium text-ink">Köszönöm, megkaptam a jelentkezésed!</p>
        <p className="max-w-md text-[15px] text-muted">
          Minden jelentkezést személyesen nézek át, és e-mailben értesítelek, hogy bekerültél-e. A pilot január 15-én indul. Addig is megnézheted a{" "}
          <Link href="/bemutato" className="font-medium text-ink underline underline-offset-2">
            2 perces bemutatót
          </Link>
          .
        </p>
      </div>
    );
  }

  const v = state && !state.ok ? (state.fields ?? {}) : {};
  return (
    <form action={action} className="relative flex flex-col gap-4 rounded-3xl border border-border bg-background p-6 text-left sm:p-8">
      <input ref={started} type="hidden" name="started" defaultValue="" />
      {/* A trap for bots: hidden from people and screen readers. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Weboldal
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Név" htmlFor="pilot-name">
          <Input id="pilot-name" name="fullName" required autoComplete="name" defaultValue={v.fullName} placeholder="Kovács Anna" />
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
      <label className="flex items-start gap-2.5 text-sm text-text">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 shrink-0" />
        <span>
          Elolvastam az{" "}
          <Link href="/adatvedelem" className="underline underline-offset-2 hover:text-ink">
            adatkezelési tájékoztatót
          </Link>
          , és hozzájárulok, hogy a jelentkezésem miatt felvegyétek velem a kapcsolatot.
        </span>
      </label>
      {state && !state.ok && (
        <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? <Loader2 className="animate-spin" /> : <Send />} Jelentkezés
      </Button>
      <p className="text-xs text-muted">30 napig ingyenes, kártya nélkül. Utána csak akkor fizetsz, ha maradsz.</p>
    </form>
  );
}
