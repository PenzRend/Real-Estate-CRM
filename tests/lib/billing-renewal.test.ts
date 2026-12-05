import { describe, expect, it } from "vitest";
import { ORPHAN_ATTEMPT_MS, pendingRenewalAction } from "@/lib/billing/barion-model";

describe("pendingRenewalAction", () => {
  const now = new Date("2026-12-05T07:00:00Z");

  it("asks Barion again about a payment it knows", () => {
    expect(pendingRenewalAction({ paymentId: "p1", createdAt: "2026-12-04T07:00:00Z" }, now)).toBe("check");
  });

  it("waits a day for a charge that never got a PaymentId, then gives it up", () => {
    expect(pendingRenewalAction({ paymentId: null, createdAt: new Date(now.getTime() - ORPHAN_ATTEMPT_MS + 60_000).toISOString() }, now)).toBe("wait");
    expect(pendingRenewalAction({ paymentId: null, createdAt: new Date(now.getTime() - ORPHAN_ATTEMPT_MS).toISOString() }, now)).toBe("fail");
  });
});
