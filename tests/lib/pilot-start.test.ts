import { describe, expect, it } from "vitest";
import { pilotCodesDue, templatePurposeProblem } from "@/lib/outreach/pilot-start";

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
