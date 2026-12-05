import { describe, expect, it } from "vitest";
import { blockedMessage, chunk, filesByBucket, planAccountDeletion } from "@/lib/account/deletion";
import { hasPasswordLogin } from "@/lib/account/password";

describe("planAccountDeletion", () => {
  it("deletes solo workspaces, leaves shared ones and blocks owned teams", () => {
    const plan = planAccountDeletion([
      { organizationId: "a", name: "Saját", role: "owner", memberCount: 1 },
      { organizationId: "b", name: "Iroda", role: "member", memberCount: 4 },
      { organizationId: "c", name: "Csapat", role: "owner", memberCount: 2 },
      { organizationId: "d", name: "Régi", role: "admin", memberCount: 1 },
    ]);
    expect(plan).toEqual({ blocked: ["Csapat"], deleteWorkspaces: ["a", "d"], leaveWorkspaces: ["b"] });
  });

  it("names the blocking workspaces", () => {
    expect(blockedMessage(["Csapat", "Iroda"])).toContain("„Csapat”, „Iroda”");
  });
});

describe("chunk", () => {
  it("splits into parts of the given size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

describe("filesByBucket", () => {
  it("groups valid entries and skips the rest", () => {
    const m = filesByBucket([
      { bucket: "documents", name: "org/a.pdf" },
      { bucket: "documents", name: "org/b.pdf" },
      { bucket: "avatars", name: "user/me.png" },
      { bucket: "avatars" },
      null,
    ]);
    expect(Object.fromEntries(m)).toEqual({ documents: ["org/a.pdf", "org/b.pdf"], avatars: ["user/me.png"] });
    expect(filesByBucket(null).size).toBe(0);
  });
});

describe("hasPasswordLogin", () => {
  it("is false for Google-only accounts", () => {
    expect(hasPasswordLogin({ provider: "google", providers: ["google"] })).toBe(false);
  });
  it("is true with an email identity or when unknown", () => {
    expect(hasPasswordLogin({ providers: ["google", "email"] })).toBe(true);
    expect(hasPasswordLogin({ provider: "email" })).toBe(true);
    expect(hasPasswordLogin(undefined)).toBe(true);
  });
});
