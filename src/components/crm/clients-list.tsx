import { Download, Plus, Search, SlidersHorizontal, Users } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { ClientStatusBadge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/page";
import { cn } from "@/lib/cn";
import { formatDate, formatPriceShort } from "@/lib/i18n/format";
import { clientStatusLabels, clientTypeLabels } from "@/lib/i18n/labels";
import type { ClientListItem } from "@/lib/types/view-models";

/** Raw filter values from the URL, as typed. */
export type ClientFilters = {
  q?: string;
  status?: string;
  type?: string;
  followUp?: string;
  budget?: string;
  location?: string;
  archived?: string;
  mine?: string;
};

function budget(c: ClientListItem) {
  if (c.budgetMin == null && c.budgetMax == null) return "—";
  if (c.budgetMin != null && c.budgetMax != null) return `${formatPriceShort(c.budgetMin).replace(" M Ft", "")}–${formatPriceShort(c.budgetMax)}`;
  return c.budgetMax != null ? `max. ${formatPriceShort(c.budgetMax)}` : `min. ${formatPriceShort(c.budgetMin)}`;
}

/** GET form so filters live in the URL and survive reloads and sharing; it navigates in place, so only the list reloads. */
export function ClientFilterBar({ filters, action = "/clients" }: { filters: ClientFilters; /** "/clients/pipeline": the board, whose columns are the statuses, so no status filter and no archived ones. */ action?: string }) {
  const board = action !== "/clients";
  const advanced = Boolean(filters.followUp || filters.budget || filters.location || filters.archived || filters.mine);
  const any = advanced || Boolean(filters.q || filters.status || filters.type);
  return (
    <Form action={action} scroll={false} className="flex flex-col gap-2" role="search">
      {/* On a phone two rows (search, then the two filters side by side), so the list starts high. */}
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <div className="col-span-2 flex gap-2 sm:flex-1">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
            <Input name="q" defaultValue={filters.q} placeholder="Név, e-mail vagy telefonszám" aria-label="Keresés" className="pl-10" />
          </div>
          <Button type="submit" className="h-11 w-11 max-sm:px-0 sm:hidden" aria-label="Szűrés">
            <Search />
          </Button>
        </div>
        {!board && (
          <Select name="status" defaultValue={filters.status ?? ""} aria-label="Státusz" className="sm:w-44">
            <option value="">Minden státusz</option>
            {Object.entries(clientStatusLabels)
              .filter(([v]) => v !== "archived")
              .map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
          </Select>
        )}
        <Select name="type" defaultValue={filters.type ?? ""} aria-label="Ügyféltípus" className={cn("sm:w-40", board && "col-span-2")}>
          <option value="">Minden típus</option>
          {Object.entries(clientTypeLabels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Button type="submit" className="h-11 max-sm:hidden">
          Szűrés
        </Button>
      </div>

      <details open={advanced} className="group">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 py-1 text-sm text-muted hover:text-ink">
          <SlidersHorizontal className="size-3.5" />
          További szűrők
          {any && (
            <Link href={action} className="ml-3 text-ink underline-offset-4 hover:underline">
              Szűrők törlése
            </Link>
          )}
        </summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Select name="followUp" defaultValue={filters.followUp ?? ""} aria-label="Utánkövetés">
            <option value="">Utánkövetés: mind</option>
            <option value="overdue">Lejárt utánkövetés</option>
            <option value="today">Ma esedékes</option>
            <option value="week">A következő 7 napban</option>
            <option value="none">Nincs beállítva</option>
          </Select>
          <Input
            name="budget"
            defaultValue={filters.budget}
            inputMode="decimal"
            placeholder="Költségkeret (M Ft), pl. 80"
            aria-label="Költségkeret millió forintban"
          />
          <Input name="location" defaultValue={filters.location} placeholder="Helyszín, pl. XI. kerület" aria-label="Preferált helyszín" />
          {!board && (
            <label className="flex h-11 items-center gap-2 rounded-xl border border-border-strong px-3.5 text-sm text-ink">
            <input type="checkbox" name="archived" value="1" defaultChecked={filters.archived === "1"} className="size-4 accent-[var(--primary)]" />
            Csak archiváltak
          </label>
          )}
          <label className="flex h-11 items-center gap-2 rounded-xl border border-border-strong px-3.5 text-sm text-ink">
            <input type="checkbox" name="mine" value="1" defaultChecked={filters.mine === "1"} className="size-4 accent-[var(--primary)]" />
            Csak az enyéim
          </label>
        </div>
      </details>
    </Form>
  );
}

export function ClientsTable({
  clients,
  filtered,
  now,
  archivedCount = 0,
}: {
  clients: ClientListItem[];
  filtered: boolean;
  now: Date;
  /** Shown when the active list is empty but archived clients exist. */
  archivedCount?: number;
}) {
  if (!clients.length) {
    return (
      <Card>
        {filtered ? (
          <EmptyState icon={Search} title="Nincs találat" description="Próbálj más keresőszót vagy kevesebb szűrőt." />
        ) : archivedCount > 0 ? (
          <EmptyState
            icon={Users}
            title="Nincs aktív ügyfél"
            description={`${archivedCount} archivált ügyfeled van. Archiválás után bármikor visszaállíthatod őket.`}
            action={
              <ButtonLink href="/clients?archived=1" variant="secondary">
                Archiváltak megtekintése
              </ButtonLink>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title="Még nincs ügyfeled"
            description="Add hozzá az első ügyfelet, vagy rögzíts egy hívást, és az AI kitölti helyetted az adatokat."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/clients/new">
                  <Plus /> Új ügyfél
                </ButtonLink>
                <ButtonLink href="/clients/import" variant="secondary">
                  <Download /> Importálás
                </ButtonLink>
              </div>
            }
          />
        )}
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <table className="w-full text-sm">
        <thead className="hidden border-b border-border bg-surface text-left text-xs text-muted md:table-header-group">
          <tr>
            <th className="px-5 py-3 font-medium">Név</th>
            <th className="px-3 py-3 font-medium">Státusz</th>
            <th className="px-3 py-3 font-medium">Keresés</th>
            <th className="px-3 py-3 font-medium">Költségkeret</th>
            <th className="px-5 py-3 text-right font-medium">Utánkövetés</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {clients.map((c) => {
            const overdue = c.nextFollowUpAt != null && new Date(c.nextFollowUpAt) < now;
            return (
              <tr key={c.id} className="group relative flex flex-col gap-1 px-5 py-4 hover:bg-surface md:table-row md:p-0">
                <td className="md:px-5 md:py-3.5">
                  <Link href={`/clients/${c.id}`} className="font-medium text-ink after:absolute after:inset-0">
                    {c.fullName}
                  </Link>
                  <div className="text-xs text-muted">
                    {clientTypeLabels[c.clientType]}
                    {c.phone && ` · ${c.phone}`}
                  </div>
                </td>
                <td className="md:px-3 md:py-3.5">
                  <ClientStatusBadge status={c.status} />
                </td>
                {/* Stacked on phones: an empty cell would be a lone dash with no header, so it's hidden there. */}
                <td className={cn("text-muted md:table-cell md:px-3 md:py-3.5", !c.preferredLocations.length && "hidden")}>
                  {c.preferredLocations.join(", ") || "—"}
                </td>
                <td className={cn("text-ink tabular-nums md:table-cell md:px-3 md:py-3.5", budget(c) === "—" && "hidden")}>{budget(c)}</td>
                <td
                  className={cn(
                    "tabular-nums md:table-cell md:px-5 md:py-3.5 md:text-right",
                    overdue ? "text-danger" : "text-muted",
                    !c.nextFollowUpAt && "hidden",
                  )}
                >
                  {c.nextFollowUpAt ? <span className="md:hidden">Utánkövetés: </span> : null}
                  {c.nextFollowUpAt ? formatDate(c.nextFollowUpAt) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
