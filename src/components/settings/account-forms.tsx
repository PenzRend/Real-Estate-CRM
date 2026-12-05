"use client";

import { LogOut, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { changeEmailAction, deleteAccountAction, signOutOthersAction, type SettingsState } from "@/app/(app)/settings/actions";
import { Turnstile } from "@/components/auth/turnstile";
import { Result } from "@/components/settings/settings-forms";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { PasswordInput } from "@/components/ui/password-input";
import { NO_PASSWORD_HINT } from "@/lib/account/password";

export function EmailForm({ email, hasPassword = true }: { email: string; hasPassword?: boolean }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(changeEmailAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="grid gap-5 sm:grid-cols-2">
      <p className="text-sm text-muted sm:col-span-2">
        Jelenlegi cím: <span className="font-medium break-all text-ink">{email}</span>
      </p>
      {!hasPassword && <p className="text-sm text-muted sm:col-span-2">{NO_PASSWORD_HINT}</p>}
      <Field label="Új e-mail-cím" htmlFor="new_email">
        <Input id="new_email" name="email" type="email" autoComplete="email" maxLength={320} required />
      </Field>
      <Field label="Jelenlegi jelszó" htmlFor="email_current">
        <PasswordInput id="email_current" name="current" autoComplete="current-password" required />
      </Field>
      <div className="empty:hidden sm:col-span-2">
        <Turnstile resetKey={state} />
      </div>
      <div className="flex items-center justify-end gap-4 sm:col-span-2">
        <Result state={state} />
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Küldés…" : "E-mail-cím módosítása"}
        </Button>
      </div>
    </form>
  );
}

export function SignOutOthers() {
  const [state, action, pending] = useActionState<SettingsState, FormData>(signOutOthersAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border p-4">
      <div>
        <p className="text-sm font-medium text-ink">Más eszközök</p>
        <p className="mt-0.5 text-sm text-muted">Ha máshol is be vagy jelentkezve (pl. egy régi telefonon), ott kijelentkeztetünk. Itt bent maradsz.</p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Result state={state} />
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          <LogOut className="size-4" /> {pending ? "Folyamatban…" : "Kijelentkezés a többi eszközről"}
        </Button>
      </div>
    </form>
  );
}

export function DeleteAccountForm({
  blocked,
  workspacesDeleted,
  hasPassword = true,
}: {
  blocked: string | null;
  workspacesDeleted: string[];
  hasPassword?: boolean;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(deleteAccountAction, {});
  return (
    <div className="grid gap-4 rounded-2xl border border-danger/40 p-4">
      <div className="text-sm text-muted">
        <p className="font-medium text-ink">A fiókod végleg törlődik, ezt nem lehet visszavonni.</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            {workspacesDeleted.length
              ? `Törlődik minden adattal (ügyfelek, ingatlanok, dokumentumok, előfizetés): ${workspacesDeleted.map((n) => `„${n}”`).join(", ")}.`
              : "Nincs olyan munkaterületed, amelyben egyedül vagy, így munkaterület nem törlődik."}
          </li>
          <li>A közös munkaterületekből kilépsz. Az ügyfelek, ingatlanok, ügyletek, feladatok és jegyzetek a csapatnál maradnak; a saját csevegőüzeneteid, a postafiókodból behúzott és onnan küldésre váró levelek, a hívásnaplód és a céljaid törlődnek.</li>
          <li>A bekötött postafiókok és naptárak kapcsolata megszűnik.</li>
          <li>Ha kell, előbb töltsd le az adatokat az Adatok résznél.</li>
        </ul>
      </div>
      {blocked ? (
        <p role="alert" className="text-sm text-danger">
          {blocked}
        </p>
      ) : (
        <form action={action} className="grid gap-4">
          {!hasPassword && <p className="text-sm text-muted">{NO_PASSWORD_HINT}</p>}
          <Field label="Jelszó a megerősítéshez" htmlFor="delete_current">
            <PasswordInput id="delete_current" name="current" autoComplete="current-password" required />
          </Field>
          <div className="empty:hidden">
            <Turnstile resetKey={state} />
          </div>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="understood" required className="mt-1 size-4 shrink-0 accent-danger" />
            Értem, hogy a fiókom és a fenti adatok végleg törlődnek.
          </label>
          <div className="flex flex-wrap items-center justify-end gap-4">
            <Result state={state} />
            <Button type="submit" variant="danger" disabled={pending}>
              <Trash2 className="size-4" /> {pending ? "Törlés…" : "Fiók végleges törlése"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
