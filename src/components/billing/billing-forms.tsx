"use client";

import { CreditCard, Ticket } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { cancelAction, checkoutAction, redeemCodeAction, type BillingActionState, type RedeemState } from "@/app/billing/actions";
import { BarionLogos } from "@/components/billing/barion-logos";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/i18n/format";

type Details = { name: string; email: string; zip: string; city: string; street: string; taxId: string | null };

/**
 * Monthly or yearly, the invoice details, then to Barion's payment page.
 * Also how a workspace pays after a failed renewal (`payNow`).
 */
export function BillingForms({
  priceMonth,
  priceYear,
  seats,
  details,
  email,
  interval: given,
  payNow = false,
}: {
  priceMonth: number;
  priceYear: number;
  seats: number;
  details: Details | null;
  email: string;
  interval?: "month" | "year" | null;
  payNow?: boolean;
}) {
  const [interval, setPeriod] = useState<"month" | "year">(given ?? "month");
  const [checkout, startCheckout, paying] = useActionState<BillingActionState, FormData>(checkoutAction, {});
  const saving = priceMonth * 12 - priceYear;
  const v = (k: keyof Details, fallback = "") => checkout.fields?.[k] ?? (details?.[k] as string | null | undefined) ?? fallback;

  return (
    <form action={startCheckout} className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Fizetési időszak" className="grid gap-2 sm:grid-cols-2">
        {(["month", "year"] as const).map((i) => (
          <label key={i} className={cn("flex cursor-pointer flex-col gap-0.5 rounded-2xl border p-4", interval === i ? "border-ink bg-surface" : "border-border hover:bg-surface")}>
            <input type="radio" name="interval" value={i} checked={interval === i} onChange={() => setPeriod(i)} className="sr-only" />
            <span className="text-sm font-medium text-ink">{i === "month" ? "Havi" : "Éves"}</span>
            <span className="text-lg text-ink tabular-nums">
              {formatNumber(i === "month" ? priceMonth : priceYear)} Ft <span className="text-sm text-muted">/ fő / {i === "month" ? "hó" : "év"}</span>
            </span>
            {i === "year" && saving > 0 && <span className="text-xs text-success">{formatNumber(saving)} Ft megtakarítás fejenként</span>}
          </label>
        ))}
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium text-ink">Számlázási adatok</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Név vagy cégnév" htmlFor="b-name">
            <Input id="b-name" name="name" required maxLength={200} autoComplete="name" defaultValue={v("name")} />
          </Field>
          <Field label="E-mail a számlához" htmlFor="b-email">
            <Input id="b-email" name="email" type="email" required maxLength={320} autoComplete="email" defaultValue={v("email", email)} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[7rem_1fr]">
          <Field label="Irányítószám" htmlFor="b-zip">
            <Input id="b-zip" name="zip" required inputMode="numeric" maxLength={4} autoComplete="postal-code" defaultValue={v("zip")} />
          </Field>
          <Field label="Település" htmlFor="b-city">
            <Input id="b-city" name="city" required maxLength={100} autoComplete="address-level2" defaultValue={v("city")} />
          </Field>
        </div>
        <Field label="Utca, házszám" htmlFor="b-street">
            <Input id="b-street" name="street" required maxLength={200} autoComplete="street-address" defaultValue={v("street")} />
          </Field>
        <Field label="Adószám (cégnek, egyéni vállalkozónak)" htmlFor="b-tax">
            <Input id="b-tax" name="taxId" maxLength={40} placeholder="12345678-1-12" defaultValue={v("taxId")} />
          </Field>
      </fieldset>

      <label className="flex items-start gap-2.5 text-sm text-ink">
        <input type="checkbox" name="terms" required className="mt-0.5 size-4 shrink-0 accent-ink" />
        <span>
          Elolvastam és elfogadom az{" "}
          <a href="/aszf" target="_blank" className="underline underline-offset-2">
            ÁSZF-et
          </a>{" "}
          és az{" "}
          <a href="/adatvedelem" target="_blank" className="underline underline-offset-2">
            Adatkezelési tájékoztatót
          </a>
          , és hozzájárulok, hogy a díjat időszakonként automatikusan levonjátok a kártyámról, amíg le nem mondom.
        </span>
      </label>

      <Button type="submit" size="lg" disabled={paying}>
        <CreditCard className="size-4" />
        {paying
          ? "Átirányítás a Barionra…"
          : `${payNow ? "Fizetés most" : "Előfizetek"}: ${formatNumber((interval === "month" ? priceMonth : priceYear) * seats)} Ft / ${interval === "month" ? "hó" : "év"}`}
      </Button>
      <p className="-mt-1 text-xs leading-relaxed text-muted">
        A díjat minden időszak elején automatikusan levonjuk erről a kártyáról, amíg le nem mondod; lemondani bármikor lehet, a kifizetett időszak
        végéig használhatod. Alanyi adómentes, áfát nem számítunk fel.
      </p>
      <BarionLogos className="mt-1" />
      {checkout.error && (
        <p role="alert" className="text-sm text-danger">
          {checkout.error}
        </p>
      )}
    </form>
  );
}

/** A running subscription: its card, the next charge, and cancelling (or taking it back). */
export function ManageSubscription({
  card,
  nextCharge,
  nextAmount,
  cancelAtPeriodEnd,
}: {
  card: { mask: string; validThru: string | null } | null;
  nextCharge: string;
  nextAmount: string;
  cancelAtPeriodEnd: boolean;
}) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toggle = (cancel: boolean) =>
    start(async () => {
      if (cancel && !window.confirm("Lemondod az előfizetést? A kifizetett időszak végéig használhatod, utána nem vonunk le több díjat.")) return;
      const r = await cancelAction(cancel);
      if (r?.error) setError(r.error);
    });

  return (
    <div className="flex flex-col gap-3">
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted">Kártya</dt>
        <dd className="text-ink tabular-nums">{card ? `${card.mask}${card.validThru ? `, lejár: ${card.validThru}` : ""}` : "Mentve a Barionnál"}</dd>
        {!cancelAtPeriodEnd && (
          <>
            <dt className="text-muted">Következő levonás</dt>
            <dd className="text-ink tabular-nums">
              {nextCharge}, {nextAmount}
            </dd>
          </>
        )}
      </dl>
      <div className="flex flex-wrap gap-2">
        {cancelAtPeriodEnd ? (
          <Button type="button" variant="secondary" disabled={busy} onClick={() => toggle(false)}>
            Előfizetés folytatása
          </Button>
        ) : (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => toggle(true)}>
            Lemondás
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">Másik kártyára váltáshoz mondd le, majd a mostani időszak vége előtt fizess újra az új kártyával: a napok nem vesznek el.</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** "Van meghívókódod?": the code gives 30 free days without a card. */
export function RedeemCodeForm() {
  const [state, redeem, redeeming] = useActionState<RedeemState, FormData>(redeemCodeAction, {});
  return (
    <form action={redeem} className="flex flex-col gap-3 rounded-2xl border border-border p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg">
          <Ticket className="size-4 text-accent" /> Van meghívókódod?
        </h2>
        <p className="mt-1 text-sm text-muted">Írd be, és 30 napig ingyenesen használhatod a Flaviót, kártya nélkül.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="code"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          placeholder="ABCD-1234"
          aria-label="Meghívókód"
          defaultValue={state.code}
          className="font-mono uppercase sm:flex-1"
        />
        <Button type="submit" variant="secondary" className="h-11" disabled={redeeming}>
          {redeeming ? "Beváltás…" : "Kód beváltása"}
        </Button>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
