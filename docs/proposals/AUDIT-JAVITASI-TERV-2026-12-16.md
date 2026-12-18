# Flavio – Implementációs terv az audit alapján

Dátum: 2026-12-16 · Az alap: `FLAVIO-AUDIT-2026-12-16.md` és a termékdöntések (AML megmarad; automatizmusok alapból kikapcsolva; legolcsóbb jogszerű pilot).
Állapot: **TERV, jóváhagyásra vár.** Semmilyen kód, adat vagy beállítás nem változott.

> A szolgáltatói feltételeket 2026-12-16-án a nyilvános oldalakon néztem meg (forrásokat lásd a 3. pontban). Ez nem ügyvédi vélemény; a DPA-kat és a TIA-t ügyvéddel érdemes átnézetni.

---

## 0. Amit a vizsgálat talált (röviden)

**Okmányszkennelés (AML)**
- A fotók csak a vision-végpontra mennek (prodban Groq, USA, `qwen/qwen3.8-27b`). **A Gemini-fallbackot ma nem érik el.** Nem tárolódnak.
- A kinyert adat **nem mentődik magától**: a böngészőben kitölti az űrlapot, és csak az „Azonosítás mentése” gombra kerül a `client_identifications` táblába (titkosítva).
- Gyenge pontok:
  - A vision-cím csendben az `AI_BASE_URL`-re esik vissza, ha nincs külön `AI_VISION_*`. Ha valaki átállítja a fő AI-t, a személyi fotók automatikusan követik.
  - **Szerveroldali kapcsoló nincs.** A szkennelő action bárki által közvetlenül hívható, ha a Groq be van állítva.
  - Hibánál 300 karaktert naplóz a szolgáltató válaszából (`scan.ts:57`).
  - Nincs nyoma, hogy az adat szkennelésből jött-e, és hogy az ingatlanos ellenőrizte-e.

**Gemini-fallback**
- Minden szöveges AI-hívás (asszisztens, emailválasz-tervezet, ajánlat, hirdetésszöveg, dokumentum-javaslat, automatikus emailek AI-bekezdései, szerződés-bekezdések és -ellenőrzés) Groq-hiba esetén **ugyanazzal a tartalommal** a Gemini ingyenes szintjére megy.
- A szerződés-bekezdések és a szerződés-ellenőrzés a **felek nevét és telefonszámát is küldi**, ami az AML-azonosításból jön.

**Automatizmusok**
- Egyik cron-feladat sem ellenőriz felhasználói engedélyt.
- **Viewing-emlékeztető: minden megtekintésnél BE van kapcsolva** (`viewings.client_reminders default true`), és nincs hozzá kapcsoló a felületen.
- A sorba állított automatikus levelet a mail-job **újraellenőrzés nélkül** küldi ki, akkor is, ha a szabályt közben kikapcsolták.
- Egy tulajdonos vagy admin „auto” szabálya **a tag postafiókjából** is küldhet, a tag beleegyezése nélkül.
- A „Megtekintés visszaigazolása” kezdősablon alapból `auto` módú.
- Az automatikus státuszváltás be van égetve a kódba, kapcsoló nélkül:
  - üzlet indítása → az ügyfél „Tárgyalás”;
  - megnyert üzlet → „Ügyfél lett”.
- Nincs különbség az operatív és a marketing jellegű levél között; nincs leiratkozás.

---

## 1. AML / okmányfeldolgozás – a funkció megmarad, de csak megfelelő környezetben fut

### 1.1 Szolgáltatói javaslat

| Szolgáltató | EU-régió | DPA | Tréning / megőrzés | Ár (500 szkennelés) | Kódváltozás |
|---|---|---|---|---|---|
| **Mistral (javasolt)** – `mistral-small` vision vagy Mistral OCR | Igen, alapból EU-ban hostol (`api.eu.mistral.ai`) | Igen, a kereskedelmi ügyfelekre automatikusan | **Tréning-opt-outot be kell kapcsolni**; ZDR kérésre (pay-as-you-go) | ~2–3 USD | Minimális: OpenAI-kompatibilis chat + kép, a mostani kód szinte változatlanul megy |
| Azure AI Document Intelligence (`prebuilt-idDocument`) | Igen (West Europe) | Igen (Microsoft DPA) | 24 óra után automatikus törlés, nem tanít | ~5 USD (vagy a havi 500 ingyenes oldal) | Új adapter kell (más API), strukturált mezők |
| Vertex AI Gemini (`eu` végpont) | Igen | Igen (Google Cloud DPA) | Nem tanít; a cache-t kézzel ki kell kapcsolni a ZDR-hez | ~1–5 USD | Új adapter + GCP-beállítás |
| Groq (jelenlegi) | **Nem (USA)** | Igen, de nem igazolt, hogy a free tierre is vonatkozik | Alapból nem tárol; ZDR kapcsoló | ~0–5 USD | – |

**Javaslat:**
- **Mistral, EU-végponttal**, tréning-opt-outtal és ZDR-kérelemmel. EU-s cég, EU-s adatkezelés, nincs EU-n kívüli továbbítás, és a meglévő architektúra marad.
- Ha a Mistral nem hagyja jóvá a ZDR-t, akkor Azure Document Intelligence; ehhez külön adaptert írok.
- A Groq maradhat a **szöveges** AI-hoz (ZDR-rel), de okmányfotót ne kapjon.

### 1.2 Kódváltozások
1. **Szerveroldali kapcsoló** (`src/lib/aml/scan.ts`): a szkennelés csak akkor fut, ha mind igaz:
   - `ID_SCAN_ENABLED=1`;
   - külön `AI_VISION_BASE_URL` és `AI_VISION_API_KEY` van megadva, **nincs visszaesés az `AI_BASE_URL`-re**;
   - a vision-host szerepel a jóváhagyott listán (`ID_SCAN_ALLOWED_HOSTS`, alapból `api.eu.mistral.ai`, és ha kell, az Azure EU-végpont).
2. Ugyanez a feltétel kerül a **felületre** (`canScan`) **és a szerveres actionbe** (`scanIdDocumentAction`) is. Közvetlen hívásra is „A szkennelés jelenleg nem elérhető” a válasz.
3. Ha ki van kapcsolva, az űrlap kézi kitöltéssel működik, rövid megjegyzéssel. **Az architektúra marad** (scan.ts, id-scan.tsx, scan-fields.ts érintetlenül).
4. A **hibanapló** csak státuszkódot ír, a szolgáltató válaszát nem.
5. **Ellenőrzés és jóváhagyás:**
   - A szkennelés után minden kitöltött mező kiemelve marad, amíg az ingatlanos nem nyúl hozzá, vagy nem pipálja be a mező melletti „Egyezik az okmánnyal” jelölőt.
   - Mentés csak akkor engedélyezett, ha bepipálta: **„Az adatokat az okmánnyal összevetettem.”** Ezt a szerver is ellenőrzi.
   - Új mezők a `client_identifications` táblában: `source` (`manual` | `scan`), `reviewed_at`, `reviewed_by`. Ezek titkosítás nélkül, auditálhatóan.
6. A szerveres action kérésméret-korlátja (Next.js alapból 1 MB) ellenőrizve; ha kell, `serverActions.bodySizeLimit` a két képhez.
7. **Tesztek:**
   - a szkennelés tiltva van kapcsoló nélkül, nem engedélyezett hosttal és `AI_VISION_*` nélkül;
   - a szkennelés soha nem hívja a fallbackot;
   - a mentést jóváhagyás nélkül a szerver elutasítja.

### 1.3 A Gemini-fallback
1. A fallback csak akkor fut, ha `AI_FALLBACK_DPA=1`, vagyis a fizetős szint DPA-val igazolt (`src/lib/ai/config.ts`, `extract.ts`). Enélkül Groq-hiba esetén a felhasználó hibaüzenetet kap („Az AI most túlterhelt, próbáld újra”), az adat sehova nem megy tovább.
2. Ezen felül a **személyes adatot vagy AML-ből származó adatot küldő hívások** (szerződés-bekezdések, szerződés-ellenőrzés, ajánlat, válasz-tervezet, asszisztens) egy `personal: true` jelzést kapnak. Ezek **akkor sem mennek fallbackra**, ha a fallback csak free-tier kulccsal van beállítva. Kettős védelem.
3. Tesztek: `ai-fallback.test.ts` bővítése (DPA-jelző nélkül nincs fallback; `personal` hívásnál sincs).
4. **Teendő a prodban (a te jóváhagyásoddal):** az `AI_FALLBACK_*` változókat a Vercelben törölni vagy fizetős kulcsra cserélni.

---

## 2. Automatizmusok – új engedélyezési rendszer

### 2.1 Az engedélyek

Az engedély **felhasználónként** él, mert a levél az ő postafiókjából, az ő nevében megy ki.

| Kulcs | Automatizmus | Típus | Alapértelmezés |
|---|---|---|---|
| – | AI emailválasz-tervezet | csak tervezet, nem küld | **marad aktív** |
| `ai_auto_send` | „Magától megy” módú email-szabályok (köztük az AI-bekezdéses sablonok) | operatív | **OFF** |
| `seller_weekly_report` | Heti eladói riport | operatív | **OFF** |
| `viewing_reminders` | Automatikus megtekintési emlékeztető | operatív | **OFF** |
| `client_follow_up` | Automatikus ügyfélkövetés („ha régen beszéltünk”) | **marketing jellegű** | **OFF** |
| `auto_status_change` | Automatikus státuszváltás (üzlet → Tárgyalás / Ügyfél lett) | belső adatváltozás | **OFF** |
| `marketing_emails` | Új ingatlan a keresésre (`listing_match`), árcsökkenés (`price_drop`), ajánláskérés | **marketing** | **OFF** (külön engedély) |

Az utolsó sor a te listádon nem szerepelt. Azért javaslom külön, mert ezek automatikus tömeges levelek (legfeljebb 50 címzett listánként), és a Grt. szerint marketingnek minősülhetnek. Így teljesül az operatív és a marketing kommunikáció szétválasztása.

### 2.2 Adatbázis (új migráció)
- **`automation_consents`**: `user_id`, `organization_id`, `key`, `enabled`, `enabled_at`, `notice_version`.
  - Egy sor felhasználónként és kulcsonként.
  - **Nincs sor = OFF.** Így a meglévő felhasználók automatikusan kikapcsolt állapotban vannak.
- **`automation_consent_events`**: csak hozzáfűzhető napló (`user_id`, `key`, `action` = on/off, `at`, `notice_version`).
  - Triggerrel töltődik minden változáskor, a `client_status_changes` mintájára.
  - Törölni és módosítani nem lehet.
- **`email_templates.category`**: `operational` vagy `marketing`, a trigger alapján számolva:
  - marketing: `listing_match`, `price_drop`, `no_contact`, és a `deal_won` ajánláskérés;
  - a többi operatív.
- **`viewings.client_reminders` alapértéke `false`** lesz az új megtekintéseknél.
  - A meglévő megtekintéseken nem írok át semmit, mert úgyis az engedély dönt (lásd 2.3).
- A „Megtekintés visszaigazolása” kezdősablon alapértelmezése `approve` lesz.

### 2.3 Szerveroldali ellenőrzés
Egy közös függvény: `automationAllowed(userId, key)`. Minden küldési ponton ez dönt, nem a felület.

| Hol | Mi változik |
|---|---|
| `enqueueForEvent` (outbox.ts) | Az `auto` szabály csak akkor kerül `queued` állapotba, ha a postafiók gazdájának van `ai_auto_send` engedélye; marketing kategóriánál `marketing_emails` engedély is kell. Különben `awaiting_approval` lesz (jóváhagyásra vár). **Semmi nem vész el, csak nem megy ki magától.** |
| `sendOutboxItem` / `sendDueOutbox` | Küldés előtt **újraellenőrzés**: ha a sort senki nem hagyta jóvá kézzel (`approved_at` üres), és az engedély, a szabály aktív állapota vagy az auto mód már nem áll fenn, akkor visszakerül `awaiting_approval` állapotba. Ezzel megszűnik az, hogy egy admin szabálya a tag postafiókjából küldjön. |
| `sellerReportsJob` | A listánkénti kapcsoló mellett a hirdetés gazdájának `seller_weekly_report` engedélye is kell. |
| `viewingRemindersJob` | A megtekintésenkénti kapcsoló mellett az ingatlanos `viewing_reminders` engedélye is kell. Kapcsoló kerül a megtekintés űrlapjára. |
| `noContactJob` | `client_follow_up` engedély kell (és mivel marketing, `marketing_emails` is). |
| `emailMatchingBuyers`, `emailPriceDrop` | `marketing_emails` engedély kell. |
| Üzlet indítása / megnyerése (`deals/data.ts`, az asszisztens is) | Csak `auto_status_change` engedéllyel vált státuszt. Engedély nélkül a státusz marad, és a felület egy gombot ajánl: „Állítsd »Tárgyalás«-ra?”. |

Az email-outbox jóváhagyott sorait (`approved_at` kitöltve) az ellenőrzés nem érinti: azokat a felhasználó kifejezetten elengedte.

### 2.4 Felület
- Új oldal: **Beállítások → Automatizmusok**, automatizmusonként egy kártyával:
  - név;
  - **mit csinál, kinek, milyen gyakran, kinek a nevében**;
  - operatív vagy marketing címke;
  - kapcsoló;
  - „Bekapcsolva: 2026. … óta”;
  - az utolsó be- és kikapcsolások listája.
- **Bekapcsolás csak tájékoztató után:** a kapcsolóra kattintva párbeszédablak nyílik a pontos leírással és egy kötelező jelölővel: „Értem, hogy ezek a levelek jóváhagyás nélkül, az én nevemben mennek ki”. Marketingnél azt is el kell fogadni: „csak olyan ügyfeleknek, akik ehhez hozzájárultak”.
  - A szerver a `notice_version`-t is eltárolja, és csak az aktuális verzióval enged bekapcsolni.
- **Kikapcsolás:** egy kattintás, azonnal hat, a már sorban álló levelekre is (lásd 2.3).
- Az email-szabályok szerkesztője figyelmeztet: „Magától megy” módot választani lehet, de amíg az `ai_auto_send` nincs bekapcsolva, a levelek jóváhagyásra várnak (link a beállításra).

### 2.5 Szövegek igazítása a valósághoz
- Nyitóoldal: „magától soha” helyett „csak az általad kifejezetten bekapcsolt automatizmusok küldenek”.
- ÁSZF 76. sor: ugyanez, és a felelősség megosztása: aki automatizmust kapcsol be, felel a tartalomért.
- Adatkezelési tájékoztató és DPA: a ZDR-állítás csak akkor marad, ha be van kapcsolva; az alfeldolgozók listája frissítve (Mistral, Vercel, Supabase, Groq); régiók.

### 2.6 Meglévő felhasználók
- A migráció után **senkinek nincs engedélye**, tehát minden automatikus küldés leáll, és jóváhagyásra vár. A felhasználó a beállításokban egyenként kapcsolhatja vissza.
- **Prod-adatmódosítás (külön jóváhagyásodat kérem):** a migráció pillanatában `queued` állapotú, kézzel nem jóváhagyott outbox-sorokat `awaiting_approval` állapotba teszem. A futáskor a szerveres újraellenőrzés is megtenné, de így látható és egyértelmű. Előtte lekérdezem és megmutatom, hány sort érint.

### 2.7 Tesztek
- `automationAllowed`: nincs sor = OFF; be- és kikapcsolás naplóz.
- `enqueueForEvent`: engedély nélkül `awaiting_approval`, marketingnél dupla feltétel.
- Küldés előtti újraellenőrzés: visszavont engedélynél nem küld.
- A riport-, emlékeztető- és no-contact-lekérdezések engedély nélkül üresek.
- Az üzlet engedély nélkül nem vált státuszt.
- RLS-tesztek: a felhasználó csak a saját engedélyét állíthatja; a naplót nem módosíthatja.

---

## 3. Infrastruktúra – mi kell fizetősre a pilothoz

| Szolgáltatás | Ingyenes csomag jó-e a pilothoz? | Miért | Szükséges | Költség / hó |
|---|---|---|---|---|
| **Vercel** | **Nem** | A Hobby csak „personal or non-commercial” célra használható (Terms §4), a DPA csak Pro/Enterprise csomagra vonatkozik. Egy eladni szánt termék ingyenes pilotja is kereskedelmi használat. | **Pro**, 1 seat, függvényrégió `fra1` | 20 USD |
| **Supabase** | **Nem** | A DPA a free tierre kifejezetten nem vonatkozik (Terms §7(b)); nincs automatikus mentés; egy hét inaktivitás után szünetel. | **Pro**, Frankfurt; napi mentés, 7 nap megőrzés. A PITR (+100 USD) a pilothoz nem kell. | 25 USD |
| **Groq** (szöveges AI) | Feltételesen | Alapból nem tárol, nem tanít, ZDR bárkinek bekapcsolható, a DPA az Agreement része. **Nem igazolt, hogy a DPA a free tierre is vonatkozik**, ezért javasolt számlázást felvenni (Developer tier). USA-ban dolgoz fel (SCC). | ZDR bekapcsolása; számlázás felvétele | ~0–5 USD |
| **Gemini API** | **Nem** | Az ingyenes szinten emberi ellenőrök olvashatják, és fejlesztésre használja; **EGT-felhasználókat kiszolgáló app csak a fizetős szintet használhatja**; a DPA csak fizetősnél él. | Fallback kikapcsolása, vagy fizetős szint `AI_FALLBACK_DPA=1`-gyel | 0 USD (ha kikapcsoljuk) |
| **Okmány-AI** | – | Lásd 1.1 | Mistral pay-as-you-go, EU, tréning-opt-out + ZDR-kérelem | ~2–5 USD |
| **Összesen** | | | | **~50 USD/hó (kb. 18–19 ezer Ft + áfa)** |

EU-n kívüli továbbítás:
- A Vercel, a Supabase és a Groq a 2021-es SCC-kre épít (a Vercel DPF-tanúsítással is).
- A Supabase-adatbázis Frankfurtban van.
- A Vercel-függvények régióját `fra1`-re kell állítani; ellenőrizni kell, mi most a beállítás.
- A Mistral EU-ban marad.
- A TIA-t a Groqra és a Vercelre (USA) meg kell írni.

**Teendők a te oldaladon (nem kód):**
1. Vercel → Pro, a régió `fra1`.
2. Supabase prod → Pro; ellenőrizd, hogy a napi mentés megjelenik; egyszer próbáld ki a visszaállítást egy ágra vagy új projektbe.
3. Groq-konzol: számlázás felvétele, a Data Controlsban a ZDR bekapcsolása, képernyőkép az igazoláshoz.
4. Mistral: fiók, EU-végpont, tréning-opt-out, ZDR-kérelem.
5. Vercel env: az `AI_FALLBACK_*` törlése (vagy fizetős kulcs + `AI_FALLBACK_DPA=1`); az új `AI_VISION_*`, `ID_SCAN_ENABLED`, `ID_SCAN_ALLOWED_HOSTS` megadása, ha a Mistral kész.

Források:
- Vercel: vercel.com/legal/terms (2026-10-19), vercel.com/legal/dpa (2026-03-17), vercel.com/docs/functions/configuring-functions/region.
- Supabase: supabase.com/terms §7(b), supabase.com/docs/guides/platform/backups, supabase.com/pricing.
- Groq: console.groq.com/docs/your-data, console.groq.com/docs/legal/customer-data-processing-addendum (2025-10-15), console.groq.com/docs/legal/services-agreement (2026-06-22).
- Gemini: aistudio.google.com/docs/terms (hatályos 2026-03-23).
- Mistral: legal.mistral.ai/terms/data-processing-addendum (2026-07-27), docs.mistral.ai/admin/monitor-comply/zero-data-retention.
- Azure: learn.microsoft.com … document-intelligence/data-privacy-security (2026-12-03).

Nem igazolt: a Groq DPA free tierre vonatkozása; hogy a Mistral OCR alapból ZDR-e; az Azure pontossága magyar személyin.

---

## 4. Végrehajtás

**Sorrend.** Minden lépés külön ágon és commitban, tesztekkel; minden lépés után typecheck, lint és vitest; a migrációk előbb a dev adatbázisba.

1. **AI-adatútvonal:** a fallback DPA-jelzőhöz kötése, `personal` jelzés, a vision külön konfigurációja és hostlistája, szerveroldali szkennelési kapcsoló, a hibanapló javítása.
   - A deploy után a szkennelés a prodban **ideiglenesen tiltva**, amíg a Mistral nincs beállítva. Az űrlap kézzel működik.
2. **Szkennelés-jóváhagyás:** mezőnkénti ellenőrzés, kötelező „összevetettem” jelölő, `source`/`reviewed_*` oszlopok.
3. **Automatizmus-engedélyek:** migráció, `automationAllowed`, a szerveroldali ellenőrzések minden küldési ponton, kategóriák.
4. **Beállítások → Automatizmusok** oldal, tájékoztató párbeszédablak, napló; kapcsoló a megtekintés-emlékeztetőhöz; figyelmeztetés a szabályszerkesztőben.
5. **Szövegek:** nyitóoldal, ÁSZF, adatkezelési tájékoztató, DPA.
6. **Prod:**
   - a migrációk lefuttatása;
   - a sorban álló levelek átállítása, **külön jóváhagyásod után**, előtte darabszámmal;
   - env-változások (te, vagy a jóváhagyásoddal én).

**Nem törlök működő funkciót:**
- a szkennelés, az auto mód, a riport, az emlékeztető, a no-contact és a státuszváltás mind megmarad;
- csak engedélyhez kötöm őket.

**Változáslista:** minden lépés után részletes listát adok (fájlok, migrációk, viselkedés előtte és utána, tesztek).

**Becsült munka:** 1–2 nap fejlesztés + tesztelés; a szolgáltatói beállítások a te oldaladon.

## 5. Ami ebből a tervből kimarad (az auditban szerepel, külön feladat)
- A1–A3 utáni pontok:
  - B1: asszisztens-megerősítés és untrusted-jelölés;
  - B2: Reply-To;
  - B3: outreach-hozzájárulás és leiratkozás;
  - B5–B6: törlés, export, AML-megőrzés;
  - B7: biztonsági fejlécek;
  - B9: incidensszabályzat.
- A per-ügyfél marketing-hozzájárulás (`marketing_consent_at`, `marketing_opt_out`) és a leiratkozó link. Ezt a marketing-kategória után érdemes következő lépésként megcsinálni, mert a `marketing_emails` bekapcsolása valójában erre épül.
- Jogi dokumentumok: DPIA az okmányszkenneléshez, adatkezelési nyilvántartás, TIA, pilotmegállapodás.
