import { describe, expect, it } from "vitest";
import { fieldValues, firstName, parseProspectLines, renderTemplate, usedFields } from "@/lib/outreach/template";

const origin = "https://www.flavio.hu";
const anna = { fullName: "Kovács Anna", agency: "Duna Ingatlan", city: "Budapest", personalNote: "Láttam a budai hirdetéseidet" };

describe("outreach templates", () => {
  it("takes the given name from a Hungarian name", () => {
    expect(firstName("Kovács Anna")).toBe("Anna");
    expect(firstName("dr. Nagy Péter")).toBe("Péter");
    expect(firstName("  Szabó  ")).toBe("Szabó");
  });

  it("fills every field, the code and the links", () => {
    const r = renderTemplate(
      { subject: "Szia {{keresztnev}}!", body: "{{szemelyes}} ({{iroda}}, {{varos}}). Kód: {{kod}} – {{link}} – {{bemutato}}" },
      fieldValues(anna, { code: "ABCD-2345", origin }),
    );
    expect(r.missing).toEqual([]);
    expect(r.subject).toBe("Szia Anna!");
    expect(r.body).toBe(
      "Láttam a budai hirdetéseidet (Duna Ingatlan, Budapest). Kód: ABCD-2345 – https://www.flavio.hu/signup?code=ABCD-2345 – https://www.flavio.hu/bemutato",
    );
  });

  it("reports empty and unknown fields and leaves them in place", () => {
    const r = renderTemplate({ subject: "Hi", body: "{{ szemelyes }} {{valami}}" }, fieldValues({ ...anna, personalNote: null }, { code: null, origin }));
    expect(r.missing.sort()).toEqual(["szemelyes", "valami"]);
    expect(r.body).toBe("{{ szemelyes }} {{valami}}");
  });

  it("knows when a code is needed", () => {
    expect(usedFields("Szia {{keresztnev}}", "Kód: {{KOD}}")).toEqual(["keresztnev", "kod"]);
    expect(usedFields("nincs mező")).toEqual([]);
  });

  it("reads pasted lists in any separator and order", () => {
    const { rows, errors } = parseProspectLines(
      [
        "Kovács Anna; ANNA@iroda.hu; Duna Ingatlan; Budapest; Láttam a hirdetéseidet; és a blogodat",
        "Nagy Péter\tpeter@pelda.hu",
        "csak@email.hu",
        "Név e-mail nélkül; Iroda",
        "Duplán; anna@iroda.hu",
        "",
      ].join("\n"),
    );
    expect(rows).toEqual([
      { fullName: "Kovács Anna", email: "anna@iroda.hu", agency: "Duna Ingatlan", city: "Budapest", personalNote: "Láttam a hirdetéseidet; és a blogodat" },
      { fullName: "Nagy Péter", email: "peter@pelda.hu", agency: null, city: null, personalNote: null },
    ]);
    expect(errors).toHaveLength(3);
  });
});
