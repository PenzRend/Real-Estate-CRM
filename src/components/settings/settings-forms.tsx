"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { changePasswordAction, saveProfileAction, type SettingsState } from "@/app/(app)/settings/actions";
import { Turnstile } from "@/components/auth/turnstile";
import { AvatarPicker } from "@/components/settings/avatar-picker";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { PasswordInput } from "@/components/ui/password-input";
import { NO_PASSWORD_HINT } from "@/lib/account/password";

export function Result({ state }: { state: SettingsState }) {
  if (state.error)
    return (
      <p role="alert" className="flex items-center gap-1.5 text-sm text-danger">
        <CircleAlert className="size-4 shrink-0" /> {state.error}
      </p>
    );
  if (state.message)
    return (
      <p role="status" className="flex items-center gap-1.5 text-sm text-success">
        <CheckCircle2 className="size-4 shrink-0" /> {state.message}
      </p>
    );
  return null;
}

export function ProfileForm({
  userId,
  fullName,
  email,
  avatarUrl,
  workspaceName,
  canRename,
}: {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  workspaceName: string;
  canRename: boolean;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveProfileAction, {});
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <AvatarPicker userId={userId} name={fullName} url={avatarUrl} />
      </div>
      <Field label="Teljes név" htmlFor="full_name" hint="Vezetéknév elöl, ahogy az ügyfeleid ismernek.">
        <Input id="full_name" name="full_name" autoComplete="name" defaultValue={fullName} required maxLength={200} />
      </Field>
      <Field label="E-mail-cím" htmlFor="email" hint="Ezzel jelentkezel be. Lent, a Fiók résznél módosíthatod.">
        <Input id="email" value={email} disabled readOnly />
      </Field>
      <div className="sm:col-span-2">
        <Field
          label="Munkaterület neve"
          htmlFor="workspace_name"
          hint={canRename ? "Pl. az irodád neve. Az AI ezt írja az irodád neveként a levélvázlatokba." : "Csak a munkaterület tulajdonosa módosíthatja."}
        >
          <Input id="workspace_name" name="workspace_name" defaultValue={workspaceName} disabled={!canRename} required maxLength={200} />
        </Field>
      </div>
      <div className="flex items-center justify-end gap-4 sm:col-span-2">
        <Result state={state} />
        <Button type="submit" disabled={pending}>
          {pending ? "Mentés…" : "Mentés"}
        </Button>
      </div>
    </form>
  );
}

export function PasswordForm({ hasPassword = true }: { hasPassword?: boolean }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(changePasswordAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="grid gap-5 sm:grid-cols-2">
      {!hasPassword && <p className="text-sm text-muted sm:col-span-2">{NO_PASSWORD_HINT}</p>}
      <div className="sm:col-span-2">
        <Field label="Jelenlegi jelszó" htmlFor="current">
          <PasswordInput id="current" name="current" autoComplete="current-password" required />
        </Field>
      </div>
      <Field label="Új jelszó" htmlFor="password" hint="Legalább 8 karakter.">
        <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} maxLength={72} required strength />
      </Field>
      <Field label="Új jelszó még egyszer" htmlFor="confirm">
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </Field>
      <div className="empty:hidden sm:col-span-2">
        <Turnstile resetKey={state} />
      </div>
      <div className="flex items-center justify-end gap-4 sm:col-span-2">
        <Result state={state} />
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Mentés…" : "Jelszó módosítása"}
        </Button>
      </div>
    </form>
  );
}
