import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { decryptToken, isMailCryptoConfigured } from "@/lib/mail/crypto";
import { revokeToken } from "@/lib/mail/google";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { blockedMessage, chunk, filesByBucket, planAccountDeletion, type AccountMembership } from "./deletion";

/** The user's workspaces with their head count, for the deletion rules. */
export async function accountMemberships(user: CurrentUser): Promise<AccountMembership[]> {
  const supabase = await createClient();
  const { data: mine, error } = await supabase
    .from("organization_members")
    .select("organization_id, role, organizations (name)")
    .eq("user_id", user.id);
  if (error) throw new Error(`accountMemberships failed: ${error.code}`);
  const rows = mine ?? [];
  const counts = new Map<string, number>();
  if (rows.length) {
    const { data: all, error: countError } = await supabase
      .from("organization_members")
      .select("organization_id")
      .in(
        "organization_id",
        rows.map((r) => r.organization_id as string),
      );
    if (countError) throw new Error(`accountMemberships failed: ${countError.code}`);
    for (const r of all ?? []) {
      const id = r.organization_id as string;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return rows.map((r) => {
    // Many-to-one embed: an object at runtime; typed as an array until DB types are generated.
    const org = [r.organizations].flat()[0] as { name: string } | undefined;
    const id = r.organization_id as string;
    return { organizationId: id, name: org?.name ?? "—", role: r.role as AccountMembership["role"], memberCount: counts.get(id) ?? 1 };
  });
}

const FAILED = "A fiókot most nem sikerült törölni. Próbáld újra később.";

/**
 * Deletes the signed-in user's account: the database part in one call
 * (delete_own_account), then the files of the deleted workspaces, Google
 * token revocation, and finally the auth user with the service key.
 * The caller verifies the password first and signs out afterwards.
 */
export async function deleteOwnAccount(user: CurrentUser): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "A fiók törlése most nem érhető el. Írj nekünk, és elintézzük." };

  const plan = planAccountDeletion(await accountMemberships(user));
  if (plan.blocked.length) return { ok: false, error: blockedMessage(plan.blocked) };

  // Read the Google tokens before the rows go; revoked only once the deletion went through.
  const { data: mailboxes } = await admin.from("mailboxes").select("provider, refresh_token_enc").eq("user_id", user.id);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_own_account");
  if (error) {
    // Someone joined one of the user's workspaces in the meantime.
    if (error.message.includes("owner_with_members")) return { ok: false, error: "Egy munkaterületednek közben új tagja lett. Frissítsd az oldalt, és nézd meg újra." };
    console.error("delete_own_account", error.code);
    return { ok: false, error: FAILED };
  }

  if (isMailCryptoConfigured()) {
    for (const m of (mailboxes ?? []) as { provider: string; refresh_token_enc: string | null }[]) {
      if (m.provider !== "gmail" || !m.refresh_token_enc) continue;
      try {
        await revokeToken(decryptToken(m.refresh_token_enc));
      } catch {
        // Best effort; our copy of the token is already deleted.
      }
    }
  }

  const result = (data ?? {}) as { files?: unknown };
  for (const [bucket, paths] of filesByBucket(result.files)) {
    for (const part of chunk(paths, 500)) {
      const { error: storageError } = await admin.storage.from(bucket).remove(part);
      if (storageError) console.error("delete account: storage", bucket, part.length);
    }
  }

  const { error: authError } = await admin.auth.admin.deleteUser(user.id);
  if (authError && authError.status !== 404) {
    console.error("delete account: auth user", authError.status ?? authError.code);
    return { ok: false, error: "Az adataidat töröltük, de a belépésedet nem sikerült megszüntetni. Írj nekünk, és befejezzük." };
  }
  return { ok: true };
}
