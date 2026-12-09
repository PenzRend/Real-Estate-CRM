import "server-only";
import { isPlatformAdmin } from "@/lib/admin";
import type { CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The platform admin's outreach prospects' addresses, so the mailbox sync keeps
 * mail to and from them (it otherwise keeps only clients' and portals' mail).
 * Empty for everyone else.
 */
export async function outreachAddresses(user: CurrentUser): Promise<Set<string>> {
  if (!isPlatformAdmin(user)) return new Set();
  const admin = createAdminClient();
  if (!admin) return new Set();
  const { data, error } = await admin.from("outreach_prospects").select("email").limit(5000);
  if (error) {
    // Before the outreach migration, or a passing failure: sync as usual.
    if (error.code !== "42P01") console.error("outreach addresses failed", error.code);
    return new Set();
  }
  return new Set((data ?? []).map((r) => String(r.email).toLowerCase()));
}
