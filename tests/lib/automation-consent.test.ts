import { describe, expect, it } from "vitest";
import { AUTOMATIONS, AUTOMATION_KEYS, autoSendKey, consentGiven, emailCategory } from "@/lib/automation/consent-model";

describe("consentGiven", () => {
  it("is off without a row: everyone, existing users included, starts with everything off", () => {
    expect(AUTOMATION_KEYS.some((k) => consentGiven([], k))).toBe(false);
  });

  it("is on only when switched on for the description as it is now", () => {
    const v = AUTOMATIONS.viewing_reminders.version;
    expect(consentGiven([{ key: "viewing_reminders", enabled: true, notice_version: v }], "viewing_reminders")).toBe(true);
    expect(consentGiven([{ key: "viewing_reminders", enabled: false, notice_version: v }], "viewing_reminders")).toBe(false);
    // Agreed to an older description: asked again, off until then.
    expect(consentGiven([{ key: "viewing_reminders", enabled: true, notice_version: v - 1 }], "viewing_reminders")).toBe(false);
  });

  it("does not let one automation's permission switch on another", () => {
    const rows = [{ key: "ai_auto_send", enabled: true, notice_version: AUTOMATIONS.ai_auto_send.version }];
    expect(consentGiven(rows, "ai_auto_send")).toBe(true);
    expect(consentGiven(rows, "marketing_emails")).toBe(false);
    expect(consentGiven(rows, "auto_status_change")).toBe(false);
  });
});

describe("emailCategory", () => {
  it("keeps marketing-like rules apart from service messages", () => {
    expect(emailCategory("listing_match")).toBe("marketing");
    expect(emailCategory("price_drop")).toBe("marketing");
    expect(emailCategory("no_contact")).toBe("marketing");
    expect(emailCategory("viewing_booked")).toBe("operational");
    expect(emailCategory("viewing_completed")).toBe("operational");
    expect(emailCategory("deal_won", "Gratuláció\nKöszönöm a bizalmat!")).toBe("operational");
    expect(emailCategory("deal_won", "Gratuláció\nsokat segítene egy rövid ajánlás ismerőseinek")).toBe("marketing");
  });

  it("needs the marketing permission for marketing rules, the general one for the rest", () => {
    expect(autoSendKey("price_drop")).toBe("marketing_emails");
    expect(autoSendKey("viewing_booked")).toBe("ai_auto_send");
  });
});

describe("AUTOMATIONS", () => {
  it("describes every automation and what the agent confirms", () => {
    for (const k of AUTOMATION_KEYS) {
      expect(AUTOMATIONS[k].what.length).toBeGreaterThan(40);
      expect(AUTOMATIONS[k].confirm.length).toBeGreaterThan(20);
      expect(AUTOMATIONS[k].version).toBeGreaterThan(0);
    }
  });
});
