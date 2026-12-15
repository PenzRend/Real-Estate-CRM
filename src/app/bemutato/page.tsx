import { ArrowRight, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/app-shell/logo";
import { ButtonLink } from "@/components/ui/button";
import { DEMO_VIDEO_LINK, embedUrl } from "@/lib/demo-video";
import { LEGAL } from "@/lib/legal";

// The page the outreach email links to: the video first, then who is behind
// Flavio, so a stranger's link can be checked before anything is asked of them.
// No sign-up needed to watch.

export const metadata: Metadata = {
  title: { absolute: "Flavio bemutató – 2 perc" },
  description: "Hogyan lesz egy hívásból kitöltött ügyféladat és teendő, gépelés nélkül. Rövid bemutató videó ingatlanosoknak.",
  alternates: { canonical: "/bemutato" },
  // Shared by direct link; the landing page is the one to find in search.
  robots: { index: false, follow: true },
};

const FOUNDER = "Orosz Géza";

export default function DemoPage() {
  const video = embedUrl(DEMO_VIDEO_LINK);
  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-6 sm:px-6">
        <Logo href="/" />
        <Link href="/login" className="text-sm text-muted hover:text-ink">
          Belépés
        </Link>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 pb-16 pt-2 sm:px-6">
        <div className="flex flex-col gap-3">
          <h1 className="text-[30px] leading-tight sm:text-[40px]">Hívás után nincs több gépelés</h1>
          <p className="text-[17px] text-muted">
            Két perc arról, hogyan lesz egy elmondott hívásból kitöltött ügyféladat, párosítás és teendő a Flavióban. Regisztráció nélkül megnézheted.
          </p>
        </div>

        <div className="overflow-hidden rounded-3xl border border-border bg-surface">
          {video ? (
            <iframe
              src={video}
              title="Flavio bemutató videó"
              className="aspect-video w-full"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div className="grid aspect-video place-items-center p-6 text-center text-muted">A videó hamarosan itt lesz.</div>
          )}
        </div>

        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[15px] text-text">Meghívókóddal 30 napig ingyenes, kártya nélkül. Bármikor abbahagyhatod.</p>
          <ButtonLink href="/signup" size="lg" className="shrink-0">
            Kipróbálom <ArrowRight className="size-4" />
          </ButtonLink>
        </div>

        <section className="flex flex-col gap-4 rounded-3xl border border-border p-6 sm:p-8">
          <h2 className="text-lg">Ki áll mögötte?</h2>
          <p className="text-[15px] text-text">
            Szia, {FOUNDER} vagyok, a Flavio fejlesztője. Ingatlanosokkal együtt építem, hogy a hívások és megtekintések utáni adminisztráció ne az estédet
            vigye el. Ha kérdésed van, írj vagy hívj nyugodtan – személyesen válaszolok.
          </p>
          <div className="flex flex-col gap-2 text-[15px] sm:flex-row sm:gap-6">
            <a href={`mailto:${LEGAL.email}`} className="inline-flex items-center gap-2 font-medium text-ink hover:underline">
              <Mail className="size-4 text-muted" /> {LEGAL.email}
            </a>
            {LEGAL.phone && (
              <a href={`tel:${LEGAL.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-2 font-medium text-ink hover:underline">
                <Phone className="size-4 text-muted" /> {LEGAL.phone}
              </a>
            )}
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Üzemeltető: {LEGAL.name}, {LEGAL.address}
            {LEGAL.taxNumber && `, adószám: ${LEGAL.taxNumber}`}
            {LEGAL.registryNumber && `, nyilvántartási szám: ${LEGAL.registryNumber}`}.{" "}
            <Link href="/aszf" className="underline underline-offset-2 hover:text-ink">
              ÁSZF
            </Link>{" "}
            ·{" "}
            <Link href="/adatvedelem" className="underline underline-offset-2 hover:text-ink">
              Adatvédelem
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
