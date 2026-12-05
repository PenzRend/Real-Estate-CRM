import { describe, expect, it } from "vitest";
import { isSnoozeChoice, snoozeDue } from "@/lib/tasks/snooze";

const TZ = "Europe/Budapest";
// Thursday 12 November 2026, 10:00 Budapest.
const thursday = new Date("2026-11-12T09:00:00Z");

describe("snoozeDue", () => {
  it("moves a task without a time to 09:00 on the chosen day", () => {
    expect(snoozeDue("tomorrow", thursday, null, TZ)).toBe("2026-11-13T08:00:00.000Z");
  });

  it("keeps the task's own time of day, counted from today, not from the old date", () => {
    // Overdue since Tuesday 14:30.
    expect(snoozeDue("in_3_days", thursday, "2026-11-10T13:30:00Z", TZ)).toBe("2026-11-15T13:30:00.000Z");
  });

  it("next week is next Monday, also when today is Monday or Sunday", () => {
    expect(snoozeDue("next_week", thursday, null, TZ)).toBe("2026-11-16T08:00:00.000Z");
    expect(snoozeDue("next_week", new Date("2026-11-16T09:00:00Z"), null, TZ)).toBe("2026-11-23T08:00:00.000Z");
    expect(snoozeDue("next_week", new Date("2026-11-15T09:00:00Z"), null, TZ)).toBe("2026-11-16T08:00:00.000Z");
  });

  it("uses the Budapest day after midnight, and the right offset across the clock change", () => {
    // 00:30 on Friday in Budapest is still Thursday in UTC.
    expect(snoozeDue("tomorrow", new Date("2026-11-12T23:30:00Z"), null, TZ)).toBe("2026-11-14T08:00:00.000Z");
    // Saturday 24 October (summer time) → Sunday 25 October (winter time).
    expect(snoozeDue("tomorrow", new Date("2026-10-24T10:00:00Z"), null, TZ)).toBe("2026-10-25T08:00:00.000Z");
  });
});

describe("isSnoozeChoice", () => {
  it("accepts the quick choices only", () => {
    expect(isSnoozeChoice("tomorrow")).toBe(true);
    expect(isSnoozeChoice("2026-12-08T10:00")).toBe(false);
    expect(isSnoozeChoice(undefined)).toBe(false);
  });
});
