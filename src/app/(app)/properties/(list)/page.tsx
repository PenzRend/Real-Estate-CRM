import type { Metadata } from "next";
import { PropertiesTable, type PropertyFilters } from "@/components/crm/properties-list";
import { ListSuspense } from "@/components/ui/list-suspense";
import { pageParam, Pager } from "@/components/ui/pager";
import { getCurrentUser } from "@/lib/auth";
import { coverThumbs } from "@/lib/db/media";
import { countArchivedProperties, LIST_LIMIT, listProperties, type PropertyListFilters } from "@/lib/db/properties";
import { parseHungarianNumber } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Ingatlanok" };

const KEYS = [
  "q", "type", "status", "listing", "minPrice", "maxPrice", "minRooms", "minArea", "maxArea",
  "balcony", "garden", "parking", "archived",
] as const;

function readFilters(params: Record<string, string | string[] | undefined>): PropertyFilters {
  const filters: PropertyFilters = {};
  for (const k of KEYS) {
    const v = params[k];
    if (typeof v === "string" && v) filters[k] = v.slice(0, 100);
  }
  return filters;
}

const number = (v?: string) => {
  const n = parseHungarianNumber(v ?? "");
  return typeof n === "number" && !Number.isNaN(n) ? n : undefined;
};

/** Turns raw URL values into a safe query; unknown values are ignored. */
function toQuery(f: PropertyFilters): PropertyListFilters {
  return {
    q: f.q,
    type: f.type,
    status: f.status,
    listing: f.listing === "sale" || f.listing === "rent" ? f.listing : undefined,
    minPriceM: number(f.minPrice),
    maxPriceM: number(f.maxPrice),
    minRooms: number(f.minRooms),
    minArea: number(f.minArea),
    maxArea: number(f.maxArea),
    balcony: f.balcony === "1",
    garden: f.garden === "1",
    parking: f.parking === "1",
    archived: f.archived === "1",
  };
}

async function PropertiesContent({ searchParams }: Pick<PageProps<"/properties">, "searchParams">) {
  const params = await searchParams;
  const filters = readFilters(params);
  const user = await getCurrentUser();
  const { properties, total, page } = await listProperties(user, { ...toQuery(filters), page: pageParam(params) });
  const filtered = Object.values(filters).some(Boolean);
  const [archivedCount, covers] = await Promise.all([
    total === 0 && !filtered ? countArchivedProperties(user) : 0,
    coverThumbs(user, properties.map((p) => p.id)),
  ]);

  return (
    <div className="flex flex-col gap-4">
      {total > 0 && (
        <p className="text-sm text-muted" aria-live="polite">
          {total > LIST_LIMIT ? `${total} ingatlan · ${(page - 1) * LIST_LIMIT + 1}–${Math.min(page * LIST_LIMIT, total)}. látható` : `${total} ingatlan`}
        </p>
      )}
      <PropertiesTable properties={properties} filtered={filtered} archivedCount={archivedCount} covers={covers} />
      <Pager path="/properties" params={params} page={page} pageSize={LIST_LIMIT} total={total} />
    </div>
  );
}

export default function PropertiesPage({ searchParams }: PageProps<"/properties">) {
  return (
    <ListSuspense>
      <PropertiesContent searchParams={searchParams} />
    </ListSuspense>
  );
}
