import { describe, expect, it } from "vitest";
import { checkNewDeal, dateOrderError, pastDateWarning } from "@/lib/deals/validate";

const ok = { propertyId: "p", buyerClientId: "a", sellerClientId: "b", offer: null, agreedPrice: 78_000_000, commissionPercent: 3, commissionAmount: null };

describe("checkNewDeal", () => {
  it("accepts a normal deal", () => {
    expect(checkNewDeal(ok)).toEqual({});
  });

  it("rejects the same client as buyer and seller", () => {
    expect(checkNewDeal({ ...ok, sellerClientId: "a" }).sellerClientId).toBe("A vevő és az eladó nem lehet ugyanaz az ügyfél.");
  });

  it("puts each number error on its own field", () => {
    const e = checkNewDeal({ ...ok, commissionPercent: 150, offer: NaN });
    expect(e.commissionPercent).toBe("A jutalék 0 és 100 % között lehet.");
    expect(e.offer).toBeDefined();
    expect(e.agreedPrice).toBeUndefined();
  });
});

describe("dateOrderError", () => {
  it("flags a contract before the deposit deadline, and a handover before the contract", () => {
    // The tester's case: deposit 20 Dec, contract 10 Dec, handover 1 Jan 2025.
    expect(dateOrderError({ deposit_due: "2026-12-20", contract_on: "2026-12-10" }, "contract_on")).not.toBeNull();
    expect(dateOrderError({ contract_on: "2026-12-10", handover_on: "2025-01-01" }, "handover_on")).not.toBeNull();
  });

  it("allows dates in order and ignores pairs not involving the edited field", () => {
    expect(dateOrderError({ deposit_due: "2026-12-01", contract_on: "2026-12-10", handover_on: "2027-01-15" }, "handover_on")).toBeNull();
    expect(dateOrderError({ deposit_due: "2026-12-20", contract_on: "2026-12-10", financing_deadline: "2026-11-01" }, "financing_deadline")).toBeNull();
  });
});

describe("pastDateWarning", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  it("warns about a deadline in the past (Budapest calendar day)", () => {
    expect(pastDateWarning("2025-01-01", now)).not.toBeNull();
    expect(pastDateWarning("2026-12-05", now)).toBeNull();
    expect(pastDateWarning("2026-12-20", now)).toBeNull();
  });
});
