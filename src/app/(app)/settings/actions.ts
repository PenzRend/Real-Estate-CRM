"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { AVATARS_BUCKET } from "@/lib/avatar";
import { authErrorMessage, newPassword } from "@/lib/password";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type SettingsState = { ok?: boolean; error?: string; message?: string };

const profileSchema = z.object({
  full_name: z.string().trim().min(1, "Add meg a neved.").max(200, "Legfeljebb 200 karakter."),
  workspace_name: z.string().trim().min(1, "Add meg a munkaterület nevét.").max(200, "Legfeljebb 200 karakter.").optional(),
});

/** Name and, for owners and admins, the workspace name. */
export async function saveProfileAction(_: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await getCurrentUser();
  const canRename = user.organization.role !== "member";
  const parsed = profileSchema.safeParse({
    full_name: formData.get("full_name"),
    workspace_name: canRename ? formData.get("workspace_name") : undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data.full_name }).eq("id", user.id);
  if (error) return { error: "A mentés nem sikerült. Próbáld újra." };
  if (parsed.data.workspace_name && parsed.data.workspace_name !== user.organization.name) {
    const { error: orgError } = await supabase
      .from("organizations")
      .update({ name: parsed.data.workspace_name })
      .eq("id", user.organization.id);
    if (orgError) return { error: "A munkaterület nevét nem sikerült menteni. Próbáld újra." };
  }

  refresh();
  return { ok: true, message: "Elmentve." };
}

/** A picture the browser uploaded into the user's avatars folder; the previous one is removed. */
export async function saveAvatarAction(path: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  const p = String(path);
  if (!p.startsWith(`${user.id}/`) || p.includes("..") || p.length > 300) return { ok: false, error: "Érvénytelen kép." };
  const supabase = await createClient();
  const { data: before } = await supabase.from("profiles").select("avatar_path").eq("id", user.id).single();
  const { error } = await supabase.from("profiles").update({ avatar_path: p }).eq("id", user.id);
  if (error) return { ok: false, error: "A képet nem sikerült menteni." };
  if (before?.avatar_path && before.avatar_path !== p) await supabase.storage.from(AVATARS_BUCKET).remove([before.avatar_path]);
  refresh();
  return { ok: true };
}

export async function removeAvatarAction() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: before } = await supabase.from("profiles").select("avatar_path").eq("id", user.id).single();
  await supabase.from("profiles").update({ avatar_path: null }).eq("id", user.id);
  if (before?.avatar_path) await supabase.storage.from(AVATARS_BUCKET).remove([before.avatar_path]);
  refresh();
}

export async function changePasswordAction(_: SettingsState, formData: FormData): Promise<SettingsState> {
  await getCurrentUser();
  const parsed = z
    .object({ current: z.string().min(1, "Add meg a jelenlegi jelszavad."), password: newPassword, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "A két jelszó nem egyezik." })
    .safeParse({ current: formData.get("current"), password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  // An open session on someone else's device must not be enough to take over
  // the account: check the current password on a throwaway client, so the
  // user's own session cookies stay as they are.
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return { error: "A jelszót most nem lehet módosítani. Jelentkezz be újra." };
  const check = createSupabaseClient(supabaseUrl, supabasePublishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: wrong } = await check.auth.signInWithPassword({ email: auth.user.email, password: parsed.data.current });
  if (wrong) return { error: "A jelenlegi jelszó nem helyes." };
  await check.auth.signOut({ scope: "local" });

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: authErrorMessage(error) };
  return { ok: true, message: "A jelszavad megváltozott." };
}
