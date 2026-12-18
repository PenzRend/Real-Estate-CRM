import { describe, expect, it } from "vitest";
import { pilotReceivedEmail } from "@/lib/outreach/pilot-received";
import { pilotCodesDue, templatePurposeProblem } from "@/lib/outreach/pilot-start";
import { PILOT_ACKS, PILOT_TERMS_VERSION } from "@/lib/outreach/pilot-terms";

describe("pilotCodesDue", () => {
  const start = "2027-01-15T09:00:00.000Z"; // 10:00 in Budapest

  it("waits until the start moment", () => {
    expect(pilotCodesDue(start, new Date("2027-01-15T08:59:00Z"))).toBe(false);
    expect(pilotCodesDue(start, new Date("2027-01-15T09:00:00Z"))).toBe(true);
    expect(pilotCodesDue(start, new Date("2027-01-20T06:00:00Z"))).toBe(true);
  });

  it("never sends by itself without a start date", () => {
    expect(pilotCodesDue(null, new Date("2030-01-01T00:00:00Z"))).toBe(false);
    expect(pilotCodesDue("not a date", new Date())).toBe(false);
  });
});

describe("templatePurposeProblem", () => {
  it("keeps the code out of the selection email", () => {
    expect(templatePurposeProblem("pilot_selected", "Bekerültél!", "Szia {{keresztnev}}! Január 15-én indulunk.")).toBeNull();
    expect(templatePurposeProblem("pilot_selected", "Bekerültél!", "A kódod: {{kod}}")).not.toBeNull();
    expect(templatePurposeProblem("pilot_selected", "Bekerültél!", "Regisztrálj: {{link}}")).not.toBeNull();
  });

  it("requires the code in the start-day invite", () => {
    expect(templatePurposeProblem("pilot_accept", "Indul a pilot", "A kódod: {{kod}}, link: {{link}}")).toBeNull();
    expect(templatePurposeProblem("pilot_accept", "Indul a pilot", "Hamarosan jelentkezem.")).not.toBeNull();
  });

  it("leaves other templates alone", () => {
    expect(templatePurposeProblem(null, "Szia", "A kódod: {{kod}}")).toBeNull();
    expect(templatePurposeProblem("pilot_decline", "Sajnos", "Betelt.")).toBeNull();
  });
});

describe("pilot application confirmation", () => {
  const applicant = { fullName: "Kovács Anna", agency: null, city: null };
  const ctx = { origin: "https://www.flavio.hu", acceptedAt: new Date("2026-12-18T09:00:00Z") };

  it("uses the built-in text without a template, with the acknowledgments copied", () => {
    const m = pilotReceivedEmail(null, applicant, ctx);
    expect(m.usedTemplate).toBe(false);
    expect(m.text).toContain("Szia Anna!");
    expect(m.text).toContain("https://www.flavio.hu/bemutato");
    for (const a of PILOT_ACKS) expect(m.text).toContain(a.text);
    expect(m.text).toContain(PILOT_TERMS_VERSION);
    expect(m.text).not.toMatch(/\{\{/);
  });

  it("uses the admin's template, and falls back when a field would stay empty", () => {
    expect(pilotReceivedEmail({ subject: "Szia {{keresztnev}}", body: "Megvan." }, applicant, ctx)).toMatchObject({ subject: "Szia Anna", usedTemplate: true });
    expect(pilotReceivedEmail({ subject: "x", body: "{{iroda}}" }, applicant, ctx).usedTemplate).toBe(false);
  });

  it("refuses a code in the confirmation template", () => {
    expect(templatePurposeProblem("pilot_received", "x", "{{kod}}")).toMatch(/nem lehet meghívókód/);
    expect(templatePurposeProblem("pilot_received", "x", "{{bemutato}}")).toBeNull();
  });
});
