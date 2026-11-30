"use client";

import { Check, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { setPropertyOwnerAction } from "@/app/(app)/properties/actions";
import { Button } from "@/components/ui/button";
import { OwnerPicker } from "./owner-picker";
import type { OwnerOption } from "./property-form";

/** No owner yet: pick one (or add a new client) right on the listing's page. */
export function SetPropertyOwner({ propertyId, owners, canDictate }: { propertyId: string; owners: OwnerOption[]; canDictate: boolean }) {
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();

  const save = (formData: FormData) =>
    start(async () => {
      setError(undefined);
      const ownerId = formData.get("owner_client_id");
      if (!ownerId) return setError("Válassz tulajdonost, vagy vegyél fel újat.");
      const r = await setPropertyOwnerAction(propertyId, ownerId).catch(() => ({ ok: false as const, error: "A mentés nem sikerült. Próbáld újra." }));
      if (!r.ok) setError(r.error);
    });

  return (
    <form action={save} className="flex flex-col gap-3 px-5 py-4">
      <OwnerPicker owners={owners} defaultValue="" error={error} canDictate={canDictate} />
      <Button type="submit" size="sm" className="w-fit" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Check />} Tulajdonos mentése
      </Button>
    </form>
  );
}
