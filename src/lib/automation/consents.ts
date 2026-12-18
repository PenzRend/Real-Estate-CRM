import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentUser } from "@/lib/auth";
import { db } from "@/lib/supabase/db";
import { AUTOMATIONS, consentGiven, type AutomationKey, type ConsentRow } from "./consent-model";

// The server-side check every automatic action goes through: the person whose
// mailbox or data it is must have switched the automation on, for the
// description as it is now. No row, an old version, or an error: off.

async function rowsFor(client: SupabaseClient, userId: string, organizationId: string): Promise<ConsentRow[]> {
  const { data, error } = await client.from("automation_consents").select("key, enabled, notice_version").eq("user_id", userId).eq("organization_id", organizationId);
  if (error) {
    console.error("automation consents read failed", error.code);
    return [];
  }
  return (data ?? []) as ConsentRow[];
}

/** As the signed-in user (or inside a background job, with the service key). */
export async function automationAllowed(user: CurrentUser, key: AutomationKey): Promise<boolean> {
  return consentGiven(await rowsFor(await db(), user.id, user.organization.id), key);
}

/** For jobs that look at many people: which of these users switched it on (service-key client). */
export async function usersWithAutomation(admin: SupabaseClient, organizationId: string, userIds: string[], key: AutomationKey): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const { data, error } = await admin
    .from("automation_consents")
    .select("user_id")
    .eq("organization_id", organizationId)
    .eq("key", key)
    .eq("enabled", true)
    .eq("notice_version", AUTOMATIONS[key].version)
    .in("user_id", [...new Set(userIds)]);
  if (error) {
    console.error("automation consents read failed", error.code);
    return new Set();
  }
  return new Set((data ?? []).map((r) => r.user_id as string));
}

export type ConsentState = { key: AutomationKey; enabled: boolean; current: boolean; enabledAt: string | null; disabledAt: string | null };
export type ConsentEvent = { key: string; action: "on" | "off"; at: string; noticeVersion: number };

export async function listConsents(user: CurrentUser): Promise<{ states: ConsentState[]; events: ConsentEvent[] }> {
  const supabase = await db();
  const [rows, events] = await Promise.all([
    supabase.from("automation_consents").select("key, enabled, notice_version, enabled_at, disabled_at").eq("user_id", user.id).eq("organization_id", user.organization.id),
    supabase.from("automation_consent_events").select("key, action, at, notice_version").eq("user_id", user.id).eq("organization_id", user.organization.id).order("at", { ascending: false }).limit(50),
  ]);
  const byKey = new Map((rows.data ?? []).map((r) => [r.key as string, r]));
  const states = (Object.keys(AUTOMATIONS) as AutomationKey[]).map((key) => {
    const r = byKey.get(key);
    const current = !!r && r.notice_version === AUTOMATIONS[key].version;
    return { key, enabled: !!r?.enabled && current, current, enabledAt: r?.enabled_at ?? null, disabledAt: r?.disabled_at ?? null };
  });
  return {
    states,
    events: (events.data ?? []).map((e) => ({ key: e.key, action: e.action as "on" | "off", at: e.at, noticeVersion: e.notice_version })),
  };
}

/** Switches one on (for the current description) or off, as the signed-in user. */
export async function setConsent(user: CurrentUser, key: AutomationKey, enabled: boolean): Promise<boolean> {
  const supabase = await db();
  const version = AUTOMATIONS[key].version;
  // Update first (members may update only these columns), insert the first time.
  const { data: updated, error } = await supabase
    .from("automation_consents")
    .update({ enabled, notice_version: version })
    .eq("user_id", user.id)
    .eq("organization_id", user.organization.id)
    .eq("key", key)
    .select("key");
  if (!error && updated?.length) return true;
  const { error: insertError } = error
    ? { error }
    : await supabase.from("automation_consents").insert({ user_id: user.id, organization_id: user.organization.id, key, enabled, notice_version: version });
  if (insertError) console.error("automation consent save failed", insertError.code);
  return !insertError;
}
