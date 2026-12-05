import { ArrowLeftRight, ChevronLeft, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientMergeButton } from "@/components/crm/client-merge";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page";
import { PageSuspense } from "@/components/ui/page-suspense";
import { getCurrentUser } from "@/lib/auth";
import { mergePreview, type MergeSource } from "@/lib/clients/merge";
import { getClientRow, listClients } from "@/lib/db/clients";
import { clientDuplicates } from "@/lib/duplicates";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Ügyfelek összevonása" };

const FROM: Record<MergeSource, string> = { keep: "megmaradó", drop: "beolvadó", both: "mindkettő" };

type Candidate = { id: string; name: string; detail: string };

async function Merge({ params, searchParams }: PageProps<"/clients/[id]/osszevonas">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const user = await getCurrentUser();
  const keep = await getClientRow(user, id);
  if (!keep) notFound();
  const otherId = typeof query.with === "string" ? query.with : null;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";

  const back = (
    <Link href={`/clients/${id}`} className="inline-flex w-fit items-center gap-1 text-sm text-muted hover:text-ink">
      <ChevronLeft className="size-4" /> {keep.full_name}
    </Link>
  );

  if (user.organization.role === "member") {
    return (
      <div className="flex flex-col gap-6">
        {back}
        <PageHeader title="Ügyfelek összevonása" />
        <p className="text-muted">Ügyfeleket csak a tulajdonos vagy egy admin vonhat össze, mert az egyik adatlap törlődik. Kérd meg őket.</p>
      </div>
    );
  }

  const drop = otherId && otherId !== id ? await getClientRow(user, otherId) : null;

  // Step 1: pick the other record (likely duplicates first, then a search).
  if (!drop) {
    const [duplicates, found] = await Promise.all([
      clientDuplicates(user, { name: keep.full_name, phone: keep.phone ?? undefined, email: keep.email ?? undefined }, id),
      q ? listClients(user, { q, limit: 10 }) : Promise.resolve(null),
    ]);
    const candidates: Candidate[] = q
      ? (found?.clients ?? []).filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.fullName, detail: [c.phone, c.email].filter(Boolean).join(" · ") }))
      : duplicates.map((d) => ({ id: d.id, name: d.name, detail: `${d.reason}${d.archived ? " (archivált)" : ""}` }));
    return (
      <div className="flex flex-col gap-6">
        {back}
        <PageHeader title="Ügyfelek összevonása" description={`Ha ${keep.full_name} kétszer szerepel, válaszd ki a másik adatlapot. Előbb megmutatom, mi lesz az eredmény.`} />
        <form className="flex max-w-xl gap-2" action={`/clients/${id}/osszevonas`}>
          <Input name="q" defaultValue={q} placeholder="Név, telefon vagy e-mail" aria-label="Ügyfél keresése" />
          <button type="submit" className={buttonClasses("secondary")}>
            <Search /> Keresés
          </button>
        </form>
        <section className="flex max-w-xl flex-col gap-2">
          <h2 className="text-sm font-medium text-muted">{q ? "Találatok" : "Lehetséges ismétlődések"}</h2>
          {candidates.length ? (
            <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border">
              {candidates.map((c) => (
                <li key={c.id}>
                  <Link href={`/clients/${id}/osszevonas?with=${c.id}`} className="flex flex-col px-4 py-3 hover:bg-surface">
                    <span className="font-medium text-ink">{c.name}</span>
                    {c.detail && <span className="text-sm text-muted">{c.detail}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{q ? "Nincs találat." : "Nem találtam hasonló ügyfelet. Keress rá név, telefon vagy e-mail szerint."}</p>
          )}
        </section>
      </div>
    );
  }

  // Step 2: the preview.
  const fields = mergePreview(keep, drop);
  return (
    <div className="flex flex-col gap-6">
      {back}
      <PageHeader title="Ügyfelek összevonása" description="Átnézheted, mi kerül a megmaradó adatlapra. Az üres mezők a beolvadó ügyféltől töltődnek ki, a megjegyzések egymás után kerülnek." />
      <div className="grid max-w-3xl gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <div className="rounded-2xl border border-success/30 bg-success-soft/40 p-4">
          <p className="text-xs text-muted">Megmarad</p>
          <Link href={`/clients/${keep.id}`} className="font-medium text-ink hover:underline">
            {keep.full_name}
          </Link>
        </div>
        <Link href={`/clients/${drop.id}/osszevonas?with=${keep.id}`} className={buttonClasses("ghost", "sm", "justify-self-center")} title="Melyik maradjon: csere">
          <ArrowLeftRight /> Csere
        </Link>
        <div className="rounded-2xl border border-border p-4">
          <p className="text-xs text-muted">Beolvad, majd törlődik</p>
          <Link href={`/clients/${drop.id}`} className="font-medium text-ink hover:underline">
            {drop.full_name}
          </Link>
        </div>
      </div>
      <section className="flex max-w-3xl flex-col gap-2">
        <h2 className="text-sm font-medium text-muted">Az összevont adatlap</h2>
        <dl className="divide-y divide-border rounded-2xl border border-border">
          {fields.map((f) => (
            <div key={f.label} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[11rem_1fr_auto] sm:gap-3">
              <dt className="text-sm text-muted">{f.label}</dt>
              <dd className="text-sm whitespace-pre-line text-ink">{f.value}</dd>
              <dd className={cn("text-xs sm:text-right", f.from === "keep" ? "text-subtle" : "font-medium text-accent")}>{FROM[f.from]}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">
          Minden előzmény átkerül a megmaradó ügyfélhez: beszélgetések, feladatok, megtekintések, ügyletek, levelek, fájlok, szerződések és illő ingatlanok. A
          beolvadó adatlap ezután törlődik; ez nem vonható vissza.
        </p>
      </section>
      <ClientMergeButton keepId={keep.id} dropId={drop.id} dropName={drop.full_name} />
    </div>
  );
}

export default function MergePage({ params, searchParams }: PageProps<"/clients/[id]/osszevonas">) {
  return (
    <PageSuspense>
      <Merge params={params} searchParams={searchParams} />
    </PageSuspense>
  );
}
