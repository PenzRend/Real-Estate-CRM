import { ChevronLeft, ChevronRight } from "lucide-react";
import { ButtonLink } from "./button";

type Params = Record<string, string | string[] | undefined>;

/** Reads ?page= as a positive whole number (1 when missing or nonsense). */
export function pageParam(params: Params): number {
  const n = typeof params.page === "string" ? Number.parseInt(params.page, 10) : 1;
  return Number.isFinite(n) && n > 1 ? Math.min(n, 10_000) : 1;
}

/** "Előző oldal" / "Következő oldal" under a long list; keeps the other filters in the address. */
export function Pager({ path, params, page, pageSize, total }: { path: string; params: Params; page: number; pageSize: number; total: number }) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (k !== "page" && typeof v === "string" && v) q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
  return (
    <nav aria-label="Lapozás" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <ButtonLink href={href(page - 1)} variant="secondary" size="sm">
          <ChevronLeft /> Előző oldal
        </ButtonLink>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted">
        {page}. oldal / {pages}
      </span>
      {page < pages ? (
        <ButtonLink href={href(page + 1)} variant="secondary" size="sm">
          Következő oldal <ChevronRight />
        </ButtonLink>
      ) : (
        <span />
      )}
    </nav>
  );
}
