import { describe, expect, it } from "vitest";
import { aiUnits, limitReason, TOKENS_PER_UNIT, type LimitCounts } from "@/lib/ai/limits";

describe("aiUnits", () => {
  it("counts a call as one unit, more for long ones", () => {
    expect(aiUnits(null, null)).toBe(1);
    expect(aiUnits(3000, 1000)).toBe(1);
    expect(aiUnits(TOKENS_PER_UNIT, 0)).toBe(1);
    expect(aiUnits(TOKENS_PER_UNIT, 1)).toBe(2);
    expect(aiUnits(12 * 16_000, 0)).toBe(20);
  });

  it("ignores nonsense token counts", () => {
    expect(aiUnits(-50_000, undefined)).toBe(1);
  });
});

describe("limitReason", () => {
  const base: LimitCounts = { hour: 0, today: 0, month: 0, dailyLimit: 100, monthlyLimit: 1000, perHour: 60, includesThisCall: true };

  it("lets a reserved call through up to the cap itself", () => {
    expect(limitReason({ ...base, today: 100 })).toBeNull();
    expect(limitReason({ ...base, today: 101 })).toBe("day");
  });

  it("without a reservation, the call must still fit", () => {
    expect(limitReason({ ...base, today: 99, includesThisCall: false })).toBeNull();
    expect(limitReason({ ...base, today: 100, includesThisCall: false })).toBe("day");
  });

  it("checks the month first, and no monthly cap means none", () => {
    expect(limitReason({ ...base, today: 500, month: 1001 })).toBe("month");
    expect(limitReason({ ...base, monthlyLimit: null, month: 99_999 })).toBeNull();
  });

  it("checks the user's hourly burst", () => {
    expect(limitReason({ ...base, hour: 61 })).toBe("hour");
    expect(limitReason({ ...base, hour: 60 })).toBeNull();
  });
});
