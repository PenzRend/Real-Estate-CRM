import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/app-shell/logo";

// Public privacy policy for the CRM and its import extension (the Chrome Web
// Store and Google's OAuth review both link here). Every statement describes
// what the code does; the controller's details come from the environment.

export const metadata: Metadata = {
  title: { absolute: "Adatkezelési tájékoztató – Flavio" },
  description: "Milyen adatokat kezel a Flavio és az importáló böngészőbővítmény, mire használja, és kinek adja át.",
};

const UPDATED = "2026. november 14.";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-text">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  const controller = process.env.PRIVACY_CONTROLLER || "[Adatkezelő neve és címe – kitöltendő]";
  const contact = process.env.PRIVACY_EMAIL || null;
  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-6 sm:px-6">
        <Logo href="/" />
        <Link href="/login" className="text-sm text-muted hover:text-ink">
          Belépés
        </Link>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-10 px-4 pb-20 pt-6 sm:px-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-ink">Adatkezelési tájékoztató</h1>
          <p className="text-sm text-muted">Utolsó módosítás: {UPDATED}</p>
        </div>

        <Section title="Kié az adat, ki kezeli?">
          <p>
            A Flavio ingatlanosoknak készült ügyfélkezelő (CRM). Az adatkezelő: {controller}
            {contact && (
              <>
                , e-mail:{" "}
                <a href={`mailto:${contact}`} className="font-medium text-accent hover:underline">
                  {contact}
                </a>
              </>
            )}
            .
          </p>
          <p>
            Az ügyfelek, ingatlanok és levelek adatait az ingatlanos (a munkaterület) viszi fel; ezekért ő felel, a Flavio az ő megbízásából tárolja és dolgozza fel
            őket. Minden munkaterület csak a saját adatait látja.
          </p>
        </Section>

        <Section title="Milyen adatokat kezelünk?">
          <ul className="list-disc pl-5">
            <li>Fiók: név, e-mail-cím, a munkaterület neve.</li>
            <li>Ügyfelek: név, elérhetőség, keresési igények, jegyzetek, megtekintések és visszajelzések, teendők.</li>
            <li>Ingatlanok: a hirdetés adatai, fotók és videólinkek, tulajdonosi adatok, ha az ingatlanos felviszi őket.</li>
            <li>Diktált jegyzetek: a hangfelvételből szöveg lesz; a hangfelvételt nem tároljuk.</li>
            <li>Okmányfotók az ügyfél-azonosításhoz: csak beolvassuk, nem tároljuk (lásd lent).</li>
            <li>E-mailek és naptár, ha az ingatlanos összekapcsolja a Google- vagy Microsoft-fiókját, vagy más postafiókot, illetve naptárlinket ad meg (lásd lent).</li>
          </ul>
        </Section>

        <Section title="Google-fiók (Gmail és Naptár)">
          <p>Az összekapcsolás önkéntes, és bármikor megszüntethető a Flavio Levelek oldalán (Leválasztás) vagy a Google-fiók biztonsági oldalán. Engedélyenként:</p>
          <ul className="list-disc pl-5">
            <li>
              <b>E-mailek olvasása:</b> a beérkező levelek beolvasása, hogy a Flavio az ügyfelekhez rendelje őket, összefoglalja, és válaszvázlatot írjon.
            </li>
            <li>
              <b>E-mail küldése:</b> csak akkor küld levelet, amikor az ingatlanos a Flavióban a küldés gombra nyom.
            </li>
            <li>
              <b>Naptár:</b> csak a Flavióban foglalt megtekintések eseményeit hozza létre, módosítja és törli az ingatlanos naptárában.
            </li>
          </ul>
          <p>
            A Google API-kból kapott adatok felhasználása és átadása megfelel a{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" className="font-medium text-accent hover:underline" rel="noopener noreferrer">
              Google API Services User Data Policy
            </a>{" "}
            előírásainak, a „Limited Use” követelményekkel együtt: csak a fenti funkciókhoz használjuk, nem adjuk el, nem használjuk hirdetésre, és nem
            tanítunk rajtuk általános AI-modelleket.
          </p>
        </Section>

        <Section title="Microsoft-fiók (Outlook és naptár)">
          <p>
            Ugyanazokra a célokra és ugyanazokkal a külön engedélyekkel, mint a Google-fióknál: levelek olvasása, küldés csak a küldés gombra, és csak a
            Flavióban foglalt megtekintések naptáreseményei. Az összekapcsolás bármikor megszüntethető a Flavio Levelek oldalán (Leválasztás), a Flavio
            alkalmazás engedélye pedig a Microsoft-fiók beállításaiban is visszavonható. A Microsoft Graphból kapott adatokat csak ezekhez a funkciókhoz
            használjuk, nem adjuk el, nem használjuk hirdetésre, és nem tanítunk rajtuk általános AI-modelleket.
          </p>
        </Section>

        <Section title="Más postafiókok (céges, iCloud…) és naptárlinkek">
          <p>
            Más postafiókot (pl. saját domaines céges címet vagy iCloudot) az ingatlanos a címével és egy jelszóval (jellemzően alkalmazásjelszóval) köt be. A
            jelszót titkosítva tároljuk, és csak a levelek lekéréséhez (IMAP), illetve az ingatlanos kattintására történő küldéshez (SMTP) használjuk; a
            Flavióból elküldött levél másolata a postafiók Elküldött mappájába kerül. A levelekből ugyanúgy csak a relevánsakat tároljuk, mint a Google- és
            Microsoft-fióknál. Leválasztáskor a jelszót töröljük. Az „Összes levél” nézet bármelyik bekötött postafiókot élőben, a megnyitás
            pillanatában olvassa, és ezeket a leveleket nem tároljuk; csak azt a levelet mentjük el, amelyet az ingatlanos feldolgozásra átvesz.
          </p>
          <p>
            Ha az ingatlanos egy naptár iCal-linkjét adja meg (pl. iCloud, Google, Outlook), vagy az iCloud-naptárát Apple ID-val és alkalmazásjelszóval köti
            be, a linket, illetve a jelszót titkosítva tároljuk, és a naptár eseményeit csak neki jelenítjük meg a Flavio naptárában; a naptárat csak
            olvassuk, az eseményeket nem mentjük el. Bármikor eltávolítható.
          </p>
        </Section>

        <Section title="Pénzmosás elleni ügyfél-azonosítás">
          <p>
            Az ingatlanközvetítő a pénzmosás és a terrorizmus finanszírozása megelőzéséről szóló 2017. évi LIII. törvény (Pmt.) alapján azonosítja ügyfeleit. Az
            ehhez rögzített adatokat (személyazonosító adatok, okmányadatok, kiemelt közszereplői és tényleges tulajdonosi nyilatkozat) a Flavio titkosítva tárolja,
            csak az iroda munkatársai érhetik el, és a törvény szerinti ideig – az üzleti kapcsolat megszűnésétől számított 8 évig – megőrzi; addig az ügyfél
            adatai véglegesen nem törölhetők.
          </p>
          <p>
            Az adatok kitöltéséhez az ingatlanos lefotózhatja vagy feltöltheti az ügyfél személyazonosító igazolványát, útlevelét vagy lakcímkártyáját. A fotót
            a Flavio csak a beolvasás idejére küldi el az AI-szolgáltatónak (Groq), amely kiolvassa belőle az űrlap mezőit, és a kérést nem tárolja; a fotót mi
            sem mentjük el. A személyi azonosítót (személyi számot) nem olvassuk ki. Ehhez a funkcióhoz tartalék AI-szolgáltatót nem használunk. A kitöltött
            adatokat az ingatlanos az okmánnyal összeveti, mielőtt elmenti őket.
          </p>
        </Section>

        <Section title="Az importáló böngészőbővítmény">
          <p>A bővítmény az ingatlanos saját hirdetéseit hozza át egy hirdetési portálról a Flavióba.</p>
          <ul className="list-disc pl-5">
            <li>
              Csak akkor olvas egy oldalt, amikor az ingatlanos rákattint a bővítményre, vagy amikor a Flavióból importálásra nyit meg egy hirdetést. A háttérben,
              ütemezetten vagy más oldalakon nem fut.
            </li>
            <li>Az oldal szövegét, strukturált adatait, a fotók és videók linkjeit olvassa ki, és közvetlenül a Flavio importáló oldalának adja át.</li>
            <li>
              A fotókat csak azokról a képszerverekről tölti le, amelyekhez az ingatlanos engedélyt adott, és a Flavio lapjának saját tárolójában tartja őket,
              amíg az ingatlanos el nem menti a hirdetést.
            </li>
            <li>Semmit nem küld harmadik félnek, nem gyűjt böngészési előzményt, és nem tartalmaz hirdetést vagy követőkódot.</li>
          </ul>
        </Section>

        <Section title="Kik dolgoznak az adatokkal?">
          <ul className="list-disc pl-5">
            <li>Supabase: adatbázis, fájltárolás és bejelentkezés.</li>
            <li>A tárhelyszolgáltató, ahol a Flavio fut.</li>
            <li>
              AI-szolgáltatók: a Groq (diktálás szövegre írása és az AI-funkciók), tartaléknak pedig a Google Gemini, ha a Groq épp nem érhető el. Az ingatlanos
              által indított AI-funkciókhoz – kitöltés, összefoglaló, válaszvázlat, diktálás, okmányfotó beolvasása – megkapják az ehhez szükséges szöveget, hangfelvételt vagy fotót (okmányfotót csak a Groq). A Groq a
              kéréseket nem tárolja (nulla adatmegőrzés), a hangfelvételt és az okmányfotót mi sem mentjük el. Mindkét szolgáltató amerikai cég, ezért az adat az EU-n kívül is
              feldolgozásra kerülhet, az uniós adatvédelmi szabályok szerinti garanciákkal. Az eredményt az ingatlanos ellenőrzi, mielőtt bármi mentődne vagy elmenne.
            </li>
            <li>
              Barion Payment Zrt.: az előfizetés díjának kártyás fizetése. A kártyaadatot a Barion kezeli és őrzi (az ismétlődő levonáshoz is); hozzánk csak a fizetés
              eredménye, a kártya utolsó négy számjegye és lejárata jut el. A számlázási adatokat (név, cím, adószám, e-mail) a számla kiállításához tároljuk.
            </li>
            <li>Google és Microsoft: csak összekapcsolt fiók esetén, a fenti célokra.</li>
            <li>Az ingatlanos saját levelezési szolgáltatója (céges tárhely, iCloud…): csak bekötött postafiók esetén, a levelek lekéréséhez és küldéséhez.</li>
          </ul>
          <p>Adatot nem adunk el, és hirdetési célra nem használunk.</p>
        </Section>

        <Section title="Meddig tároljuk, és milyen jogaid vannak?">
          <p>
            Az adatokat a fiók megszűnéséig tároljuk, vagy amíg az ingatlanos nem törli őket. Kérheted az adataid másolatát, helyesbítését, törlését,
            kezelésének korlátozását, és tiltakozhatsz a kezelésük ellen{contact ? <> a fenti e-mail-címen</> : null}. Ha úgy érzed, jogsértés történt, a
            Nemzeti Adatvédelmi és Információszabadság Hatósághoz (NAIH) fordulhatsz.
          </p>
        </Section>
      </main>
    </div>
  );
}
