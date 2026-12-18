// The automations that write to clients or change data without a click, and
// what the agent is told before switching one on. Off until switched on
// (automation_consents); checked on the server before every automatic action.
// Changing a description in a way that matters: raise its version, and
// everyone who agreed to the old one is asked again (the automation stops
// until they do). Pure, for the settings page, the server and tests.

import type { EmailTrigger } from "@/lib/email-auto/templates";

export const AUTOMATION_KEYS = ["ai_auto_send", "marketing_emails", "client_follow_up", "seller_weekly_report", "viewing_reminders", "auto_status_change"] as const;
export type AutomationKey = (typeof AUTOMATION_KEYS)[number];

export type AutomationKind = "operational" | "marketing" | "internal";

export type AutomationInfo = {
  title: string;
  kind: AutomationKind;
  /** What it does, to whom, how often, in whose name. */
  what: string;
  /** What the agent confirms before switching it on. */
  confirm: string;
  version: number;
};

export const AUTOMATIONS: Record<AutomationKey, AutomationInfo> = {
  ai_auto_send: {
    title: "Automatikus levelek küldése jóváhagyás nélkül",
    kind: "operational",
    what:
      "A „Magától megy” módú levélszabályaid (pl. megtekintés visszaigazolása, üzlet utáni köszönőlevél) a te postafiókodból, a te neved alatt, jóváhagyás nélkül mennek ki az ügyfélnek, a beállított késleltetéssel. A sablonban lévő AI-bekezdést az AI írja meg. Kikapcsolva ugyanezek a levelek jóváhagyásra várnak a Postafiók → Automatikus levelek listán.",
    confirm: "Értem, hogy ezek a levelek ellenőrzés nélkül, az én nevemben mennek ki, és a tartalmukért (az AI által írt részekért is) én felelek.",
    version: 1,
  },
  marketing_emails: {
    title: "Ajánló és marketing jellegű levelek automatikus küldése",
    kind: "marketing",
    what:
      "Új ingatlan a vevő keresésére, árcsökkenés, „régen beszéltünk” utánkövetés és ajánláskérés: ha az ilyen szabályod „Magától megy” módban van, a levél jóváhagyás nélkül megy ki, hirdetésenként akár 50 ügyfélnek. Kikapcsolva jóváhagyásra várnak.",
    confirm:
      "Értem, hogy ezek marketing jellegű levelek: csak olyan ügyfeleimnek küldöm, akik ehhez kifejezetten hozzájárultak, és a leiratkozási kéréseket teljesítem.",
    version: 1,
  },
  client_follow_up: {
    title: "Automatikus ügyfélkövetés",
    kind: "marketing",
    what:
      "Naponta megkeresi azokat az ügyfeleidet, akikkel a „régen beszéltünk” szabályban megadott ideje nem volt kapcsolat, és mindegyiknek elkészíti a követő levelet. Alapból jóváhagyásra vár; jóváhagyás nélkül csak akkor megy ki, ha a marketing jellegű levelek automatikus küldését is bekapcsoltad, és a szabály „Magától megy” módban van.",
    confirm: "Értem, hogy a rendszer magától választja ki, kinek készül követő levél, és ezek az ügyfeleim nevében érkező megkeresések.",
    version: 1,
  },
  seller_weekly_report: {
    title: "Heti eladói riport",
    kind: "operational",
    what:
      "Hétfőnként a te postafiókodból e-mailt küld a hirdetés tulajdonosának a heti érdeklődésről és a megtekintésekről, azoknál a hirdetéseknél, amelyeknél a heti riportot bekapcsoltad. Jóváhagyás nélkül megy ki.",
    confirm: "Értem, hogy a riport hetente, jóváhagyás nélkül megy ki az eladóknak az én nevemben.",
    version: 1,
  },
  viewing_reminders: {
    title: "Automatikus megtekintési emlékeztető",
    kind: "operational",
    what:
      "A megtekintés előtti napon a te postafiókodból e-mailt küld az ügyfélnek az időponttal, a címmel és egy „Ott leszek / Nem tudok jönni” linkkel, azoknál a megtekintéseknél, amelyeknél az emlékeztető be van kapcsolva. Jóváhagyás nélkül megy ki.",
    confirm: "Értem, hogy az emlékeztető jóváhagyás nélkül megy ki az ügyfélnek az én nevemben.",
    version: 1,
  },
  auto_status_change: {
    title: "Automatikus státuszváltás",
    kind: "internal",
    what:
      "Ha üzletet indítasz egy vevővel, az ügyfél státusza magától „Tárgyalás” lesz; ha az üzlet megnyerve zárul, „Ügyfél lett”. Kikapcsolva a státusz nem változik magától; az ügyfél lapján te állítod át, amikor jónak látod.",
    confirm: "Értem, hogy az ügyfél státusza az üzletek alapján magától változik.",
    version: 1,
  },
};

export const kindLabels: Record<AutomationKind, string> = { operational: "Operatív", marketing: "Marketing", internal: "Belső" };

/**
 * Which email rules are marketing-like: offers and follow-ups the client did
 * not ask for. The rest (viewing, deal) belong to a service the client is using.
 */
export const MARKETING_TRIGGERS: readonly EmailTrigger[] = ["listing_match", "price_drop", "no_contact"];

/** `text`: the rule's name and body (a thank-you after a won deal that asks for referrals is marketing too). */
export function emailCategory(trigger: EmailTrigger, text = ""): "operational" | "marketing" {
  if (MARKETING_TRIGGERS.includes(trigger)) return "marketing";
  if (trigger === "deal_won" && /ajánl/i.test(text)) return "marketing";
  return "operational";
}

/** The permission an automatically sent rule needs (besides being in "auto" mode). */
export function autoSendKey(trigger: EmailTrigger, text = ""): AutomationKey {
  return emailCategory(trigger, text) === "marketing" ? "marketing_emails" : "ai_auto_send";
}

export type ConsentRow = { key: string; enabled: boolean; notice_version: number };

/** On only if switched on for the description as it is now. */
export function consentGiven(rows: ConsentRow[], key: AutomationKey): boolean {
  const row = rows.find((r) => r.key === key);
  return !!row && row.enabled && row.notice_version === AUTOMATIONS[key].version;
}
