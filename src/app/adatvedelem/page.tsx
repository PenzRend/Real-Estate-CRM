import type { Metadata } from "next";
import { A, LegalPage, List, OperatorDetails, Section } from "@/components/legal/legal-page";
import { LEGAL } from "@/lib/legal";

// Public privacy policy for the CRM and its import extension (the Chrome Web
// Store and Google's OAuth review both link here). Every statement describes
// what the code does; the operator's details come from @/lib/legal.

export const metadata: Metadata = {
  title: { absolute: "Adatkezelési tájékoztató – Flavio" },
  description: "Milyen adatokat kezel a Flavio és az importáló böngészőbővítmény, mire használja, és kinek adja át.",
};

const UPDATED = "2026. december 18.";

export default function PrivacyPage() {
  return (
    <LegalPage title="Adatkezelési tájékoztató" updated={UPDATED}>
        <Section title="Ki kezeli az adatokat?">
          <p>A Flavio ingatlanosoknak készült ügyfélkezelő (CRM). Üzemeltetője:</p>
          <OperatorDetails />
          <p>Az adatokkal kapcsolatban két szerepünk van:</p>
          <List>
            <li>
              <b>Adatkezelőként</b> kezeljük a Flavio-fiókok adatait (név, e-mail-cím, belépés), a számlázási és fizetési adatokat, valamint a
              kapcsolattartás során kapott leveleket.
            </li>
            <li>
              <b>Adatfeldolgozóként</b> tároljuk és dolgozzuk fel mindazt, amit az ingatlanos (a munkaterület) visz fel: ügyfelek, ingatlanok, levelek,
              jegyzetek, megtekintések, azonosítási adatok. Ezeknek az adatoknak az ingatlanos vagy az irodája az adatkezelője; a feldolgozás feltételeit
              az <A href="/adatfeldolgozas">Adatfeldolgozási feltételek</A> rögzítik. Ha egy ingatlanos ügyfele vagy, az adataiddal kapcsolatos kérésedet
              elsősorban az ingatlanoshoz intézd; ha hozzánk írsz, továbbítjuk neki.
            </li>
          </List>
          <p>Minden munkaterület csak a saját adatait látja.</p>
        </Section>

        <Section title="Mire és milyen jogalapon?">
          <List>
            <li>
              <b>A szolgáltatás nyújtása</b> (fiók, belépés, a munkaterület adatainak tárolása és a funkciók működése): a szerződés teljesítése
              (GDPR 6. cikk (1) b) pont).
            </li>
            <li>
              <b>Számlázás és könyvelés</b>: jogi kötelezettség (GDPR 6. cikk (1) c) pont; a számvitelről szóló 2000. évi C. törvény, az általános
              forgalmi adóról szóló 2007. évi CXXVII. törvény).
            </li>
            <li>
              <b>Biztonság és visszaélések megelőzése</b> (belépési naplók, hibanaplók): jogos érdek (GDPR 6. cikk (1) f) pont).
            </li>
            <li>
              <b>Pilot igénylés a weboldalon</b> (a főoldal űrlapja): az igénylés megválaszolása és a meghívókód elküldése, a te kérésedre, a szerződés
              megkötését megelőző lépésként (GDPR 6. cikk (1) b) pont).
            </li>
            <li>
              <b>Kapcsolattartás</b> (a hozzánk írt levelek megválaszolása, a szolgáltatással kapcsolatos értesítések): a szerződés teljesítése, illetve
              jogos érdek.
            </li>
          </List>
          <p>Hírlevelet és marketingcélú levelet nem küldünk. Automatizált döntéshozatal vagy profilalkotás nem történik.</p>
        </Section>

        <Section title="Milyen adatokat kezelünk?">
          <ul className="list-disc pl-5">
            <li>Fiók: név, e-mail-cím, a munkaterület neve.</li>
            <li>Pilot igénylés: név, e-mail-cím, és ha megadod, telefonszám, iroda, város és az üzeneted.</li>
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
              <b>E-mail küldése:</b> akkor küld levelet, amikor az ingatlanos a Flavióban a küldés gombra nyom, vagy ha egy automatizmust (pl.
              megtekintési emlékeztető) a beállításokban kifejezetten bekapcsolt. Alapból minden automatizmus ki van kapcsolva.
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
            Ugyanazokra a célokra és ugyanazokkal a külön engedélyekkel, mint a Google-fióknál: levelek olvasása, küldés a küldés gombra vagy a kifejezetten bekapcsolt automatizmusokkal, és csak a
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
            Az adatok kitöltéséhez az ingatlanos lefotózhatja vagy feltöltheti az ügyfél személyazonosító igazolványát, útlevelét vagy lakcímkártyáját. Ez a
            funkció csak akkor érhető el, ha erre kijelölt, az Európai Unióban adatot kezelő, adatfeldolgozói szerződéssel kötött AI-szolgáltató van
            beállítva, amely a képeken nem tanít és azokat nem őrzi meg; addig az adatokat kézzel kell kitölteni. A fotót a Flavio csak a beolvasás idejére
            küldi el ennek a szolgáltatónak, a fotót mi sem mentjük el. A személyi azonosítót (személyi számot) nem olvassuk ki. Ehhez a funkcióhoz más vagy
            tartalék AI-szolgáltatót nem használunk. A kitöltött adatokat az ingatlanos az okmánnyal összeveti, és ezt mentés előtt meg kell erősítenie; a
            rendszer rögzíti, hogy az adat fotóról töltődött ki, és ki ellenőrizte.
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
          <p>Az alábbi szolgáltatókat (adatfeldolgozókat) vesszük igénybe:</p>
          <List>
            <li>Supabase Inc.: adatbázis, fájltárolás és bejelentkezés, a bejelentkezéshez kapcsolódó levelek (megerősítés, jelszó-visszaállítás) küldése.</li>
            <li>Vercel Inc.: a Flavio futtatása (tárhely).</li>
            <li>
              AI-szolgáltatók: a Groq, Inc. (diktálás szövegre írása és az AI-funkciók). Az ingatlanos által indított AI-funkciókhoz – kitöltés,
              összefoglaló, válaszvázlat, asszisztens, diktálás – megkapja az ehhez szükséges szöveget vagy hangfelvételt. A Groq a kéréseken nem tanít, és
              alapból nem tárolja őket; a hangfelvételt mi sem mentjük el. Tartalék AI-szolgáltatót csak fizetős, adatfeldolgozói szerződéssel fedett fiókkal
              használunk; ingyenes AI-szolgáltatás ügyféladatot nem kap. Okmányfotót csak a fent leírt, erre kijelölt EU-s szolgáltató kap. Az AI eredményét
              az ingatlanos ellenőrzi, mielőtt bármi mentődne, és levél csak a kattintására vagy az általa kifejezetten bekapcsolt automatizmusokkal megy ki.
            </li>
            <li>
              Barion Payment Zrt. (székhely: 1083 Budapest, Bókay János utca 44-46. C5 ép. 8. em.; cégjegyzékszám: Cg. 01-10-048552; adószám: 25353192-2-43;
              az MNB engedélyének száma: H-EN-I-1064/2013): az előfizetés díjának kártyás fizetése. A fizetés indításakor az alábbi adatokat adjuk át a
              Barionnak: a számlázási nevet, az e-mail-címet, a számlázási címet (irányítószám, település, utca), a megrendelés azonosítóját, a megrendelt
              előfizetést, a létszámot és a fizetendő összeget. Az adattovábbítás célja a fizetés lebonyolítása, a fizető azonosítása és a csalások
              megelőzése; jogalapja a szerződés teljesítése. A kártyaadatot a Barion kezeli és őrzi (az ismétlődő levonáshoz is); hozzánk csak a fizetés
              eredménye, a kártya utolsó négy számjegye és lejárata jut el. A számlázási adatokat (név, cím, adószám, e-mail) a számla kiállításához
              tároljuk. A Barion adatkezeléséről a{" "}
              <a href="https://www.barion.com/hu/adatvedelmi-tajekoztato/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                Barion adatkezelési tájékoztatója
              </a>{" "}
              szól.
            </li>
            <li>
              Barion Pixel (Barion Payment Zrt.): a Flavio oldalain a Barion csalásmegelőzési kódja (Base Barion Pixel) fut. Ez a böngészésről technikai
              adatokat (például a megnyitott oldalt, az eszköz és a böngésző jellemzőit, az IP-címet) küld a Barionnak, amely ezeket a kártyás csalások
              kiszűrésére használja. A jogalap a csalásmegelőzéshez fűződő jogos érdek. Hirdetésre és profilalkotásra nem használjuk.
            </li>
            <li>Google és Microsoft: csak összekapcsolt fiók esetén, a fenti célokra.</li>
            <li>Az ingatlanos saját levelezési szolgáltatója (céges tárhely, iCloud…): csak bekötött postafiók esetén, a levelek lekéréséhez és küldéséhez.</li>
          </List>
          <p>
            A Supabase, a Vercel, a Groq, a Google és a Microsoft amerikai cég, ezért az adat az Európai Unión kívül is feldolgozásra kerülhet (az adatbázis
            Frankfurtban van). Ilyenkor az átadás az
            EU–USA adatvédelmi keretrendszer szerinti megfelelőségi határozaton vagy az Európai Bizottság általános szerződési feltételein (SCC) alapul.
          </p>
          <p>Adatot nem adunk el, és hirdetési célra nem használunk.</p>
        </Section>

        <Section title="Sütik">
          <p>
            Csak a működéshez szükséges sütiket használunk: a bejelentkezés megőrzéséhez, a kiválasztott munkaterület megjegyzéséhez, és regisztrációkor egy
            napig az e-mail-cím javításához. Ezekhez nem kell hozzájárulás. Emellett a Barion csalásmegelőzési kódja (Base Barion Pixel, lásd fent) a
            böngészőben azonosítót tárolhat; ez a biztonságos fizetéshez szükséges, ezért szintén nem kér hozzájárulást. Analitikai, hirdetési vagy
            követő sütit nem használunk.
          </p>
        </Section>

        <Section title="Meddig tároljuk?">
          <List>
            <li>A fiók és a munkaterület adatait a szerződés fennállásáig, vagy amíg az ingatlanos nem törli őket.</li>
            <li>
              A szerződés megszűnése után a munkaterület adatait 30 napig még letöltheti a tulajdonos, utána töröljük őket; a biztonsági mentésekből további
              legfeljebb 30 napon belül tűnnek el.
            </li>
            <li>A pénzmosás elleni azonosítás adatait a Pmt. szerinti ideig (8 év), a fent leírtak szerint.</li>
            <li>A számlákat és a hozzájuk tartozó adatokat a számviteli törvény szerint 8 évig.</li>
            <li>A hibanaplókat legfeljebb 30 napig.</li>
            <li>
              A pilot igénylést, ha nem lesz belőle fiók, az igényléstől számított legfeljebb 1 évig; kérésedre hamarabb is töröljük. Ha regisztrálsz, a
              fiókodra vonatkozó szabályok szerint.
            </li>
          </List>
        </Section>

        <Section title="Biztonság">
          <p>
            Az adatok titkosított kapcsolaton (HTTPS) utaznak. Az adatbázis minden sorát munkaterület szerinti hozzáférés-szabály védi, így egy iroda csak a
            saját adatait érheti el. A postafiókok és naptárak jelszavait, belépési kulcsait, valamint a pénzmosás elleni azonosítás adatait külön titkosítva
            tároljuk. Az adatbázisról rendszeres biztonsági mentés készül.
          </p>
        </Section>

        <Section title="Milyen jogaid vannak?">
          <p>
            Kérheted az adataid másolatát (hozzáférés), helyesbítését, törlését, kezelésének korlátozását és hordozhatóságát, és tiltakozhatsz a jogos érdeken
            alapuló kezelés ellen. Kérésedet a <A href={`mailto:${LEGAL.email}`}>{LEGAL.email}</A> címre küldd; legfeljebb egy hónapon belül válaszolunk.
            A munkaterület tulajdonosa az összes adatot bármikor letöltheti Excel-fájlban a Beállítások oldalon.
          </p>
          <p>
            Ha úgy érzed, jogsértés történt, a Nemzeti Adatvédelmi és Információszabadság Hatósághoz (NAIH, 1055 Budapest, Falk Miksa utca 9–11., naih.hu)
            fordulhatsz panasszal, vagy bírósághoz is fordulhatsz.
          </p>
        </Section>
    </LegalPage>
  );
}
