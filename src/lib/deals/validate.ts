// Checks for the deal forms, kept pure so they can be tested: per-field
// errors for a new deal, and the order of the milestone dates.

import { utcToZonedLocal } from "@/lib/i18n/timezone";

export type NewDealField = "propertyId" | "buyerClientId" | "sellerClientId" | "offer" | "agreedPrice" | "commissionPercent" | "commissionAmount";
export type NewDealErrors = Partial<Record<NewDealField, string>>;

/** Values as parsed from the form: null = empty, NaN = not a number. */
export function checkNewDeal(d: {
  propertyId: string | null;
  buyerClientId: string | null;
  sellerClientId: string | null;
  offer: number | null;
  agreedPrice: number | null;
  commissionPercent: number | null;
  commissionAmount: number | null;
}): NewDealErrors {
  const errors: NewDealErrors = {};
  const money = "Írd így: 79 000 000 vagy 79M.";
  if (!d.propertyId) errors.propertyId = "Válaszd ki az ingatlant.";
  if (d.buyerClientId && d.buyerClientId === d.sellerClientId) errors.sellerClientId = "A vevő és az eladó nem lehet ugyanaz az ügyfél.";
  if (Number.isNaN(d.offer)) errors.offer = money;
  if (Number.isNaN(d.agreedPrice)) errors.agreedPrice = money;
  if (Number.isNaN(d.commissionAmount)) errors.commissionAmount = money;
  if (d.commissionPercent != null && (Number.isNaN(d.commissionPercent) || d.commissionPercent < 0 || d.commissionPercent > 100)) {
    errors.commissionPercent = "A jutalék 0 és 100 % között lehet.";
  }
  return errors;
}

export type DealDates = Partial<Record<"deposit_due" | "contract_on" | "financing_deadline" | "handover_on", string | null>>;

// Which milestone must not come after which: [earlier, later, message].
const ORDER: [keyof DealDates, keyof DealDates, string][] = [
  ["deposit_due", "contract_on", "A foglaló határideje nem lehet később, mint az adásvételi aláírása."],
  ["deposit_due", "handover_on", "A foglaló határideje nem lehet később, mint a birtokbaadás."],
  ["contract_on", "handover_on", "A birtokbaadás nem lehet korábban, mint az adásvételi aláírása."],
  ["financing_deadline", "handover_on", "A finanszírozás határideje nem lehet később, mint a birtokbaadás."],
];

/** The first order problem the dates have once `field` is set, or null. Only pairs that include `field` count. */
export function dateOrderError(dates: DealDates, field: keyof DealDates): string | null {
  for (const [earlier, later, message] of ORDER) {
    if (earlier !== field && later !== field) continue;
    const a = dates[earlier];
    const b = dates[later];
    if (a && b && a > b) return message;
  }
  return null;
}

/** A note when a deadline is already behind us (allowed: deals are often entered late). */
export function pastDateWarning(date: string | null | undefined, now = new Date()): string | null {
  if (!date) return null;
  const today = utcToZonedLocal(now.toISOString()).slice(0, 10);
  return date < today ? "Ez a dátum már elmúlt, ezért a hozzá tartozó feladat lejártként jelenik meg." : null;
}
