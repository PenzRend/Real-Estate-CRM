import type { Metadata } from "next";
import { A, LegalPage, List, Section } from "@/components/legal/legal-page";
import { LEGAL, TERMS_UPDATED } from "@/lib/legal";

// The data processing agreement (GDPR Art. 28) between each workspace (the
// controller of its clients' data) and Flavio (the processor). Part of the ÁSZF,
// accepted at sign-up. The security measures listed are the ones the code has.

export const metadata: Metadata = {
  title: { absolute: "Adatfeldolgozási feltételek – Flavio" },
  description: "Hogyan dolgozza fel a Flavio az ingatlanosok által felvitt ügyféladatokat (GDPR 28. cikk).",
};

export default function ProcessingPage() {
  return (
    <LegalPage
      title="Adatfeldolgozási feltételek"
      updated={TERMS_UPDATED}
      intro={
        <p>
          Ezek a feltételek az <A href="/aszf">ÁSZF</A> elválaszthatatlan részét képezik, és az általános adatvédelmi rendelet (GDPR) 28. cikke szerinti
          adatfeldolgozási szerződésnek minősülnek. A regisztrációval az Előfizető elfogadja őket.
        </p>
      }
    >
      <Section title="1. A felek és szerepük">
        <List>
          <li>
            <b>Adatkezelő:</b> az Előfizető (az ingatlaniroda vagy az egyéni ingatlanos), amely az Ügyféladatot a Flavióba felviszi, és meghatározza
            kezelésének célját.
          </li>
          <li>
            <b>Adatfeldolgozó:</b> {LEGAL.name} ({LEGAL.address}), a Flavio üzemeltetője (a továbbiakban: Szolgáltató).
          </li>
        </List>
        <p>Az itt nem definiált fogalmak az ÁSZF-ben, illetve a GDPR-ban meghatározott jelentéssel bírnak.</p>
      </Section>

      <Section title="2. Az adatfeldolgozás tárgya">
        <List>
          <li>
            <b>Célja és jellege:</b> az Ügyféladat tárolása és feldolgozása a Flavio funkcióinak nyújtásához (rendszerezés, keresés, megjelenítés,
            levelezés és naptár kezelése, dokumentumok készítése, AI-alapú kitöltés, összefoglalás és vázlatírás).
          </li>
          <li>
            <b>Az érintettek köre:</b> az Előfizető ügyfelei és érdeklődői (vevők, eladók, bérlők, bérbeadók, tulajdonosok), ezek képviselői és
            kapcsolattartói, a levelezőpartnerek, valamint az Előfizető munkatársai.
          </li>
          <li>
            <b>Az adatok köre:</b> azonosító és elérhetőségi adatok, ingatlan- és ügyletadatok, keresési igények, jegyzetek, megtekintések és visszajelzések,
            levelek és naptáresemények, dokumentumok, valamint a pénzmosás elleni törvény (Pmt.) szerinti azonosítási adatok, beleértve az okmányadatokat.
            Különleges kategóriájú személyes adatok kezelése nem célja a Szolgáltatásnak; ilyet az Előfizető ne vigyen fel.
          </li>
          <li>
            <b>Időtartama:</b> a szerződés fennállása, valamint az azt követő, a 8. pontban írt időszak.
          </li>
        </List>
      </Section>

      <Section title="3. Utasítások">
        <p>
          A Szolgáltató az Ügyféladatot kizárólag az Előfizető dokumentált utasításai alapján kezeli. Utasításnak minősül az ÁSZF és ezek a feltételek, valamint
          az, ahogyan a Felhasználók a Flavio funkcióit használják. Ha a Szolgáltató szerint egy utasítás jogszabályba ütközik, erről haladéktalanul tájékoztatja
          az Előfizetőt. A Szolgáltató az Ügyféladatot saját céljára nem használja, nem adja el, és nem tanít rajta általános AI-modelleket.
        </p>
      </Section>

      <Section title="4. Titoktartás">
        <p>
          Az Ügyféladathoz a Szolgáltató részéről csak az férhet hozzá, akinek ez a Szolgáltatás nyújtásához, hibaelhárításhoz vagy az Előfizető kéréséhez
          szükséges, és aki titoktartásra kötelezett.
        </p>
      </Section>

      <Section title="5. Biztonsági intézkedések">
        <List>
          <li>Titkosított adatátvitel (HTTPS/TLS) minden kapcsolatban.</li>
          <li>
            Munkaterület szerinti elkülönítés az adatbázis szintjén: minden sorra hozzáférés-szabály vonatkozik, így egy Előfizető csak a saját adatait
            érheti el. Az elkülönítést automatizált tesztek ellenőrzik.
          </li>
          <li>A postafiókok és naptárak jelszavai, belépési kulcsai, valamint a Pmt. szerinti azonosítási adatok külön titkosítva tárolódnak.</li>
          <li>A munkaterületen belül szerepkörök (tulajdonos, admin, munkatárs) korlátozzák, ki mit tehet.</li>
          <li>Rendszeres biztonsági mentés, a szolgáltatások naprakészen tartása.</li>
          <li>A hangfelvételeket és az okmányfotókat a feldolgozás után nem tároljuk.</li>
        </List>
        <p>Az intézkedéseket a Szolgáltató a technika fejlődésével összhangban felülvizsgálja; azok szintjét nem csökkenti.</p>
      </Section>

      <Section title="6. További adatfeldolgozók">
        <p>
          Az Előfizető általános felhatalmazást ad további adatfeldolgozók igénybevételére. A jelenlegieket az{" "}
          <A href="/adatvedelem">Adatkezelési tájékoztató</A> „Kik dolgoznak az adatokkal?” része sorolja fel (tárhely, adatbázis, AI-szolgáltatók,
          fizetés, valamint az Előfizető által összekapcsolt Google-, Microsoft- és levelezőfiókok). Új adatfeldolgozó bevonását a Szolgáltató legalább 15
          nappal előre e-mailben jelzi; az Előfizető ez ellen kifogást emelhet, és ha a felek nem jutnak megegyezésre, a szerződést díjvisszatérítés mellett
          felmondhatja. A Szolgáltató a további adatfeldolgozókat az itt rögzítettekkel azonos adatvédelmi kötelezettségekre kötelezi, és felel értük.
        </p>
        <p>
          Ha egy adatfeldolgozó az Európai Gazdasági Térségen kívül dolgozik, az adattovábbítás megfelelőségi határozaton (például az EU–USA adatvédelmi
          keretrendszeren) vagy az Európai Bizottság általános szerződési feltételein (SCC) alapul.
        </p>
      </Section>

      <Section title="7. Együttműködés">
        <List>
          <li>
            <b>Érintetti kérelmek:</b> a Flavio funkcióival az Előfizető maga is ki tudja adni, helyesbíteni és törölni az érintettek adatait, és letöltheti
            a munkaterület adatait. Ha egy érintett közvetlenül a Szolgáltatóhoz fordul, a Szolgáltató a kérelmet továbbítja az Előfizetőnek, és segíti annak
            teljesítésében.
          </li>
          <li>
            <b>Adatvédelmi incidens:</b> ha a Szolgáltató az Ügyféladatot érintő incidensről tudomást szerez, indokolatlan késedelem nélkül, legkésőbb 48 órán
            belül értesíti az Előfizetőt, és megadja a rendelkezésére álló információkat (mi történt, mely adatokat érinti, milyen intézkedések történtek), hogy
            az Előfizető eleget tehessen bejelentési kötelezettségének.
          </li>
          <li>
            <b>Hatásvizsgálat és ellenőrzés:</b> a Szolgáltató kérésre átadja azokat az információkat, amelyek az adatvédelmi hatásvizsgálathoz és e feltételek
            betartásának igazolásához szükségesek. Helyszíni ellenőrzésre előzetes egyeztetés alapján, az Előfizető költségére, legfeljebb évente egyszer
            kerülhet sor.
          </li>
        </List>
      </Section>

      <Section title="8. A szerződés megszűnése után">
        <p>
          A szerződés megszűnése után az Előfizető 30 napig még letöltheti a munkaterület adatait. Ezt követően a Szolgáltató az Ügyféladatot törli, a
          biztonsági mentésekből pedig további legfeljebb 30 napon belül tűnik el, kivéve azt, amelynek megőrzését jogszabály írja elő (például a Pmt.
          szerinti azonosítási adatok a törvényben meghatározott ideig). Kérésre a Szolgáltató igazolja a törlést.
        </p>
      </Section>

      <Section title="9. Egyéb">
        <p>
          Ezekre a feltételekre egyebekben az ÁSZF rendelkezései – így a felelősségre, a módosításra és a jogvitákra vonatkozók – irányadók. Ha az ÁSZF és ezek
          a feltételek eltérnek, a személyes adatok védelmét illetően ezek a feltételek az irányadók. Kapcsolat:{" "}
          <A href={`mailto:${LEGAL.email}`}>{LEGAL.email}</A>.
        </p>
      </Section>
    </LegalPage>
  );
}
