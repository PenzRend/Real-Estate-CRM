"use client";

import { Loader2, Mail } from "lucide-react";
import { useId, useState, useTransition, type KeyboardEvent } from "react";
import { setClientEmailAction } from "@/app/(app)/clients/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/cn";

/**
 * A client's missing e-mail address, added right where it is needed (a reminder,
 * an invite, an offer). Saves to the client; the page refreshes and `onSaved` runs.
 * Not a <form>: it often sits inside another one (a dialog's), and Enter must not submit that.
 */
export function AddClientEmail({
  clientId,
  name,
  onSaved,
  className,
}: {
  clientId: string;
  /** Shown in the label: "Kovács Anna e-mail-címe". */
  name?: string;
  onSaved?: (email: string) => void;
  className?: string;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      setError(null);
      const value = email.trim();
      const r = await setClientEmailAction(clientId, value).catch(() => ({ ok: false as const, error: "A mentés nem sikerült. Próbáld újra." }));
      if (!r.ok) return setError(r.error);
      setEmail("");
      onSaved?.(value);
    });

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (email.trim()) save();
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-xs text-muted">
        {name ? `${name} e-mail-címe hiányzik – add meg itt:` : "Hiányzik az e-mail-cím – add meg itt:"}
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="nev@pelda.hu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={onKey}
          aria-invalid={error ? true : undefined}
          className="h-9 text-sm"
        />
        <Button size="sm" variant="secondary" className="h-9" onClick={save} disabled={pending || !email.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : <Mail />} Mentés
        </Button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
