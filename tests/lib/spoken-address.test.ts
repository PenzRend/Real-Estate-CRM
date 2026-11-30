import { describe, expect, it } from "vitest";
import { spokenAddress } from "@/lib/assistant/address";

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
