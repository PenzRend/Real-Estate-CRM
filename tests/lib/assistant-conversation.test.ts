import { describe, expect, it } from "vitest";
import { CONTEXT_MESSAGES, contextTurns, conversationTitle, messageMeta, readSavedMessage } from "@/lib/assistant/conversation";

describe("conversationTitle", () => {
  it("uses the first question on one line, cut at about 60 characters", () => {
    expect(conversationTitle("  Kiket kell ma\nutánkövetnem?  ")).toBe("Kiket kell ma utánkövetnem?");
    const long = "Írj fel egy feladatot holnap tízre, hogy visszahívjam Kiss Annát a XI. kerületi lakás miatt";
    const title = conversationTitle(long);
    expect(title.length).toBeLessThanOrEqual(61);
    expect(title.endsWith("…")).toBe(true);
    expect(long.startsWith(title.slice(0, -1))).toBe(true);
    expect(conversationTitle("   ")).toBe("Beszélgetés");
  });
});

describe("contextTurns", () => {
  const pair = (i: number) => [
    { role: "user" as const, content: `kérdés ${i}` },
    { role: "assistant" as const, content: `válasz ${i}` },
  ];

  it("gives the model the last messages and the new question, starting with a question", () => {
    const earlier = Array.from({ length: 15 }, (_, i) => pair(i)).flat();
    const turns = contextTurns(earlier, "új kérdés");
    expect(turns.length).toBeLessThanOrEqual(CONTEXT_MESSAGES);
    expect(turns[0].role).toBe("user");
    expect(turns.at(-1)).toEqual({ role: "user", content: "új kérdés" });
    expect(turns.at(-2)).toEqual({ role: "assistant", content: "válasz 14" });
  });

  it("works for a fresh conversation", () => {
    expect(contextTurns([], "szia")).toEqual([{ role: "user", content: "szia" }]);
  });
});

describe("saved messages", () => {
  const source = { ref: "S1", type: "client" as const, id: "c1", label: "Kiss Anna", href: "/clients/c1" };

  it("round-trips text, cited records and voice marks", () => {
    const answer = { role: "assistant" as const, content: "Kiss Anna [S1]", sources: [source] };
    expect(readSavedMessage({ role: "assistant", content: answer.content, meta: messageMeta(answer) })).toEqual(answer);
    const spoken = { role: "user" as const, content: "hívd fel", spoken: true };
    expect(readSavedMessage({ role: "user", content: spoken.content, meta: messageMeta(spoken) })).toEqual(spoken);
  });

  it("drops links off the site and malformed rows", () => {
    const bad = { sources: [source, { ...source, ref: "S2", href: "//evil.example" }, { ...source, ref: "S3", href: "javascript:alert(1)" }] };
    expect(readSavedMessage({ role: "assistant", content: "x", meta: bad })).toEqual({ role: "assistant", content: "x", sources: [source] });
    expect(readSavedMessage({ role: "system", content: "x", meta: {} })).toBeNull();
    expect(readSavedMessage({ role: "user", content: "", meta: {} })).toBeNull();
  });

  it("never stores confirmation tokens or drafts", () => {
    const meta = messageMeta({ role: "assistant", content: "Előkészítettem.", sources: [] });
    expect(Object.keys(meta)).toEqual(["sources"]);
  });
});
