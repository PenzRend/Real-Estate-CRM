import { describe, expect, it } from "vitest";
import { mergeAppend, mergeErrorMessage, mergeFill, mergePreview, mergeUnion, type MergeClient } from "@/lib/clients/merge";

const base: MergeClient = {
  id: "k",
  full_name: "Kiss Anna",
  email: null,
  phone: null,
  client_type: "buyer",
  status: "active",
  notes: null,
  budget_min: null,
  budget_max: null,
  preferred_locations: [],
  preferred_property_types: [],
  min_rooms: null,
  min_bedrooms: null,
  min_area_sqm: null,
  max_area_sqm: null,
  preferred_condition: null,
  desired_move_date: null,
  other_requirements: null,
  lead_source: null,
  last_contacted_at: null,
  next_follow_up_at: null,
  archived_at: null,
};

describe("merge rules", () => {
  it("keeps the kept value unless it is empty", () => {
    expect(mergeFill("a@x.hu", "b@x.hu")).toEqual({ value: "a@x.hu", from: "keep" });
    expect(mergeFill("  ", "b@x.hu")).toEqual({ value: "b@x.hu", from: "drop" });
    expect(mergeFill(null, null)).toEqual({ value: null, from: "keep" });
  });

  it("appends free text unless it adds nothing", () => {
    expect(mergeAppend("Első", "Második")).toEqual({ value: "Első\n\nMásodik", from: "both" });
    expect(mergeAppend("Első és Második", " Második ")).toEqual({ value: "Első és Második", from: "keep" });
    expect(mergeAppend(null, "Második")).toEqual({ value: "Második", from: "drop" });
    expect(mergeAppend("Első", "")).toEqual({ value: "Első", from: "keep" });
  });

  it("unions lists in order without repeats", () => {
    expect(mergeUnion(["XI.", "XII."], ["XII.", "Budaörs", "Budaörs"])).toEqual({ value: ["XI.", "XII.", "Budaörs"], from: "both" });
    expect(mergeUnion([], ["XI."])).toEqual({ value: ["XI."], from: "drop" });
    expect(mergeUnion(["XI."], ["XI."])).toEqual({ value: ["XI."], from: "keep" });
  });
});

describe("mergePreview", () => {
  it("shows where each value comes from and leaves out empty fields", () => {
    const keep = { ...base, phone: "+36 30 111 2222", notes: "Gyors döntés.", preferred_locations: ["XI."] };
    const drop = { ...base, id: "d", full_name: "Kiss A.", phone: "+36 20 999 8888", email: "anna@example.test", notes: "Kutyája van.", preferred_locations: ["XI.", "XII."] };
    const fields = Object.fromEntries(mergePreview(keep, drop).map((f) => [f.label, f]));
    expect(fields["Név"]).toMatchObject({ value: "Kiss Anna", from: "keep" });
    expect(fields["Telefon"]).toMatchObject({ value: "+36 30 111 2222", from: "keep" });
    expect(fields["E-mail"]).toMatchObject({ value: "anna@example.test", from: "drop" });
    expect(fields["Keresett környék"]).toMatchObject({ value: "XI., XII.", from: "both" });
    expect(fields["Megjegyzés"]).toMatchObject({ value: "Gyors döntés.\n\nKutyája van.", from: "both" });
    expect(fields["Keret"]).toBeUndefined();
  });

  it("takes a budget range whole from one record", () => {
    const keep = { ...base, budget_min: 50_000_000, budget_max: null };
    const drop = { ...base, id: "d", budget_min: 30_000_000, budget_max: 40_000_000 };
    const keepBudget = mergePreview(keep, drop).find((f) => f.label === "Keret");
    expect(keepBudget).toMatchObject({ value: "min. 50 M Ft", from: "keep" });
    const filled = mergePreview(base, drop).find((f) => f.label === "Keret");
    expect(filled).toMatchObject({ value: "30 M Ft – 40 M Ft", from: "drop" });
  });

  it("uses the earlier follow-up", () => {
    const keep = { ...base, next_follow_up_at: "2026-12-20T09:00:00Z" };
    const drop = { ...base, id: "d", next_follow_up_at: "2026-12-10T09:00:00Z" };
    expect(mergePreview(keep, drop).find((f) => f.label === "Következő utánkövetés")?.from).toBe("drop");
  });
});

describe("mergeErrorMessage", () => {
  it("maps the database's codes to Hungarian", () => {
    expect(mergeErrorMessage("merge_same_deal_party")).toMatch(/vevő/);
    expect(mergeErrorMessage("merge_not_allowed")).toMatch(/tulajdonos/);
    expect(mergeErrorMessage("merge_both_identified")).toMatch(/azonosítás/);
    expect(mergeErrorMessage("client_not_found")).toMatch(/nem található/);
    expect(mergeErrorMessage("x", "PGRST202")).toMatch(/adatbázisban/);
    expect(mergeErrorMessage("boom")).toMatch(/nem sikerült/);
  });
});
