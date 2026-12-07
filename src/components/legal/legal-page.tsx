import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/app-shell/logo";
import { LEGAL, LEGAL_LINKS } from "@/lib/legal";

/** One numbered or titled part of a legal page. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-text">{children}</div>
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1.5 pl-5">{children}</ul>;
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  const external = href.startsWith("http") || href.startsWith("mailto:");
  return external ? (
    <a href={href} className="font-medium text-accent hover:underline" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <Link href={href} className="font-medium text-accent hover:underline">
      {children}
    </Link>
  );
}

/** The operator's details, as the e-commerce act asks for them. */
export function OperatorDetails() {
  return (
    <List>
      <li>Név: {LEGAL.name}</li>
      <li>Székhely: {LEGAL.address}</li>
      <li>
        E-mail: <A href={`mailto:${LEGAL.email}`}>{LEGAL.email}</A>
      </li>
      {LEGAL.phone && (
        <li>
          Telefon: <A href={`tel:${LEGAL.phone.replace(/[^\d+]/g, "")}`}>{LEGAL.phone}</A>
        </li>
      )}
      {LEGAL.registryNumber && <li>Nyilvántartási szám: {LEGAL.registryNumber}</li>}
      {LEGAL.taxNumber && <li>Adószám: {LEGAL.taxNumber}</li>}
      <li>Tárhelyszolgáltató: Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA (vercel.com)</li>
    </List>
  );
}

export function LegalPage({ title, updated, intro, children }: { title: string; updated: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-6 sm:px-6">
        <Logo href="/" />
        <Link href="/login" className="text-sm text-muted hover:text-ink">
          Belépés
        </Link>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 pb-16 pt-6 sm:px-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-ink">{title}</h1>
          <p className="text-sm text-muted">Hatályos: {updated}</p>
          {intro && <div className="mt-2 text-[15px] leading-relaxed text-text">{intro}</div>}
        </div>
        {children}
      </main>
      <footer className="mx-auto flex max-w-3xl flex-wrap gap-x-5 gap-y-2 border-t border-border px-4 py-6 text-sm text-muted sm:px-6">
        {LEGAL_LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="hover:text-ink">
            {l.label}
          </Link>
        ))}
        <span className="ml-auto">{LEGAL.name}</span>
      </footer>
    </div>
  );
}
