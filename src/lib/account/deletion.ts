// Rules for deleting one's own account, shared by the settings page and the
// action. The database (delete_own_account) enforces the same.

export type AccountMembership = {
  organizationId: string;
  name: string;
  role: "owner" | "admin" | "member";
  /** Everyone in the workspace, the user included. */
  memberCount: number;
};

export type DeletionPlan = {
  /** Workspaces the user owns together with others: deletion waits until they are alone. */
  blocked: string[];
  /** Workspaces where the user is the only member: deleted with all their data. */
  deleteWorkspaces: string[];
  /** Shared workspaces the user only leaves. */
  leaveWorkspaces: string[];
};

export function planAccountDeletion(memberships: AccountMembership[]): DeletionPlan {
  const plan: DeletionPlan = { blocked: [], deleteWorkspaces: [], leaveWorkspaces: [] };
  for (const m of memberships) {
    if (m.memberCount <= 1) plan.deleteWorkspaces.push(m.organizationId);
    else if (m.role === "owner") plan.blocked.push(m.name);
    else plan.leaveWorkspaces.push(m.organizationId);
  }
  return plan;
}

export function blockedMessage(names: string[]) {
  const list = names.map((n) => `„${n}”`).join(", ");
  return `Te vagy a(z) ${list} munkaterület tulajdonosa, és vannak benne más tagok is. Előbb távolítsd el őket a Csapat résznél, aztán törölheted a fiókodat.`;
}

/** Splits a list for APIs that take a limited number of items per call. */
export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Storage files grouped by bucket, from delete_own_account's result. */
export function filesByBucket(files: unknown): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!Array.isArray(files)) return out;
  for (const f of files) {
    const bucket = (f as { bucket?: unknown })?.bucket;
    const name = (f as { name?: unknown })?.name;
    if (typeof bucket !== "string" || typeof name !== "string" || !name) continue;
    out.set(bucket, [...(out.get(bucket) ?? []), name]);
  }
  return out;
}
