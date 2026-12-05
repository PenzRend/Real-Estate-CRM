// "Összevonás": what merging two client records gives, field by field, for
// the preview. The database function merge_clients (migration
// 20261206130000_merge_clients.sql) applies the same rules; keep them in step.
// The kept record's non-empty values stay, empty ones are filled from the
// dropped record (budget and size ranges as a pair), notes and other wishes
// are appended, wished areas and property types are unioned.

import { formatArea, formatDateTime, formatPriceShort } from "@/lib/i18n/format";
import { clientStatusLabels, clientTypeLabels, propertyTypeLabels } from "@/lib/i18n/labels";

export type MergeClient = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  client_type: string;
  status: string;
  notes: string | null;
  budget_min: number | null;
  budget_max: number | null;
  preferred_locations: string[] | null;
  preferred_property_types: string[] | null;
  min_rooms: number | null;
  min_bedrooms: number | null;
  min_area_sqm: number | null;
  max_area_sqm: number | null;
  preferred_condition: string | null;
  desired_move_date: string | null;
  other_requirements: string | null;
  lead_source: string | null;
  last_contacted_at: string | null;
  next_follow_up_at: string | null;
  archived_at: string | null;
};

/** Where a merged value comes from: the kept record, the dropped one, or both together. */
export type MergeSource = "keep" | "drop" | "both";

export type MergeField = { label: string; value: string; from: MergeSource };

const blank = (s: string | null | undefined) => !s || !s.trim();

/** The kept value unless it's empty. */
export function mergeFill(keep: string | null, drop: string | null): { value: string | null; from: MergeSource } {
  return blank(keep) && !blank(drop) ? { value: drop, from: "drop" } : { value: keep, from: "keep" };
}

/** Free text from both: the dropped one's after a blank line, unless it adds nothing. */
export function mergeAppend(keep: string | null, drop: string | null): { value: string | null; from: MergeSource } {
  if (blank(drop)) return { value: keep, from: "keep" };
  if (blank(keep)) return { value: drop, from: "drop" };
  const d = (drop ?? "").trim();
  if ((keep ?? "").includes(d)) return { value: keep, from: "keep" };
  return { value: `${keep}\n\n${d}`, from: "both" };
}

/** The kept list, then what only the dropped one had, in its order. */
export function mergeUnion(keep: string[] | null, drop: string[] | null): { value: string[]; from: MergeSource } {
  const k = keep ?? [];
  const extra = [...new Set((drop ?? []).filter((x) => !k.includes(x)))];
  return { value: [...k, ...extra], from: extra.length ? (k.length ? "both" : "drop") : "keep" };
}

function coalesced<T>(keep: T | null, drop: T | null): { value: T | null; from: MergeSource } {
  return keep == null && drop != null ? { value: drop, from: "drop" } : { value: keep, from: "keep" };
}

/** A range (min–max) is taken whole from one record, never mixed. */
function range(keep: [number | null, number | null], drop: [number | null, number | null]): { value: [number | null, number | null]; from: MergeSource } {
  const empty = (r: [number | null, number | null]) => r[0] == null && r[1] == null;
  return empty(keep) && !empty(drop) ? { value: drop, from: "drop" } : { value: keep, from: "keep" };
}

function rangeText(r: [number | null, number | null], fmt: (n: number) => string) {
  const [lo, hi] = r;
  // numeric columns may arrive as strings.
  if (lo != null && hi != null) return `${fmt(Number(lo))} – ${fmt(Number(hi))}`;
  if (lo != null) return `min. ${fmt(Number(lo))}`;
  if (hi != null) return `max. ${fmt(Number(hi))}`;
  return "";
}

const label = (labels: Record<string, string>, key: string) => labels[key] ?? key;

/**
 * What the kept client will look like, field by field, with where each value
 * comes from. Fields empty on both sides are left out.
 */
export function mergePreview(keep: MergeClient, drop: MergeClient): MergeField[] {
  const out: MergeField[] = [];
  const add = (name: string, value: string | null | undefined, from: MergeSource) => {
    if (value != null && value.trim() !== "") out.push({ label: name, value, from });
  };
  const fill = (name: string, k: string | null, d: string | null) => {
    const r = mergeFill(k, d);
    add(name, r.value, r.from);
  };

  add("Név", keep.full_name, "keep");
  fill("Telefon", keep.phone, drop.phone);
  fill("E-mail", keep.email, drop.email);
  add("Típus", label(clientTypeLabels, keep.client_type), "keep");
  add("Státusz", label(clientStatusLabels, keep.status), "keep");

  const budget = range([keep.budget_min, keep.budget_max], [drop.budget_min, drop.budget_max]);
  add("Keret", rangeText(budget.value, (n) => formatPriceShort(n)), budget.from);
  const areas = mergeUnion(keep.preferred_locations, drop.preferred_locations);
  add("Keresett környék", areas.value.join(", "), areas.from);
  const types = mergeUnion(keep.preferred_property_types, drop.preferred_property_types);
  add("Ingatlantípus", types.value.map((t) => label(propertyTypeLabels, t)).join(", "), types.from);
  const rooms = coalesced(keep.min_rooms, drop.min_rooms);
  add("Szobák (min.)", rooms.value == null ? null : String(rooms.value), rooms.from);
  const bedrooms = coalesced(keep.min_bedrooms, drop.min_bedrooms);
  add("Hálószobák (min.)", bedrooms.value == null ? null : String(bedrooms.value), bedrooms.from);
  const size = range([keep.min_area_sqm, keep.max_area_sqm], [drop.min_area_sqm, drop.max_area_sqm]);
  add("Alapterület", rangeText(size.value, (n) => formatArea(n)), size.from);
  fill("Állapot", keep.preferred_condition, drop.preferred_condition);
  const move = coalesced(keep.desired_move_date, drop.desired_move_date);
  add("Költözés", move.value ? move.value.replace(/-/g, ". ") + "." : null, move.from);
  const other = mergeAppend(keep.other_requirements, drop.other_requirements);
  add("Egyéb igény", other.value, other.from);
  fill("Forrás", keep.lead_source, drop.lead_source);
  const follow = earliest(keep.next_follow_up_at, drop.next_follow_up_at);
  add("Következő utánkövetés", follow.value ? formatDateTime(follow.value) : null, follow.from);
  const notes = mergeAppend(keep.notes, drop.notes);
  add("Megjegyzés", notes.value, notes.from);
  return out;
}

/** The earlier of two times (null ignored), like SQL least(). */
function earliest(keep: string | null, drop: string | null): { value: string | null; from: MergeSource } {
  if (keep == null) return drop == null ? { value: null, from: "keep" } : { value: drop, from: "drop" };
  if (drop == null) return { value: keep, from: "keep" };
  return Date.parse(drop) < Date.parse(keep) ? { value: drop, from: "drop" } : { value: keep, from: "keep" };
}

/** The database's merge error codes, for the agent. */
export function mergeErrorMessage(message: string | null | undefined, code?: string | null): string {
  const m = message ?? "";
  if (code === "PGRST202") return "Az összevonás még nincs bekapcsolva az adatbázisban. Szólj nekünk.";
  if (m.includes("merge_same_client")) return "Egy ügyfelet önmagával nem lehet összevonni.";
  if (m.includes("merge_not_allowed")) return "Ügyfeleket csak a tulajdonos vagy egy admin vonhat össze.";
  if (m.includes("merge_same_deal_party")) return "Van olyan ügylet, amelyben az egyikük a vevő, a másikuk az eladó. Előbb javítsd az ügyletet.";
  if (m.includes("merge_both_identified")) return "Mindkét ügyfélnek van pénzmosás elleni azonosítása, ezért nem vonhatók össze.";
  if (m.includes("client_not_found")) return "Az egyik ügyfél nem található.";
  return "Az összevonás nem sikerült. Próbáld újra.";
}
