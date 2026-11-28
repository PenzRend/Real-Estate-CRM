import { describe, expect, it } from "vitest";
import { addPeriod, cardOf, chargeAmount, outcomeOf, paidPeriod, renewalDue, startRequest } from "@/lib/billing/barion-model";

describe("chargeAmount", () => {
  it("charges the period's price for each seat", () => {
    expect(chargeAmount({ month: 9900, year: 99000 }, "month", 3)).toBe(29700);
    expect(chargeAmount({ month: 9900, year: 99000 }, "year", 1)).toBe(99000);
    expect(chargeAmount({ month: 9900, year: 99000 }, "month", 0)).toBe(9900);
  });
});

describe("addPeriod and paidPeriod", () => {
  it("adds a month on the same day, or the month's last", () => {
    expect(addPeriod(new Date("2026-01-31T10:00:00Z"), "month").toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(addPeriod(new Date("2026-11-15T10:00:00Z"), "month").toISOString()).toBe("2026-12-15T10:00:00.000Z");
    expect(addPeriod(new Date("2028-02-29T10:00:00Z"), "year").toISOString()).toBe("2029-02-28T10:00:00.000Z");
  });
  it("continues a running period, and starts from now after one ended", () => {
    const now = new Date("2026-11-28T09:00:00Z");
    expect(paidPeriod("2026-12-05T09:00:00Z", now, "month")).toEqual({ start: "2026-12-05T09:00:00.000Z", end: "2027-01-05T09:00:00.000Z" });
    expect(paidPeriod("2026-11-01T09:00:00Z", now, "month")).toEqual({ start: "2026-11-28T09:00:00.000Z", end: "2026-12-28T09:00:00.000Z" });
    expect(paidPeriod(null, now, "year").end).toBe("2027-11-28T09:00:00.000Z");
  });
});

describe("outcomeOf", () => {
  it("reads Barion's statuses", () => {
    expect(outcomeOf("Succeeded")).toBe("succeeded");
    expect(["Failed", "Canceled", "Expired"].map(outcomeOf)).toEqual(["failed", "failed", "failed"]);
    expect(["Prepared", "Started", "InProgress", "Waiting"].map(outcomeOf)).toEqual(["pending", "pending", "pending", "pending"]);
  });
});

describe("cardOf", () => {
  it("shows the last four digits and the expiry", () => {
    expect(cardOf({ PaymentId: "p", Status: "Succeeded", FundingInformation: { BankCard: { MaskedPan: "************1234", ValidThruYear: "2028", ValidThruMonth: "5" } } })).toEqual({
      mask: "**** 1234",
      validThru: "2028/05",
    });
    expect(cardOf({ PaymentId: "p", Status: "Succeeded" })).toEqual({ mask: null, validThru: null });
  });
});

describe("startRequest", () => {
  const base = {
    posKey: "pos",
    payee: "shop@example.com",
    attemptId: "a1b2c3d4-0000-0000-0000-000000000000",
    recurrenceId: "r-1",
    interval: "month" as const,
    seats: 2,
    unitPrice: 9900,
    planName: "Flavio",
    billing: { name: "Teszt Kft.", email: "teszt@example.com", zip: "1111", city: "Budapest", street: "Fő utca 1.", taxId: null },
    redirectUrl: "https://flavio.hu/billing/visszateres",
    callbackUrl: "https://flavio.hu/api/barion/callback",
    now: new Date("2026-11-28T09:00:00Z"),
  };
  it("saves the card on the first payment", () => {
    const r = startRequest({ ...base, first: true });
    expect(r).toMatchObject({ InitiateRecurrence: true, RecurrenceId: "r-1", RecurrenceType: "RecurringPayment", Currency: "HUF", Locale: "hu-HU", PaymentType: "Immediate" });
    expect(r.Transactions[0]).toMatchObject({ Payee: "shop@example.com", Total: 19800, Items: [{ Quantity: 2, UnitPrice: 9900, ItemTotal: 19800 }] });
    expect(r).toHaveProperty("PurchaseInformation.RecurringFrequency", "30");
    expect(r).not.toHaveProperty("TraceId");
  });
  it("charges the saved card later with its trace", () => {
    const r = startRequest({ ...base, first: false, traceId: "trace-1" });
    expect(r).toMatchObject({ InitiateRecurrence: false, RecurrenceId: "r-1", TraceId: "trace-1" });
    expect(r).not.toHaveProperty("PurchaseInformation");
  });
});

describe("renewalDue", () => {
  const now = new Date("2026-11-28T06:00:00Z");
  const o = { status: "active", recurrenceId: "r", periodEnd: "2026-11-28T10:00:00Z", cancelAtPeriodEnd: false, failures: 0, lastChargeAt: null };
  it("charges a card whose period ends today", () => {
    expect(renewalDue(o, now)).toBe(true);
    expect(renewalDue({ ...o, periodEnd: "2026-11-30T10:00:00Z" }, now)).toBe(false);
  });
  it("skips a cancelled one, one without a card, and stops after four failures", () => {
    expect(renewalDue({ ...o, cancelAtPeriodEnd: true }, now)).toBe(false);
    expect(renewalDue({ ...o, recurrenceId: null }, now)).toBe(false);
    expect(renewalDue({ ...o, status: "past_due", failures: 4 }, now)).toBe(false);
  });
  it("tries a failed card again a day later, not the same day", () => {
    expect(renewalDue({ ...o, status: "past_due", failures: 1, lastChargeAt: "2026-11-27T06:00:00Z" }, now)).toBe(true);
    expect(renewalDue({ ...o, status: "past_due", failures: 1, lastChargeAt: "2026-11-28T01:00:00Z" }, now)).toBe(false);
  });
});
