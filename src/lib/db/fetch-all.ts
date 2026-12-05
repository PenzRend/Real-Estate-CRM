import "server-only";

// Must not exceed PostgREST's max_rows (supabase/config.toml, hosted default 1000).
const PAGE = 1000;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Every row a query matches. PostgREST caps each response at max_rows without
 * an error, so a bigger .limit() silently truncates; this pages with range().
 * `page` must build a fresh query ordered by a unique column (e.g. id) on every
 * call, otherwise pages can overlap or skip rows.
 */
export async function fetchAll<T>(page: (from: number, to: number) => PageResult<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Splits values for .in() filters, so the request URL stays a sane length. */
export function chunks<T>(values: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size));
  return out;
}
