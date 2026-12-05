import { describe, expect, it } from "vitest";
import { eventsInRange, icsBudget } from "@/lib/calendar/ics-import";

const calendar = (events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//EN", ...events, "END:VCALENDAR"].join("\r\n");

const daily = (uid: string) =>
  ["BEGIN:VEVENT", `UID:${uid}`, "DTSTAMP:20260101T000000Z", "DTSTART:20260101T080000Z", "DTEND:20260101T090000Z", "RRULE:FREQ=DAILY", `SUMMARY:${uid}`, "END:VEVENT"].join("\r\n");

const single = (uid: string, day: string) =>
  ["BEGIN:VEVENT", `UID:${uid}`, "DTSTAMP:20260101T000000Z", `DTSTART:${day}T080000Z`, `DTEND:${day}T090000Z`, `SUMMARY:${uid}`, "END:VEVENT"].join("\r\n");

const from = new Date("2026-01-01T00:00:00Z");
const to = new Date("2026-02-01T00:00:00Z");

describe("ics recurrence budget", () => {
  it("expands repeating events normally within the default budget", () => {
    expect(eventsInRange(calendar([daily("a")]), from, to)).toHaveLength(31);
  });

  it("stops expanding once the feed's budget is spent, across all events", () => {
    const budget = { occurrences: 40, vevents: 100 };
    const events = eventsInRange(calendar([daily("a"), daily("b"), daily("c")]), from, to, budget);
    expect(events.length).toBeLessThanOrEqual(40);
    expect(budget.occurrences).toBe(0);
  });

  it("shares one budget between the documents of a calendar", () => {
    const budget = { occurrences: 10, vevents: 100 };
    const first = eventsInRange(calendar([daily("a")]), from, to, budget);
    const second = eventsInRange(calendar([daily("b")]), from, to, budget);
    expect(first.length + second.length).toBeLessThanOrEqual(10);
    expect(second).toHaveLength(0);
  });

  it("reads at most the capped number of events", () => {
    const budget = { ...icsBudget(), vevents: 2 };
    const events = eventsInRange(calendar([single("a", "20260105"), single("b", "20260106"), single("c", "20260107")]), from, to, budget);
    expect(events.map((e) => e.uid)).toEqual(["a", "b"]);
  });
});
