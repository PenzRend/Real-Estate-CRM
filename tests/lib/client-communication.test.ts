import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { outreachState, type CommItem, type CommKind } from "@/lib/clients/communication";

const now = new Date("2026-12-08T12:00:00Z");
const item = (kind: CommKind, at: string, badge: string | null = null): CommItem => ({
  id: `${kind}:${at}`,
  kind,
  at,
  title: "",
  body: null,
  detail: null,
  property: null,
  ai: false,
  badge,
});
// Newest first, as the timeline is.
const timeline = (...items: CommItem[]) => [...items].sort((a, b) => b.at.localeCompare(a.at));

describe("outreach state", () => {
  it("waits for a reply when our email is the last contact", () => {
    const s = outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z"), item("email_in", "2026-12-01T09:00:00Z"), item("created", "2026-11-30T09:00:00Z")), null, now);
    expect(s.awaitingReplySince).toBe("2026-12-03T09:00:00Z");
    expect(s.lastIncomingAt).toBe("2026-12-01T09:00:00Z");
    expect(s.lastContactAt).toBe("2026-12-03T09:00:00Z");
  });

  it("an answer, a call after our email, or a contact set by hand ends the wait", () => {
    expect(outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z"), item("email_in", "2026-12-04T09:00:00Z")), null, now).awaitingReplySince).toBeNull();
    expect(outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z"), item("call", "2026-12-05T09:00:00Z")), null, now).awaitingReplySince).toBeNull();
    expect(outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z")), "2026-12-06T09:00:00Z", now).awaitingReplySince).toBeNull();
    // The same moment as the email (the send stamps it): still waiting.
    expect(outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z")), "2026-12-03T09:00:10Z", now).awaitingReplySince).toBe("2026-12-03T09:00:00Z");
  });

  it("notes, status changes and future viewings are not contact", () => {
    const s = outreachState(
      timeline(
        item("email_out", "2026-12-03T09:00:00Z"),
        item("note", "2026-12-05T09:00:00Z"),
        item("status", "2026-12-06T09:00:00Z"),
        item("viewing", "2026-12-20T09:00:00Z", "Foglalt"),
      ),
      null,
      now,
    );
    expect(s.awaitingReplySince).toBe("2026-12-03T09:00:00Z");
    expect(s.counts).toEqual({ calls: 0, emails: 1, meetings: 1, notes: 1, changes: 1 });
  });

  it("a booked viewing that has not happened yet does not count, a held one does", () => {
    const booked = outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z"), item("viewing", "2026-12-05T09:00:00Z", "Foglalt")), null, now);
    expect(booked.awaitingReplySince).toBe("2026-12-03T09:00:00Z");
    const held = outreachState(timeline(item("email_out", "2026-12-03T09:00:00Z"), item("viewing", "2026-12-05T09:00:00Z", "Megtörtént")), null, now);
    expect(held.awaitingReplySince).toBeNull();
    expect(held.lastContactAt).toBe("2026-12-05T09:00:00Z");
  });

  it("no history: nothing to wait for", () => {
    const s = outreachState([item("created", "2026-12-01T09:00:00Z")], null, now);
    expect(s).toMatchObject({ lastContactAt: null, lastIncomingAt: null, awaitingReplySince: null });
  });
});
