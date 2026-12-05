"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { importListings, MAX_LISTING_ROWS, type ListingImportResult } from "@/lib/import/save-listings";

const MAX_PRICE = 999_999_999_999;
const text = (max: number) => z.string().max(max).nullable();
const count = z.number().int().min(0).max(99).nullable();
const flag = z.boolean().nullable();

const draft = z.object({
  title: z.string().trim().min(1).max(300),
  reference_number: text(100),
  property_type: z.enum(["apartment", "house", "plot", "commercial", "other"]),
  listing_type: z.enum(["sale", "rent"]),
  status: z.enum(["draft", "active", "reserved", "under_negotiation", "sold", "rented", "inactive"]),
  city: text(200),
  district: text(200),
  address: text(300),
  postal_code: text(10),
  // The column is numeric(14,2): anything from 1e12 up would fail on insert.
  price: z.number().min(0).max(MAX_PRICE).nullable(),
  currency: z.enum(["HUF", "EUR"]),
  area_sqm: z.number().min(0).max(1e6).nullable(),
  room_count: z.number().min(0).max(999).nullable(),
  bedroom_count: count,
  bathroom_count: count,
  floor: text(50),
  building_type: text(100),
  condition: text(100),
  energy_rating: text(20),
  has_balcony: flag,
  has_garden: flag,
  has_parking: flag,
  description: text(20000),
  internal_notes: text(4000),
  features: z
    .object({
      elevator: z.boolean().optional(),
      heating: z.string().max(100).optional(),
      year_built: z.number().int().min(1500).max(new Date().getFullYear() + 5).optional(), // same range as the form
      common_cost_huf: z.number().int().min(0).max(1e7).optional(),
    })
    .strict(),
});

/** The rows the agent checked on the import screen (read and mapped in their browser). */
export async function importListingsAction(rows: unknown): Promise<{ ok: true; result: ListingImportResult } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_LISTING_ROWS) {
    return { ok: false, error: `Legfeljebb ${MAX_LISTING_ROWS} ingatlant tudok egyszerre átvenni, és mindegyiknek kell megnevezés.` };
  }
  // Row by row, so one bad value skips (and names) that row instead of refusing the file.
  const drafts: z.infer<typeof draft>[] = [];
  const problems: ListingImportResult["problems"] = [];
  rows.forEach((row, i) => {
    const parsed = draft.safeParse(row);
    if (parsed.success) drafts.push(parsed.data);
    else problems.push({ title: rowTitle(row, i), reason: reasonFor(parsed.error.issues[0]) });
  });
  const result = drafts.length ? await importListings(user, drafts) : { created: 0, duplicates: [], failed: 0, problems: [] };
  if (result.created) refresh();
  return { ok: true, result: { ...result, failed: result.failed + problems.length, problems: [...problems, ...result.problems] } };
}

function rowTitle(row: unknown, i: number) {
  const title = row && typeof row === "object" && "title" in row ? (row as { title: unknown }).title : null;
  return typeof title === "string" && title.trim() ? title.trim().slice(0, 100) : `${i + 1}. sor`;
}

const FIELD_NAMES: Record<string, string> = {
  title: "megnevezés",
  price: "ár",
  area_sqm: "alapterület",
  room_count: "szobaszám",
  bedroom_count: "hálószobák száma",
  bathroom_count: "fürdőszobák száma",
  postal_code: "irányítószám",
};

function reasonFor(issue: { code: string; path: PropertyKey[] } | undefined) {
  const field = String(issue?.path[0] ?? "");
  if (field === "price" && issue?.code === "too_big") return "az ár túl nagy (legfeljebb 999 999 999 999)";
  const name = FIELD_NAMES[field];
  return name ? `hibás ${name}` : "hibás adat";
}
