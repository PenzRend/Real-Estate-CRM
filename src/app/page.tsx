import {
  ArrowRight,
  BellRing,
  Building2,
  CalendarDays,
  Inbox,
  Lock,
  MessageSquareQuote,
  Mic,
  PhoneCall,
  ScanSearch,
  Share2,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Logo } from "@/components/app-shell/logo";
import { BarionLogos } from "@/components/billing/barion-logos";
import { publicPlan } from "@/lib/billing/public-plan";
import { formatNumber } from "@/lib/i18n/format";
import { AssistantMock, CaptureMock, MatchMock } from "@/components/landing/mockups";
import { PilotRequestForm } from "@/components/landing/pilot-request-form";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { SITE, siteUrl } from "@/lib/site";

// Public landing page. Signed-in visitors are sent to the dashboard by the proxy.
// Every claim here describes a working feature; unfinished ones say "Hamarosan".

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  description:
    "Mondd el a hívást, az AI kitölti az ügyféladatot. Párosítás indoklással, utánkövetés, Gmail- és Outlook-integráció és forrásokkal válaszoló AI-asszisztens – magyarul.",
  alternates: { canonical: "/" },
};

const SIGNUP = "/signup";

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium tracking-wide text-muted uppercase">
      <span aria-hidden className="text-subtle">›</span>
      {children}
    </span>
  );
}

function Scribble({ children }: { children: ReactNode }) {
  return (
    <span className="relative inline-block whitespace-nowrap text-subtle">
      {children}
      <svg
        viewBox="0 0 120 12"
        preserveAspectRatio="none"
        className="absolute -bottom-1 left-0 h-3 w-full text-subtle"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden
      >
        <path d="M2 8c30-6 70-7 116-2M30 10c20-2 45-3 70-1" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Tilted icon tile floating beside the hero heading. */
function FloatTile({ children, className }: { children: ReactNode; className: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "landing-float absolute hidden size-14 place-items-center rounded-2xl border border-border bg-background shadow-float lg:grid",
        className,
      )}
    >
      {children}
    </span>
  );
}

function CtaButtons({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
      <ButtonLink href="#pilot" size="lg" variant={dark ? "secondary" : "primary"} className={cn("w-full sm:w-auto", dark && "border-transparent")}>
        30 napos pilot igénylése <ArrowRight />
      </ButtonLink>
      <a
        href="#hogyan"
        className={cn("group inline-flex h-12 items-center gap-1.5 px-2 text-[15px] font-medium", dark ? "text-white/80 hover:text-white" : "text-ink hover:text-accent")}
      >
        Hogyan működik?
        <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
      </a>
    </div>
  );
}

const features = [
  {
    icon: Mic,
    title: "Mondd el, és kész az ügyféladat",
    text: "Hívás vagy megtekintés után diktáld le vagy írd be pár szóban. Az AI kiszedi a nevet, a keresést, a keretet és a teendőket – kedden, holnapután is jó dátumra.",
  },
  {
    icon: UserRoundCheck,
    title: "Semmi nem mentődik a tudtod nélkül",
    text: "Az AI csak javasol. Mezőnként látod, mi változna, és te döntöd el, mi kerül be. Meglévő adatot sosem ír felül csendben.",
  },
  {
    icon: ScanSearch,
    title: "Párosítás, ami megmondja, miért",
    text: "Minden ügyfélhez látod az illő ingatlanokat, feltételenként: mi teljesül, mi majdnem, mi nem, és miről nincs adat. Egy kattintással megírja az ajánló levelet a hirdetés linkjével.",
  },
  {
    icon: Inbox,
    title: "A portálos megkeresések maguktól jönnek",
    text: "Kösd be a Gmailt vagy az Outlookot: az ügyfeleid levelei és az ingatlanportálos érdeklődések bekerülnek, a hírleveleket és árfigyelőket kiszűrjük. Egy kattintás, és új ügyfél.",
  },
  {
    icon: MessageSquareQuote,
    title: "Kérdezz, és forrással válaszol",
    text: "„Kiket kell ma visszahívnom?” „Mi illik Annához?” Az asszisztens csak a te adataidból válaszol, és minden állítás mellé odateszi, honnan tudja.",
  },
  {
    icon: Building2,
    title: "Hirdetés átvétele egy kattintással",
    text: "Az ingatlan.com-os vagy más portálos hirdetésből a bővítmény átveszi az adatokat, a fotókat és a videólinkeket. Neked csak ellenőrizned kell.",
  },
  {
    icon: CalendarDays,
    title: "Megtekintés, naptárral együtt",
    text: "Időpont a levélből vagy az ügyfél lapjáról: bekerül a Google- vagy Outlook-naptáradba, és feliratkozással az iPhone-od naptárába is. Utána egy kattintással rögzíted, hogy tetszett-e.",
  },
  {
    icon: Share2,
    title: "Saját adatlap minden ingatlanhoz",
    text: "Megosztható, reklámmentes oldal a fotókkal és a te elérhetőségeddel. A pontos cím csak akkor látszik, ha te is akarod.",
  },
  {
    icon: BellRing,
    title: "Utánkövetés, ami nem csúszik el",
    text: "Mai és lejárt teendők, esedékes visszahívások egy helyen. Reggel megnyitod, és tudod, kivel kell beszélned.",
  },
];

const steps = [
  { title: "Kérj meghívót", text: "Töltsd ki a pilot igénylést: egy munkanapon belül kapsz meghívókódot, 30 napig ingyenes, saját, zárt munkaterülettel." },
  { title: "Rögzíts egy hívást", text: "Mondd el, mi történt. Az AI kitölti, te jóváhagyod – az ügyfél és a teendő már bent is van." },
  { title: "Hagyd, hogy dolgozzon", text: "Párosítás, utánkövetés, levelek és válaszok – te pedig a tárgyalásra figyelhetsz." },
];

const roadmap = [
  { icon: PhoneCall, title: "Automatikus hívásrögzítés", text: "Androidos alkalmazás: a hívás után magától átirat és összefoglaló." },
];

const faqs = [
  {
    q: "Kik látják az adataimat?",
    a: "Csak a munkaterületed tagjai. Minden adatsor munkaterülethez kötött, és ezt maga az adatbázis kényszeríti ki, nem csak az alkalmazás.",
  },
  {
    q: "Mit kap meg az AI a hívásaimból?",
    a: "Csak azt a szöveget vagy felvételt, amit te rögzítesz, és csak a feldolgozáshoz. Az AI javaslatát te hagyod jóvá, mielőtt bármi mentésre kerül.",
  },
  {
    q: "Olvassa vagy küldi a leveleimet?",
    a: "Olvassa, és csak a releváns leveleket tárolja: az ügyfeleidtől érkezőket és a portálos megkereséseket. Küldeni csak akkor tud, ha ezt külön engedélyezed, és akkor is csak a te kattintásodra – magától soha. Törölni vagy módosítani nem tud, a postafiók bármikor leválasztható.",
  },
  {
    q: "Kitalálhat valamit az AI-asszisztens?",
    a: "Úgy építettük, hogy ne tegye: csak a Flavióban tárolt adataidból válaszolhat, minden állítás mellé forrást tesz, és ha nincs adat, megmondja.",
  },
  {
    q: "Mennyibe kerül?",
    a: "Ingatlanosonként havi előfizetés, éves fizetésnél két hónap ingyen. Meghívókóddal az első 30 nap ingyenes, és bármikor lemondhatod. Az aktuális árat fent, az Árak résznél látod.",
  },
  {
    q: "Hogyan tudok regisztrálni?",
    a: "Igényeld a 30 napos pilotot lent az oldalon: meghívókódot küldünk, azzal regisztrálva az első 30 nap ingyenes, kártya nélkül. Előfizetéssel kód nélkül is regisztrálhatsz. Ha egy kollégád meghív a csapatába, az iroda előfizetésével dolgozol.",
  },
];

// Structured data for search engines and AI assistants: the product, the
// questions above, and the site, from the same text the page shows.
function StructuredData() {
  const url = siteUrl();
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE.name,
      url,
      description: SITE.description,
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "CRM",
      // A web app; phones install it from the browser.
      operatingSystem: "Web",
      inLanguage: "hu",
      audience: { "@type": "BusinessAudience", audienceType: "Ingatlanközvetítők" },
      featureList: features.map((f) => f.title),
      offers: { "@type": "Offer", priceCurrency: "HUF", description: "Havi vagy éves előfizetés ingatlanosonként; meghívókóddal 30 nap ingyenes próbaidő" },
      image: `${url}/opengraph-image`,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE.name, url, inLanguage: "hu" },
  ];
  // "<" escaped so text can never close the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

const included = [
  "Ügyfelek, ingatlanok, megtekintések, teendők és ügyletek",
  "AI-kitöltés diktálásból, párosítás, AI-asszisztens",
  "Gmail- és Outlook-levelezés, naptár",
  "Szerződés- és dokumentumtervezetek, ügyfél-azonosítás",
  "Csapat: közös munkaterület az irodának",
];

async function Pricing() {
  const plan = await publicPlan();
  if (!plan) {
    return <p className="mt-10 text-center text-muted">Az árakat most nem tudjuk betölteni. Az Előfizetés oldalon, regisztráció után mindig látod.</p>;
  }
  const saving = plan.priceMonth * 12 - plan.priceYear;
  return (
    <div className="mt-10 rounded-3xl border border-border p-7 sm:p-9">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <div>
          <h3 className="text-[19px]">{plan.name} előfizetés</h3>
          <p className="mt-1 text-sm text-muted">Ingatlanosonként; a munkaterület minden tagja egy hely.</p>
        </div>
        <div className="flex gap-6 whitespace-nowrap tabular-nums">
          <div>
            <p className="text-[28px] leading-none text-ink">{formatNumber(plan.priceMonth)} Ft</p>
            <p className="mt-1 text-sm text-muted">/ fő / hó</p>
          </div>
          <div>
            <p className="text-[28px] leading-none text-ink">{formatNumber(plan.priceYear)} Ft</p>
            <p className="mt-1 text-sm text-muted">/ fő / év{saving > 0 && <span className="text-success">, {formatNumber(saving)} Ft megtakarítás</span>}</p>
          </div>
        </div>
      </div>
      <ul className="mt-7 grid gap-2 text-[15px] text-text sm:grid-cols-2">
        {included.map((i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden className="text-accent">✓</span>
            {i}
          </li>
        ))}
        <li className="flex gap-2">
          <span aria-hidden className="text-accent">✓</span>
          AI-funkciók fejenként napi {formatNumber(plan.aiDailyPerSeat)} kérésig
        </li>
      </ul>
      <p className="mt-7 text-sm text-muted">
        A feltüntetett árak végösszegek (alanyi adómentes, áfát nem számítunk fel). A díjat havonta vagy évente, előre vonjuk le a bankkártyádról;
        bármikor lemondhatod, a kifizetett időszak végéig használhatod. Meghívókóddal az első 30 nap ingyenes. Részletek az{" "}
        <Link href="/aszf" className="underline underline-offset-2 hover:text-ink">
          ÁSZF-ben
        </Link>
        .
      </p>
      <div className="mt-7 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
        <BarionLogos />
        <ButtonLink href={SIGNUP} className="shrink-0">
          Előfizetek <ArrowRight className="size-4" />
        </ButtonLink>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="overflow-x-clip">
      <StructuredData />
      {/* Navigation */}
      <header className="sticky top-0 z-30 px-4 pt-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-full border border-border bg-background/85 py-2 pr-2 pl-4 backdrop-blur">
          <Logo href="/" />
          <nav className="hidden items-center gap-1 text-[12px] font-medium tracking-wide text-text uppercase md:flex">
            {[
              ["#funkciok", "Funkciók"],
              ["#hogyan", "Hogyan működik"],
              ["#biztonsag", "Biztonság"],
              ["#pilot", "Pilot"],
              ["#arak", "Árak"],
              ["#gyik", "GYIK"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-3 py-1.5 hover:bg-surface">
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Link href="/login" className="hidden rounded-full px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface sm:inline-flex">
              Belépés
            </Link>
            <ButtonLink href="#pilot" size="sm" className="h-9 px-4">
              Pilot igénylése
            </ButtonLink>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative mx-auto max-w-6xl px-4 pt-16 pb-12 text-center sm:px-6 sm:pt-24">
          <FloatTile className="top-36 left-[6%] -rotate-12 text-accent">
            <Mic className="size-6" />
          </FloatTile>
          <FloatTile className="top-28 right-[7%] rotate-12 text-success [animation-delay:-2s]">
            <ScanSearch className="size-6" />
          </FloatTile>
          <FloatTile className="top-[26rem] left-[10%] -rotate-6 text-ink [animation-delay:-4s]">
            <BellRing className="size-6" />
          </FloatTile>

          <Eyebrow>AI-alapú CRM magyar ingatlanosoknak</Eyebrow>
          <h1 className="mx-auto mt-6 max-w-4xl text-[40px] leading-[1.04] tracking-[-0.05em] sm:text-[64px] lg:text-[76px]">
            Te tárgyalsz. <br className="hidden sm:block" />
            Az <Scribble>adminisztráció</Scribble> megcsinálja magát.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-[17px] text-muted">
            Mondd el a hívást, és az AI kitölti az ügyféladatot, felveszi a teendőt, és megmutatja, melyik ingatlan illik
            hozzá – indoklással. Te csak jóváhagyod.
          </p>
          <div className="mt-9">
            <CtaButtons />
          </div>
          <p className="mt-4 text-[13px] text-muted">
            30 napig ingyenes, kártya nélkül · Van már meghívókódod?{" "}
            <Link href={SIGNUP} className="font-medium text-ink underline underline-offset-2">
              Regisztráció
            </Link>
          </p>

          {/* Product preview */}
          <div className="relative mx-auto mt-16 grid max-w-5xl items-start gap-4 text-left md:grid-cols-[1.15fr_1fr]">
            <div aria-hidden className="absolute -inset-x-10 -top-10 bottom-10 -z-10 rounded-[48px] bg-surface" />
            <CaptureMock />
            <div className="grid gap-4 md:pt-10">
              <MatchMock />
            </div>
          </div>
        </section>

        {/* Promise strip */}
        <section aria-label="Alapelvek" className="mx-auto max-w-6xl px-4 sm:px-6">
          <ul className="grid gap-px overflow-hidden rounded-3xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {[
              [Sparkles, "Magyarul ért", "„jövő kedden”, „holnapután”, „hatvan-hetven millió”"],
              [UserRoundCheck, "Te hagyod jóvá", "Az AI javasol, nem ír felül"],
              [MessageSquareQuote, "Forrással válaszol", "Minden állítás visszakereshető"],
              [Lock, "Zárt munkaterület", "Az adataidat csak a csapatod látja"],
            ].map(([Icon, title, text]) => {
              const I = Icon as typeof Sparkles;
              return (
                <li key={title as string} className="flex items-start gap-3 bg-background p-5">
                  <I className="mt-0.5 size-5 shrink-0 text-accent" />
                  <span>
                    <span className="block text-sm font-medium text-ink">{title as string}</span>
                    <span className="block text-[13px] text-muted">{text as string}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Before / after */}
        <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 sm:py-32">
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow>Ismerős?</Eyebrow>
            <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">A nap végén jön a második műszak: a gépelés</h2>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            <div className="rounded-3xl border border-border p-7">
              <p className="text-sm font-medium text-muted">Eddig</p>
              <ul className="mt-4 grid gap-3 text-[15px] text-text">
                {[
                  "Jegyzetek a telefonban, füzetben, Excelben",
                  "Este visszagépelni minden hívást",
                  "Fejben tartani, kit kell visszahívni",
                  "Portálos megkeresések elvesznek a levelek között",
                  "Végigböngészni a kínálatot minden új vevőnél",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span aria-hidden className="mt-2.5 h-px w-3 shrink-0 bg-subtle" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl bg-primary p-7 text-white">
              <p className="text-sm font-medium text-white/60">Flavióval</p>
              <ul className="mt-4 grid gap-3 text-[15px]">
                {[
                  "Egy hely minden ügyfélnek, ingatlannak, hívásnak",
                  "Fél perc diktálás a hívás után, az AI kitölti",
                  "Reggel kész lista a mai teendőkről",
                  "A megkeresések maguktól bekerülnek",
                  "Az illő ingatlanok indoklással, azonnal",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span aria-hidden className="mt-1.5 grid size-4 shrink-0 place-items-center rounded-full bg-white/15 text-[10px]">
                      ✓
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="funkciok" className="scroll-mt-24 bg-surface py-24 sm:py-32">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <Eyebrow>Funkciók</Eyebrow>
                <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Minden, ami a következő üzlethez kell</h2>
              </div>
              <p className="max-w-sm text-muted">Ingatlanosok napjára szabva, nem általános értékesítési rendszerből átfaragva.</p>
            </div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map((f, i) => (
                <article key={f.title} className="flex flex-col rounded-3xl border border-border bg-background p-7">
                  <div className="flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
                      <f.icon className="size-5" />
                    </span>
                    <span className="text-sm text-subtle tabular-nums">/ {String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <h3 className="mt-8 text-[20px] leading-snug">{f.title}</h3>
                  <p className="mt-3 text-[15px] text-muted">{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Assistant showcase */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-24 sm:px-6 sm:py-32 md:grid-cols-2">
          <div>
            <Eyebrow>AI-asszisztens</Eyebrow>
            <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Kérdezz úgy, mint egy kollégától</h2>
            <p className="mt-5 max-w-md text-muted">
              Nem kell szűrőket kattintgatni. Kérdezz rá ügyfélre, ingatlanra, levélre vagy teendőre – a válasz a saját
              adataidból jön, és minden állítás mellett ott a forrás egy kattintásra.
            </p>
            <ul className="mt-8 grid gap-2 text-[15px]">
              {["„Mely feladataim jártak le?”", "„Mit tudunk Kovács Annáról?”", "„Mely aktív ingatlanok illenek a vevőimhez?”"].map((q) => (
                <li key={q} className="w-fit rounded-full border border-border px-4 py-2 text-text">
                  {q}
                </li>
              ))}
            </ul>
          </div>
          <AssistantMock />
        </section>

        {/* How it works */}
        <section id="hogyan" className="scroll-mt-24 mx-auto max-w-6xl px-4 pb-24 sm:px-6 sm:pb-32">
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow>Hogyan működik</Eyebrow>
            <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Öt perc múlva már dolgozik helyetted</h2>
          </div>
          <ol className="mt-12 grid gap-4 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="rounded-3xl border border-border p-7">
                <span className="text-sm text-subtle tabular-nums">/ {String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-6 text-[22px]">{s.title}</h3>
                <p className="mt-2 text-[15px] text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10">
            <CtaButtons />
          </div>
        </section>

        {/* Security */}
        <section id="biztonsag" className="scroll-mt-24 bg-surface py-24 sm:py-32">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 md:grid-cols-[1fr_1.2fr]">
            <div>
              <Eyebrow>Biztonság</Eyebrow>
              <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Az ügyfeleid a tieid maradnak</h2>
              <p className="mt-5 max-w-md text-muted">
                Ingatlanosként bizalmas adatokkal dolgozol. Ezért a biztonság nem utólagos beállítás, hanem az alapoktól
                így épült.
              </p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {[
                [Lock, "Zárt munkaterület", "Minden adatsor munkaterülethez kötött, az adatbázis szintjén kikényszerítve."],
                [ShieldCheck, "Titkosított postafiók-kapcsolat", "Alapból csak olvasási jogot kérünk; küldési jogot csak külön engedéllyel. A hozzáférési kulcsot titkosítva tároljuk."],
                [UserRoundCheck, "Ember a döntésben", "Az AI javaslatai csak a jóváhagyásod után kerülnek be."],
                [Sparkles, "Szűkszavú napló", "Az AI-használatról csak technikai adatot naplózunk (mikor, mennyit), a tartalmat nem."],
              ].map(([Icon, title, text]) => {
                const I = Icon as typeof Lock;
                return (
                  <li key={title as string} className="rounded-3xl border border-border bg-background p-6">
                    <I className="size-5 text-accent" />
                    <h3 className="mt-5 text-[17px]">{title as string}</h3>
                    <p className="mt-2 text-sm text-muted">{text as string}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Roadmap */}
        <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 sm:py-32">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <Eyebrow>Hamarosan</Eyebrow>
              <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">A cél: nulla kézi bevitel</h2>
            </div>
            <p className="max-w-sm text-muted">Ezeken dolgozunk most. Ha most kezded, elsőként kapod meg őket.</p>
          </div>
          <ul className="mt-12 grid max-w-xl gap-4">
            {roadmap.map((r) => (
              <li key={r.title} className="rounded-3xl border border-dashed border-border-strong p-7">
                <div className="flex items-center justify-between">
                  <r.icon className="size-5 text-muted" />
                  <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning">Hamarosan</span>
                </div>
                <h3 className="mt-6 text-[19px]">{r.title}</h3>
                <p className="mt-2 text-[15px] text-muted">{r.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Pilot request */}
        <section id="pilot" className="scroll-mt-24 mx-auto max-w-3xl px-4 pb-24 sm:px-6 sm:pb-32">
          <div className="text-center">
            <Eyebrow>30 napos pilot</Eyebrow>
            <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Próbáld ki a saját ügyfeleiden</h2>
            <p className="mx-auto mt-4 max-w-xl text-[17px] text-muted">
              Most néhány ingatlanossal közösen fejlesztem a Flaviót. Kérj meghívót: 30 napig ingyen használod, kártya nélkül, és személyesen segítek
              az indulásban.
            </p>
          </div>
          <div className="mt-10">
            <PilotRequestForm />
          </div>
        </section>

        {/* Pricing */}
        <section id="arak" className="scroll-mt-24 mx-auto max-w-3xl px-4 pb-24 sm:px-6 sm:pb-32">
          <div className="text-center">
            <Eyebrow>Árak</Eyebrow>
            <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Egy csomag, minden benne van</h2>
          </div>
          <Suspense fallback={<div className="mt-10 h-80 rounded-3xl border border-border" />}>
            <Pricing />
          </Suspense>
        </section>

        {/* FAQ */}
        <section id="gyik" className="scroll-mt-24 mx-auto max-w-3xl px-4 pb-24 sm:px-6 sm:pb-32">
          <div className="text-center">
            <Eyebrow>GYIK</Eyebrow>
            <h2 className="mt-5 text-[32px] leading-tight sm:text-[48px]">Gyakori kérdések</h2>
          </div>
          <div className="mt-10 divide-y divide-border border-y border-border">
            {faqs.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full border border-border text-muted transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 pr-10 text-[15px] text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="px-4 pb-6 sm:px-6">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[40px] bg-primary px-6 py-20 text-center sm:py-28">
            <div aria-hidden className="absolute -top-32 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-accent/25 blur-3xl" />
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2 py-1 text-[11px] font-medium tracking-wide text-white/60 uppercase">
                <span aria-hidden>›</span> Kezdd el ma
              </span>
              {/* "!" beats the unlayered global heading colour. */}
              <h2 className="mx-auto mt-6 max-w-3xl text-[36px] leading-[1.05] text-white! sm:text-[60px]">
                A következő hívásod után már nem kell gépelned
              </h2>
              <p className="mx-auto mt-5 max-w-lg text-white/70">
                Igényeld a 30 napos pilotot, rögzítsd az első hívást, és nézd meg, mit csinál belőle az AI.
              </p>
              <div className="mt-9">
                <CtaButtons dark />
              </div>
              <p className="mt-4 text-[13px] text-white/50">30 napig ingyenes, kártya nélkül</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-10 text-sm text-muted sm:flex-row sm:px-6">
        <Logo href="/" />
        <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <a href="#funkciok" className="hover:text-ink">Funkciók</a>
          <a href="#pilot" className="hover:text-ink">Pilot</a>
          <a href="#arak" className="hover:text-ink">Árak</a>
          <a href="#gyik" className="hover:text-ink">GYIK</a>
          <Link href="/login" className="hover:text-ink">Belépés</Link>
          <Link href="/aszf" className="hover:text-ink">ÁSZF</Link>
          <Link href="/adatvedelem" className="hover:text-ink">Adatvédelem</Link>
        </nav>
        <p>© Flavio</p>
      </footer>
      <div className="mx-auto flex max-w-6xl justify-center px-4 pb-10 sm:px-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/barion-card-strip.svg" width={567} height={108} alt="Fizetés a Barionnal: Mastercard, Visa, Apple Pay, Google Pay" className="h-9 w-auto" />
      </div>
    </div>
  );
}
