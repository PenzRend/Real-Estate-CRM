import { describe, expect, it } from "vitest";
import { parseSnoozeAt, parseTaskEdit } from "@/lib/tasks/validation";

const TZ = "Europe/Budapest";
const CLIENT = "0b9e6a52-3f0e-4a8e-9d55-2f6a1c3b7d10";
const ok = { title: "Visszahívni Pétert", description: "", due_at: "2026-12-08T10:00", priority: "high", client_id: CLIENT, property_id: "" };

describe("parseTaskEdit", () => {
  it("reads the due time in the user's zone and empties to null", () => {
    const r = parseTaskEdit(ok, TZ);
    expect(r.ok && r.data).toEqual({
      title: "Visszahívni Pétert",
      description: null,
      due_at: "2026-12-08T09:00:00.000Z",
      priority: "high",
      client_id: CLIENT,
      property_id: null,
    });
  });

  it("allows a task without a due date", () => {
    const r = parseTaskEdit({ ...ok, due_at: "" }, TZ);
    expect(r.ok && r.data.due_at).toBeNull();
  });

  it("rejects an empty or too long title", () => {
    const empty = parseTaskEdit({ ...ok, title: "   " }, TZ);
    expect(!empty.ok && empty.errors.title).toBe("Adj címet a feladatnak.");
    const long = parseTaskEdit({ ...ok, title: "x".repeat(301) }, TZ);
    expect(!long.ok && long.errors.title).toBeTruthy();
  });

  it("rejects ids that are not UUIDs and unknown priorities", () => {
    const r = parseTaskEdit({ ...ok, property_id: "1; drop table", priority: "asap" }, TZ);
    expect(!r.ok && r.errors.property_id).toBe("Válassz a listából.");
    expect(!r.ok && r.errors.priority).toBeTruthy();
  });

  it("rejects dates that do not exist or are far off", () => {
    for (const due_at of ["2026-02-30T10:00", "2026-12-08T25:00", "1999-12-08T10:00", "holnap"]) {
      const r = parseTaskEdit({ ...ok, due_at }, TZ);
      expect(!r.ok && r.errors.due_at, due_at).toBe("Érvénytelen időpont.");
    }
  });
});

describe("parseSnoozeAt", () => {
  it("needs a real time", () => {
    expect(parseSnoozeAt("2026-12-08T10:00", TZ)).toBe("2026-12-08T09:00:00.000Z");
    expect(parseSnoozeAt("", TZ)).toBeNull();
    expect(parseSnoozeAt("2026-13-01T10:00", TZ)).toBeNull();
  });
});
