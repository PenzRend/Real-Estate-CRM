"use client";

import { Handshake, Loader2, Plus } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { createDealAction, type FormState } from "@/app/(app)/deals/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { formatPrice } from "@/lib/i18n/format";

export type DealPropertyOption = { id: string; name: string; reference: string | null; ownerId: string | null; price: number | null; currency: "HUF" | "EUR" };
export type DealClientOption = { id: string; name: string; detail: string | null };

/**
 * A new deal: the listing, the buyer (the seller is the listing's owner unless
 * changed), the first offer and the commission. Everything else is filled in
 * on the deal's page as it happens.
 */
export function DealForm({
  properties,
  clients,
  propertyId,
  buyerId,
  defaultPercent,
}: {
  properties: DealPropertyOption[];
  clients: DealClientOption[];
  propertyId: string | null;
  buyerId: string | null;
  defaultPercent: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createDealAction, {});
  const [property, setProperty] = useState(propertyId ?? "");
  const chosen = properties.find((p) => p.id === property);
  const [seller, setSeller] = useState(chosen?.ownerId ?? "");
  // After a failed submit the form remounts with what was typed (React clears it otherwise).
  const v = (name: string, fallback = "") => state.values?.[name] ?? fallback;
  const fe = state.fieldErrors ?? {};

  return (
    <Card className="p-5 sm:p-6">
      <form action={action} key={JSON.stringify(state.values ?? null)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Field label="Ingatlan" htmlFor="deal-property" error={fe.propertyId}>
            <Select
              id="deal-property"
              name="propertyId"
              required
              aria-invalid={fe.propertyId ? true : undefined}
              value={property}
              onChange={(e) => {
                setProperty(e.target.value);
                setSeller(properties.find((p) => p.id === e.target.value)?.ownerId ?? "");
              }}
            >
              <option value="">Válassz ingatlant…</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.reference ? ` (#${p.reference})` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Link href="/properties/new" className="inline-flex w-fit items-center gap-1 text-xs font-medium text-muted hover:text-ink">
            <Plus className="size-3.5" /> {properties.length ? "Nincs a listában? Új ingatlan" : "Még nincs ingatlanod – Új ingatlan"}
          </Link>
        </div>
        <Field label="Vevő" htmlFor="deal-buyer">
          <Select id="deal-buyer" name="buyerClientId" defaultValue={v("buyerClientId", buyerId ?? "")}>
            <option value="">Még nincs megadva</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.detail ? ` · ${c.detail}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Eladó" htmlFor="deal-seller" hint={chosen?.ownerId ? "Az ingatlan tulajdonosa." : undefined} error={fe.sellerClientId}>
          <Select id="deal-seller" name="sellerClientId" value={seller} onChange={(e) => setSeller(e.target.value)} aria-invalid={fe.sellerClientId ? true : undefined}>
            <option value="">Még nincs megadva</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vevő ajánlata" htmlFor="deal-offer" hint={chosen?.price != null ? `Irányár: ${formatPrice(chosen.price, chosen.currency)}` : "Pl. 79 000 000 vagy 79M"} error={fe.offer}>
          <Input id="deal-offer" name="offer" inputMode="decimal" placeholder="79M" defaultValue={v("offer")} aria-invalid={fe.offer ? true : undefined} />
        </Field>
        <Field label="Megállapodott vételár" htmlFor="deal-price" hint="Ha már megegyeztek; később is megadhatod." error={fe.agreedPrice}>
          <Input id="deal-price" name="agreedPrice" inputMode="decimal" defaultValue={v("agreedPrice")} aria-invalid={fe.agreedPrice ? true : undefined} />
        </Field>
        <Field label="Jutalék (%)" htmlFor="deal-percent" hint="A megállapodott vételárból számoljuk." error={fe.commissionPercent}>
          <Input id="deal-percent" name="commissionPercent" inputMode="decimal" defaultValue={v("commissionPercent", defaultPercent)} aria-invalid={fe.commissionPercent ? true : undefined} />
        </Field>
        <Field label="Vagy fix jutalék" htmlFor="deal-fixed" hint="Ha meg van adva, ezt használjuk." error={fe.commissionAmount}>
          <Input id="deal-fixed" name="commissionAmount" inputMode="decimal" defaultValue={v("commissionAmount")} aria-invalid={fe.commissionAmount ? true : undefined} />
        </Field>
        <input type="hidden" name="currency" value={chosen?.currency ?? "HUF"} />
        <input type="hidden" name="offerBy" value="buyer" />
        <div className="sm:col-span-2">
          <Field label="Megjegyzés" htmlFor="deal-notes">
            <Textarea id="deal-notes" name="notes" placeholder="Pl. hitelből vásárol, a foglaló 2 M Ft." className="min-h-20" defaultValue={v("notes")} />
          </Field>
        </div>
        {state.error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-2">
            {state.error}
          </p>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Handshake />} Ügylet indítása
          </Button>
        </div>
      </form>
    </Card>
  );
}
