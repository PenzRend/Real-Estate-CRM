import { describe, expect, it } from "vitest";
import { spokenAddress, withListingLink } from "@/lib/assistant/address";

describe("spokenAddress", () => {
  it("keeps a valid address and joins a spoken one", () => {
    expect(spokenAddress("anna@example.hu")).toBe("anna@example.hu");
    expect(spokenAddress("kiss anna kukac gmail pont com")).toBe("kissanna@gmail.com");
    expect(spokenAddress("Kovacs.Peter kukac teszt pont hu")).toBe("kovacs.peter@teszt.hu");
  });
  it("leaves anything else as said, for the agent to fix", () => {
    expect(spokenAddress("anna gmail")).toBe("anna gmail");
    expect(spokenAddress(undefined)).toBe("");
  });
});

describe("withListingLink", () => {
  const url = "https://flavio.hu/l/abc123";
  it("replaces the placeholder the AI wrote", () => {
    expect(withListingLink("Itt láthatja: [link]\n\nÜdvözlettel,\nGéza", url)).toBe(`Itt láthatja: ${url}\n\nÜdvözlettel,\nGéza`);
    expect(withListingLink("Részletek: {Link}", url)).toBe(`Részletek: ${url}`);
  });
  it("puts it before the sign-off when there is no placeholder", () => {
    const r = withListingLink("Tisztelt András!\n\nTaláltam egy lakást.\n\nÜdvözlettel,\nOrosz Géza", url);
    expect(r).toBe(`Tisztelt András!\n\nTaláltam egy lakást.\n\nAz ingatlan részletei és fotói itt láthatók:\n${url}\n\nÜdvözlettel,\nOrosz Géza`);
  });
  it("appends it without a sign-off, and leaves a body that has it alone", () => {
    expect(withListingLink("Szia!", url)).toBe(`Szia!\n\nAz ingatlan részletei és fotói itt láthatók:\n${url}`);
    expect(withListingLink(`Link: ${url}`, url)).toBe(`Link: ${url}`);
  });
});
