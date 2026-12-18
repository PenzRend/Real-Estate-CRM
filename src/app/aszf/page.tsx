import type { Metadata } from "next";
import { A, LegalPage, List, OperatorDetails, Section } from "@/components/legal/legal-page";
import { LEGAL, TERMS_UPDATED } from "@/lib/legal";
import { PAST_DUE_GRACE_DAYS } from "@/lib/billing/access";

// The terms of service. Each promise here is one the code keeps (trial,
// renewal, retries, grace period, cancellation, export); change both together.

export const metadata: Metadata = {
  title: { absolute: "Általános Szerződési Feltételek – Flavio" },
  description: "A Flavio ingatlanos ügyfélkezelő használatának és előfizetésének feltételei.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Általános Szerződési Feltételek"
      updated={TERMS_UPDATED}
      intro={
        <p>
          Ez az Általános Szerződési Feltételek (ÁSZF) a Flavio ingatlanos ügyfélkezelő szoftver (a továbbiakban: Szolgáltatás) használatának feltételeit
          tartalmazza. A regisztrációval elfogadod.
        </p>
      }
    >
      <Section title="1. A Szolgáltató">
        <OperatorDetails />
      </Section>

      <Section title="2. Fogalmak">
        <List>
          <li>
            <b>Előfizető:</b> az a vállalkozás (ingatlaniroda, egyéni vállalkozó ingatlanos), amely a Flavióban munkaterületet hoz létre, és a Szolgáltatást a
            saját üzleti tevékenységéhez használja.
          </li>
          <li>
            <b>Felhasználó:</b> az a természetes személy, aki az Előfizető munkaterületéhez saját fiókkal hozzáfér (az Előfizető maga, illetve az általa
            meghívott munkatársak).
          </li>
          <li>
            <b>Munkaterület:</b> az Előfizető elkülönített területe a Flavióban, a hozzá tartozó adatokkal.
          </li>
          <li>
            <b>Ügyféladat:</b> minden adat, amelyet a Felhasználók a munkaterületre felvisznek vagy oda importálnak (ügyfelek, ingatlanok, levelek,
            jegyzetek, dokumentumok).
          </li>
        </List>
      </Section>

      <Section title="3. A szerződés létrejötte">
        <p>
          A szerződés a regisztrációval, elektronikus úton jön létre, és határozatlan időre szól. A szerződés nyelve magyar; nem minősül írásba foglalt
          szerződésnek, a Szolgáltató nem iktatja, de az ÁSZF mindenkor hatályos szövege ezen az oldalon elérhető, és az elfogadott változatot a fiókhoz
          rögzítjük.
        </p>
        <p>
          A Szolgáltatás vállalkozásoknak szól. A regisztrációval kijelented, hogy a Flaviót gazdasági vagy szakmai tevékenységed körében használod, ezért a
          fogyasztói szerződésekre vonatkozó szabályok – így a 14 napos elállási jog – nem alkalmazandók. Ha egy munkaterület munkatársaként csatlakozol, a
          munkaterület Előfizetője nevében jársz el.
        </p>
        <p>
          Előfizetni csak az ÁSZF és az Adatkezelési tájékoztató elfogadásával lehet: a fizetés előtt ezt az Előfizetés oldalon külön jelölőnégyzettel kell
          megerősíteni.
        </p>
      </Section>

      <Section title="4. A Szolgáltatás">
        <p>
          A Flavio böngészőből és telefonról elérhető ügyfélkezelő: ügyfelek, ingatlanok, megtekintések, teendők, ügyletek, levelezés, naptár, szerződés- és
          dokumentumtervezetek, a pénzmosás elleni ügyfél-azonosítás nyilvántartása, valamint mesterséges intelligenciára (AI) épülő segédfunkciók
          (diktálás, kitöltés, összefoglalás, levél- és válaszvázlat, asszisztens). A funkciók köre fejlődik; a Szolgáltató új funkciókat vezethet be, és
          meglévőket módosíthat, ha ez a Szolgáltatás lényegét nem rontja.
        </p>
        <p>
          <b>Az AI-funkciók eredménye javaslat.</b> Tévedhet, ezért minden kitöltést, vázlatot és összefoglalót a Felhasználó ellenőriz, mielőtt menti vagy
          elküldi. A Flavio levelet a Felhasználó kattintására küld, és a módosító lépéseket – ahol a Szolgáltatás így működik – jóváhagyás után hajtja
          végre.
        </p>
        <p>
          <b>Automatizmusok.</b> Jóváhagyás nélkül csak azok az automatizmusok küldenek levelet vagy módosítanak adatot (például automatikus levélszabály,
          heti eladói riport, megtekintési emlékeztető, ügyfélkövetés, státuszváltás), amelyeket a Felhasználó a Beállítások → Automatizmusok oldalon,
          a működésük leírásának elfogadásával, egyenként és kifejezetten bekapcsolt. Alapértelmezésben mind ki van kapcsolva, és bármikor kikapcsolhatók;
          a be- és kikapcsolás idejét a Szolgáltatás naplózza. A bekapcsolt automatizmusok által küldött levelek tartalmáért – az AI által írt részekért
          is – és azért, hogy a címzett ezeket jogszerűen megkaphatja (marketing jellegű levélnél az előzetes hozzájárulásért), a Felhasználó felel. A
          Szolgáltató azért felel, hogy kikapcsolt automatizmus ne küldjön.
        </p>
        <p>
          <b>A szerződés- és dokumentumtervezetek sablonok,</b> nem jogi tanácsadás. Tartalmukért, a jogszabályoknak való megfelelésükért és a
          felhasználásukért az Előfizető felel. Ugyanígy a pénzmosás elleni törvényből (Pmt.) és más jogszabályokból fakadó kötelezettségek az Előfizetőt
          terhelik; a Flavio ezek teljesítését segíti, de nem váltja ki.
        </p>
        <p>
          A Szolgáltatás egyes részei külső szolgáltatásokra épülnek (például Google- vagy Microsoft-fiók, postafiók, hirdetési portálok). Ezek elérhetőségéért és
          feltételeiért a Szolgáltató nem felel; használatukhoz az adott szolgáltató feltételeit is be kell tartani.
        </p>
      </Section>

      <Section title="5. Próbaidő és meghívókód">
        <p>
          Meghívókóddal a regisztrációtól számított 30 napig a Szolgáltatás ingyenes. A próbaidő végén a díj nem vonódik le automatikusan: a használat
          folytatásához előfizetést kell választani. Ha ez elmarad, a munkaterület hozzáférése szünetel, az adatok megmaradnak (lásd a 8. pontot).
        </p>
      </Section>

      <Section title="6. Díjak és fizetés">
        <List>
          <li>
            Az előfizetés díja felhasználónként (helyenként) értendő, havi vagy éves időszakra. Az érvényes díjat a Flavio Előfizetés oldala mutatja a
            megrendelés előtt; ez az irányadó.
          </li>
          <li>
            A Szolgáltató alanyi adómentes (az általános forgalmi adóról szóló 2007. évi CXXVII. törvény 187. §-a alapján), ezért a díj áfát nem tartalmaz,
            és a számlán áfát nem számít fel.
          </li>
          <li>
            A fizetés bankkártyával, a Barion Payment Zrt. rendszerén keresztül történik. Az első fizetéssel az Előfizető hozzájárul, hogy a díjat minden
            időszak elején ugyanerről a kártyáról automatikusan levonjuk, amíg az előfizetést le nem mondja. A kártyaadatokat a Barion kezeli, a Szolgáltató
            nem fér hozzájuk.
          </li>
          <li>
            <b>Fizetés a Barionnal.</b> Kényelmes és biztonságos online fizetés a Barion Payment Zrt. által biztosított rendszeren keresztül. A kártyaadatok
            nem kerülnek a Szolgáltatóhoz: a fizetés a Barion oldalán, titkosított kapcsolaton történik. A Barion Payment Zrt. (1083 Budapest, Bókay János utca
            44-46. C5 ép. 8. em.; Cg. 01-10-048552) a Magyar Nemzeti Bank felügyelete alatt álló intézmény, engedélyének száma: H-EN-I-1064/2013. A
            fizetéshez átadott adatokról az <A href="/adatvedelem">Adatkezelési tájékoztató</A> szól. A fizetéshez nem kell Barion-fiók; a Barion fizetési oldalán
            elfogadott bankkártyák bármelyikével lehet fizetni.
          </li>
          <li>A Szolgáltató minden befizetésről számlát állít ki, és elektronikusan küldi meg az Előfizető által megadott számlázási címre.</li>
          <li>
            Sikertelen levonás esetén a Szolgáltató a következő napokban többször újrapróbálja, és ezt a Flavióban jelzi. Ha a díj az időszak lejártától
            számított {PAST_DUE_GRACE_DAYS} napon belül sem érkezik meg, a hozzáférés a rendezésig szünetel.
          </li>
          <li>
            A Szolgáltató a díjat módosíthatja; az emelést legalább 30 nappal korábban e-mailben jelzi, és az a következő előfizetési időszaktól érvényes. Aki
            nem fogadja el, addig lemondhatja az előfizetését.
          </li>
        </List>
      </Section>

      <Section title="6/A. Teljesítés">
        <p>
          A Szolgáltatás online, digitális szolgáltatás; fizikai termék nincs, szállítás nem történik. A teljesítés átlagos ideje: a sikeres fizetés után
          azonnal, legfeljebb néhány percen belül, amint a Barion a fizetést visszaigazolja. Az előfizetés ekkor aktív, és a munkaterület minden
          Felhasználója használhatja. Ha a hozzáférés 24 órán belül sem aktiválódik, írj a 14. pontban megadott címre.
        </p>
      </Section>

      <Section title="7. Lemondás és megszűnés">
        <List>
          <li>
            Az Előfizető az előfizetést bármikor lemondhatja a Flavio Előfizetés oldalán. A lemondás a már kifizetett időszak végén lép hatályba; addig a
            Szolgáltatás változatlanul használható. A megkezdett időszak díját a Szolgáltató nem téríti vissza, kivéve, ha jogszabály vagy a Szolgáltató
            hibája ezt indokolja.
          </li>
          <li>A Szolgáltató a szerződést 30 napos határidővel, e-mailben felmondhatja; ilyenkor a ki nem használt, előre fizetett díjat arányosan visszafizeti.</li>
          <li>
            A Szolgáltató azonnali hatállyal felmondhat, ha az Előfizető vagy egy Felhasználó súlyosan megszegi az ÁSZF-et – különösen jogellenes
            tevékenységhez, kéretlen tömeges levelezéshez (spam) vagy mások adatainak jogosulatlan kezeléséhez használja a Szolgáltatást –, vagy a díjat
            felszólítás ellenére sem fizeti meg.
          </li>
        </List>
      </Section>

      <Section title="8. Az adatok">
        <List>
          <li>
            Az Ügyféladat az Előfizetőé. A Szolgáltató azt csak a Szolgáltatás nyújtásához használja, a jelen ÁSZF elválaszthatatlan részét képező{" "}
            <A href="/adatfeldolgozas">Adatfeldolgozási feltételek</A> szerint, amelyben az Előfizető az adatkezelő, a Szolgáltató az adatfeldolgozó. A
            Szolgáltató saját adatkezeléséről az <A href="/adatvedelem">Adatkezelési tájékoztató</A> szól.
          </li>
          <li>
            Az Előfizető felel azért, hogy az általa felvitt személyes adatok kezelésére jogalapja legyen, és ügyfeleit a saját adatkezeléséről tájékoztassa.
          </li>
          <li>
            A munkaterület tulajdonosa az összes adatot bármikor letöltheti Excel-fájlban. A szerződés megszűnése vagy a hozzáférés szünetelése után ez még 30
            napig lehetséges; ezt követően a Szolgáltató az Ügyféladatot törli, kivéve, amit jogszabály alapján tovább kell őriznie (például a Pmt. szerinti
            azonosítási adatokat).
          </li>
        </List>
      </Section>

      <Section title="9. A Felhasználók kötelezettségei">
        <List>
          <li>A Szolgáltatást csak jogszerű célra, a jogszabályok és harmadik személyek jogainak tiszteletben tartásával lehet használni.</li>
          <li>
            Az importáló bővítménnyel csak a Felhasználó saját vagy irodája hirdetései hozhatók át, a hirdetési portálok feltételeinek megfelelően.
          </li>
          <li>
            A belépési adatokat titokban kell tartani. A fiókkal végzett műveletekért a fiók gazdája felel; ha illetéktelen hozzáférést észlel, azonnal jelezze.
          </li>
          <li>
            Tilos a Szolgáltatás működését zavarni, biztonsági megoldásait megkerülni, a szoftvert visszafejteni, vagy automatizált eszközzel tömegesen
            lekérdezni.
          </li>
        </List>
      </Section>

      <Section title="10. Rendelkezésre állás">
        <p>
          A Szolgáltató a folyamatos működésre törekszik, de megszakításmentes rendelkezésre állást nem vállal. Karbantartás, hiba vagy külső szolgáltató
          kiesése miatt a Szolgáltatás átmenetileg elérhetetlen lehet; a tervezett, hosszabb leállásokat a Szolgáltató lehetőség szerint előre jelzi.
        </p>
      </Section>

      <Section title="11. Felelősség">
        <p>
          A Szolgáltató felelőssége – a szándékosan vagy súlyos gondatlansággal okozott, valamint az életet, testi épséget vagy egészséget megsértő
          károk kivételével – az Előfizető által a kár bekövetkezését megelőző 12 hónapban ténylegesen megfizetett díj összegéig terjed. A Szolgáltató nem
          felel az elmaradt haszonért és a közvetett károkért, a külső szolgáltatások hibájáért, valamint azért a kárért, amely abból ered, hogy a
          Felhasználó az AI-funkciók eredményét vagy a dokumentumtervezeteket ellenőrzés nélkül használta fel.
        </p>
      </Section>

      <Section title="12. Szellemi tulajdon">
        <p>
          A Flavio szoftvere, felülete és márkaneve a Szolgáltatóé. A szerződés idejére az Előfizető és Felhasználói nem kizárólagos, át nem ruházható jogot
          kapnak a Szolgáltatás rendeltetésszerű használatára. Az Ügyféladatra a Szolgáltató semmilyen jogot nem szerez azon túl, ami a Szolgáltatás
          nyújtásához szükséges.
        </p>
      </Section>

      <Section title="13. Az ÁSZF módosítása">
        <p>
          A Szolgáltató az ÁSZF-et módosíthatja. A módosítást hatálybalépése előtt legalább 15 nappal e-mailben és a Flavióban jelzi. Aki nem fogadja el,
          addig felmondhatja a szerződést; a Szolgáltatás további használata a módosítás elfogadásának minősül. Az Előfizető számára kizárólag kedvező vagy
          jogszabályváltozás miatt szükséges módosítás azonnal hatályba léphet.
        </p>
      </Section>

      <Section title="14. Kapcsolat, panaszok, jogviták">
        <p>
          Kérdést, panaszt a <A href={`mailto:${LEGAL.email}`}>{LEGAL.email}</A> címre lehet küldeni{LEGAL.phone && <>, telefonon a {LEGAL.phone} számon</>}; a Szolgáltató 15 munkanapon belül érdemben válaszol.
        </p>
        <p>
          A szerződésre a magyar jog, különösen a Polgári Törvénykönyv (2013. évi V. törvény) és az elektronikus kereskedelmi szolgáltatásokról szóló 2001.
          évi CVIII. törvény irányadó. A felek a vitákat elsősorban egyeztetéssel rendezik; ennek eredménytelensége esetén a hatáskörrel és illetékességgel
          rendelkező magyar bíróság jár el.
        </p>
      </Section>
    </LegalPage>
  );
}
