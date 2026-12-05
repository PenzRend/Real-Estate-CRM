// Property details beyond the core columns ("Felszereltség és egyéb"), kept
// in properties.features. One definition for the form, validation, the
// listing page and the listing import.

export type ExtraKind = "flag" | "text" | "number";

export const EXTRAS = [
  { key: "elevator", label: "Lift", kind: "flag" },
  { key: "air_conditioning", label: "Klíma", kind: "flag" },
  { key: "furnished", label: "Bútorozott", kind: "flag" },
  { key: "heating", label: "Fűtés", kind: "text", placeholder: "Pl. gáz (cirkó), távfűtés, hőszivattyú" },
  { key: "orientation", label: "Tájolás", kind: "text", placeholder: "Pl. délnyugati" },
  { key: "view", label: "Kilátás", kind: "text", placeholder: "Pl. utcai, panorámás, kertre néző" },
  { key: "year_built", label: "Építés éve", kind: "number", placeholder: "Pl. 1905", min: 1500, maxYearsAhead: 5 },
  { key: "common_cost_huf", label: "Közös költség (Ft/hó)", kind: "number", placeholder: "Pl. 45 000" },
] as const satisfies readonly { key: string; label: string; kind: ExtraKind; placeholder?: string; min?: number; maxYearsAhead?: number }[];

export type ExtraKey = (typeof EXTRAS)[number]["key"];
export type Extras = Partial<Record<ExtraKey, boolean | string | number>>;
export type ExtraFieldName = `extra_${ExtraKey}`;

/** Form field name for an extra. */
export const extraField = <K extends ExtraKey>(key: K) => `extra_${key}` as `extra_${K}`;

const toNumber = (v: string) => Number(v.replace(/[\s ]/g, "").replace(",", "."));

/** The allowed range of a number extra (year built: 1500 … five years from now). */
function numberRange(e: (typeof EXTRAS)[number], now: Date) {
  const min = "min" in e ? e.min : 0;
  const max = "maxYearsAhead" in e ? now.getFullYear() + e.maxYearsAhead : 1e9 - 1;
  return { min, max };
}

/** Typed numbers that aren't numbers or are out of range, as form errors (the form shows them; imports just drop such values). */
export function extrasErrors(get: (name: string) => unknown, now = new Date()): Partial<Record<ExtraFieldName, string>> {
  const errors: Partial<Record<ExtraFieldName, string>> = {};
  for (const e of EXTRAS) {
    if (e.kind !== "number") continue;
    const raw = get(extraField(e.key));
    if (typeof raw !== "string" || !raw.trim()) continue;
    const n = toNumber(raw.trim());
    const { min, max } = numberRange(e, now);
    if (!Number.isFinite(n)) errors[extraField(e.key)] = "Számot adj meg.";
    else if (n < min || n > max) errors[extraField(e.key)] = `${min} és ${max} között lehet.`;
  }
  return errors;
}

/** Form strings → stored values; empty and invalid entries are left out. */
export function parseExtras(get: (name: string) => unknown, now = new Date()): Extras {
  const out: Extras = {};
  for (const e of EXTRAS) {
    const raw = get(extraField(e.key));
    if (typeof raw !== "string" || !raw.trim()) continue;
    const v = raw.trim();
    if (e.kind === "flag") {
      if (v === "true" || v === "false") out[e.key] = v === "true";
    } else if (e.kind === "number") {
      const n = toNumber(v);
      const { min, max } = numberRange(e, now);
      if (Number.isFinite(n) && n >= min && n <= max) out[e.key] = Math.round(n);
    } else {
      out[e.key] = v.slice(0, 100);
    }
  }
  return out;
}

/** Stored values → form strings. */
export function extrasToFormValues(features: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of EXTRAS) {
    const v = features?.[e.key];
    if (v == null || v === "") continue;
    out[extraField(e.key)] = typeof v === "boolean" ? String(v) : String(v);
  }
  return out;
}

/** For display: the extras that have a value, as label / text pairs. */
export function extrasForDisplay(features: Record<string, unknown> | null | undefined) {
  const out: { label: string; value: string }[] = [];
  for (const e of EXTRAS) {
    const v = features?.[e.key];
    if (v == null || v === "") continue;
    if (e.kind === "flag") out.push({ label: e.label, value: v ? "van" : "nincs" });
    else if (e.key === "common_cost_huf") out.push({ label: e.label, value: `${new Intl.NumberFormat("hu-HU").format(Number(v))} Ft` });
    else out.push({ label: e.label, value: String(v) });
  }
  return out;
}
