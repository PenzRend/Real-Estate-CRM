"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { AUTOMATION_KEYS, AUTOMATIONS, type AutomationKey } from "@/lib/automation/consent-model";
import { setConsent } from "@/lib/automation/consents";

export type ConsentResult = { ok: true } | { ok: false; error: string };

/**
 * Switches one automation on or off for the signed-in person. Switching on
 * needs the confirmation of the description as it is now (its version), so
 * nothing is switched on without reading what it does.
 */
export async function setAutomationAction(key: unknown, enabled: unknown, confirmedVersion: unknown): Promise<ConsentResult> {
  const user = await getCurrentUser();
  if (typeof key !== "string" || !(AUTOMATION_KEYS as readonly string[]).includes(key) || typeof enabled !== "boolean") return { ok: false, error: "Ismeretlen beállítás." };
  const k = key as AutomationKey;
  if (enabled && confirmedVersion !== AUTOMATIONS[k].version) return { ok: false, error: "A bekapcsoláshoz olvasd el és fogadd el a leírást." };
  if (!(await setConsent(user, k, enabled))) return { ok: false, error: "A mentés nem sikerült. Próbáld újra." };
  refresh();
  return { ok: true };
}
