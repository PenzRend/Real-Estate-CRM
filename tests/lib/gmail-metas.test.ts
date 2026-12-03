import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/db", () => ({ db: vi.fn() }));

import { GmailError } from "@/lib/mail/google";
import { gmailMetas } from "@/lib/mail/sync";

const message = (id: string) => ({
  id,
  threadId: `t-${id}`,
  internalDate: "1700000000000",
  snippet: "Szia",
  payload: { headers: [{ name: "From", value: "Kiss Anna <anna@example.test>" }, { name: "Subject", value: `Tárgy ${id}` }] },
});

/** A fake Gmail that counts how many requests are open at once. */
function fakeGmail(answer: (id: string, attempt: number) => { status: number; headers?: Record<string, string> }) {
  let open = 0;
  let peak = 0;
  const attempts = new Map<string, number>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const id = decodeURIComponent(url.split("/messages/")[1].split("?")[0]);
      const n = attempts.get(id) ?? 0;
      attempts.set(id, n + 1);
      open++;
      peak = Math.max(peak, open);
      await new Promise((r) => setTimeout(r, 5));
      open--;
      const a = answer(id, n);
      return new Response(a.status === 200 ? JSON.stringify(message(id)) : "{}", { status: a.status, headers: a.headers });
    }),
  );
  return { peak: () => peak, attempts };
}

afterEach(() => vi.unstubAllGlobals());

describe("gmailMetas", () => {
  it("asks at most five at a time and keeps the order", async () => {
    const g = fakeGmail(() => ({ status: 200 }));
    const ids = Array.from({ length: 25 }, (_, i) => `m${i}`);
    const metas = await gmailMetas("token", ids);
    expect(metas.map((m) => m.id)).toEqual(ids);
    expect(metas[0]).toMatchObject({ from: { email: "anna@example.test" }, subject: "Tárgy m0", threadId: "t-m0" });
    expect(g.peak()).toBeLessThanOrEqual(5);
  });

  it("retries when Gmail is busy, and leaves out a message deleted meanwhile", async () => {
    const g = fakeGmail((id, attempt) => (id === "busy" && attempt === 0 ? { status: 429, headers: { "retry-after": "0" } } : id === "gone" ? { status: 404 } : { status: 200 }));
    const metas = await gmailMetas("token", ["a", "busy", "gone", "b"]);
    expect(metas.map((m) => m.id)).toEqual(["a", "busy", "b"]);
    expect(g.attempts.get("busy")).toBe(2);
  });

  it("gives up with the status when Gmail keeps refusing", async () => {
    fakeGmail((id) => (id === "x" ? { status: 403 } : { status: 200 }));
    await expect(gmailMetas("token", ["a", "x"])).rejects.toMatchObject({ status: 403 });
    await expect(gmailMetas("token", ["x"])).rejects.toBeInstanceOf(GmailError);
  });
});
