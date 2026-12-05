"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { mergeErrorMessage } from "@/lib/clients/merge";
import { createClient } from "@/lib/supabase/server";

export type MergeResult = { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Összevonás": `dropId`'s history and missing data move to `keepId`, then
 * `dropId` is deleted. Owners and admins only (the database checks it too:
 * a merge deletes a client).
 */
export async function mergeClientsAction(keepId: string, dropId: string): Promise<MergeResult> {
  const user = await getCurrentUser();
  if (user.organization.role === "member") return { ok: false, error: mergeErrorMessage("merge_not_allowed") };
  if (!UUID.test(keepId) || !UUID.test(dropId)) return { ok: false, error: mergeErrorMessage("client_not_found") };
  if (keepId === dropId) return { ok: false, error: mergeErrorMessage("merge_same_client") };

  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_clients", { p_keep: keepId, p_drop: dropId });
  if (error) {
    console.error("merge clients", error.code, error.message);
    return { ok: false, error: mergeErrorMessage(error.message, error.code) };
  }
  // A fresh render of the kept client: its timeline now holds both histories.
  redirect(`/clients/${keepId}?merged=1`);
}
