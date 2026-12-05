import { z } from "zod";
import { currencyLabels, listingTypeLabels, propertyStatusLabels, propertyTypeLabels } from "@/lib/i18n/labels";
import { extrasErrors, parseExtras, type ExtraFieldName } from "@/lib/properties/extras";
import { fieldErrors, keys, optionalNumber, optionalText } from "./common";

// Yes / no / not stated. "Not stated" stays null so matching treats it as unknown, not as "no".
const triState = z.preprocess((v) => (v === "on" || v === "true" ? true : v === "false" ? false : null), z.boolean().nullable());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_FLOOR = -3;
const MAX_FLOOR = 60;
export const ENERGY_RATING = /^(AA\+\+|AA\+|AA|BB|CC|DD|EE|FF|GG|HH|II|JJ|A\+\+|A\+|[A-I])$/;

export const propertyFormSchema = z.object({
  title: z.string().trim().min(1, "Adj meg egy megnevezést.").max(300),
  reference_number: optionalText(100),
  property_type: z.enum(keys(propertyTypeLabels), { error: "Válassz ingatlantípust." }),
  status: z.enum(keys(propertyStatusLabels), { error: "Válassz státuszt." }),
  listing_type: z.enum(keys(listingTypeLabels), { error: "Válaszd ki, eladó vagy kiadó." }),
  listing_source: optionalText(100),
  owner_client_id: z.preprocess(
    (v) => (typeof v === "string" && v ? v : null),
    z.string().regex(UUID, "Válassz a listából.").nullable(),
  ),
  city: optionalText(100),
  district: optionalText(100),
  address: optionalText(300),
  postal_code: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
    z.string().regex(/^\d{4}$/, "A magyar irányítószám 4 számjegy.").nullable(),
  ),
  // numeric(14, 2) in the database: below 10^12.
  price: optionalNumber({ max: 999_999_999_999 }),
  currency: z.enum(keys(currencyLabels), { error: "Válassz pénznemet." }),
  area_sqm: optionalNumber({ max: 100_000, positive: true }),
  room_count: optionalNumber({ max: 100 }),
  bedroom_count: optionalNumber({ integer: true, max: 100 }),
  bathroom_count: optionalNumber({ integer: true, max: 100 }),
  // Free text ("földszint", "3. emelet", "félemelet"), but a floor number must be plausible.
  floor: optionalText(50).refine((v) => {
    const n = v == null ? null : /^\s*(-?\d+)/.exec(v)?.[1];
    return n == null || (Number(n) >= MIN_FLOOR && Number(n) <= MAX_FLOOR);
  }, `Az emelet ${MIN_FLOOR} és ${MAX_FLOOR} között lehet (vagy írd: földszint, szuterén).`),
  building_type: optionalText(100),
  condition: optionalText(100),
  // The Hungarian certificate's classes: AA++ … JJ (since 2016), or the older A+ … I.
  energy_rating: z.preprocess(
    (v) => {
      if (typeof v !== "string" || !v.trim() || /^(nincs( megadva)?|nem ismert|n\/a|-|—)$/i.test(v.trim())) return null;
      return v.trim().toUpperCase().replace(/\s+/g, "");
    },
    z.string().regex(ENERGY_RATING, "Energetikai osztály: AA++, AA+, AA, BB, CC … JJ.").nullable(),
  ),
  has_balcony: triState,
  has_garden: triState,
  has_parking: triState,
  description: optionalText(10_000),
  internal_notes: optionalText(5000),
  // Where an imported listing came from; set by the import, not typed by the user.
  source_url: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : null),
    z.url({ protocol: /^https$/, error: "Érvénytelen hirdetési link." }).max(500).nullable(),
  ),
  // Video and virtual-tour links found by the import (JSON list); stored in features.
  video_links: z.preprocess(
    (v) => {
      if (typeof v !== "string" || !v.trim()) return [];
      try {
        return JSON.parse(v);
      } catch {
        return null;
      }
    },
    z.array(z.url({ protocol: /^https$/ }).max(500)).max(10, "Legfeljebb 10 videólink.").nullable(),
  ),
});

export type PropertyInput = z.infer<typeof propertyFormSchema>;
export type PropertyFieldErrors = Partial<Record<keyof PropertyInput | ExtraFieldName, string>>;

export function parsePropertyForm(formData: FormData) {
  const raw = Object.fromEntries([...formData.keys()].map((k) => [k, formData.get(k)]));
  const result = propertyFormSchema.safeParse(raw);
  // Extras (lift, heating…) are optional details; only a typed number out of its range (year built 3025) is an error.
  const extraErrors = extrasErrors((name) => formData.get(name));
  if (result.success && !Object.keys(extraErrors).length) return { ok: true as const, data: result.data, extras: parseExtras((name) => formData.get(name)) };
  const errors: PropertyFieldErrors = result.success ? {} : fieldErrors<keyof PropertyInput>(result.error.issues);
  return { ok: false as const, errors: { ...errors, ...extraErrors } };
}
