"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { deleteOwnAccount } from "@/lib/account/delete";
import { hasPasswordLogin, NO_PASSWORD_HINT } from "@/lib/account/password";
import { getCurrentUser, WORKSPACE_COOKIE } from "@/lib/auth";
import { AVATARS_BUCKET } from "@/lib/avatar";
import { appOrigin } from "@/lib/origin";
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
  const check = await checkCurrentPassword(supabase, parsed.data.current, formData, "A jelszót most nem lehet módosítani. Jelentkezz be újra.");
  if (check) return check;

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: authErrorMessage(error) };
  return { ok: true, message: "A jelszavad megváltozott." };
}

/**
 * An open session on someone else's device must not be enough to take over
 * the account: check the current password on a throwaway client, so the
 * user's own session cookies stay as they are. Null when it is right.
 */
async function checkCurrentPassword(
  supabase: Awaited<ReturnType<typeof createClient>>,
  password: string,
  formData: FormData,
  noEmail: string,
): Promise<SettingsState | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) return { error: noEmail };
  // Turnstile token, required by Supabase once CAPTCHA protection is on.
  const captcha = formData.get("captcha_token");
  const captchaToken = typeof captcha === "string" && captcha ? captcha : undefined;
  const check = createSupabaseClient(supabaseUrl, supabasePublishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: wrong } = await check.auth.signInWithPassword({ email: auth.user.email, password, options: captchaToken ? { captchaToken } : undefined });
  if (wrong) {
    if (wrong.code === "captcha_failed") return { error: "A biztonsági ellenőrzés nem sikerült. Próbáld újra." };
    return { error: hasPasswordLogin(auth.user.app_metadata) ? "A jelenlegi jelszó nem helyes." : NO_PASSWORD_HINT };
  }
  await check.auth.signOut({ scope: "local" });
  return null;
}

const emailChangeErrors: Record<string, string> = {
  email_exists: "Ezzel az e-mail-címmel már van fiók.",
  user_already_exists: "Ezzel az e-mail-címmel már van fiók.",
  email_address_invalid: "Ezt az e-mail-címet nem lehet használni.",
};

/** Starts an email change; Supabase sends the confirmation link(s). */
export async function changeEmailAction(_: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await getCurrentUser();
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("Adj meg egy érvényes e-mail-címet.").max(320, "Legfeljebb 320 karakter."),
      current: z.string().min(1, "Add meg a jelenlegi jelszavad."),
    })
    .safeParse({ email: formData.get("email"), current: formData.get("current") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data.email === user.email.toLowerCase()) return { error: "Ez már most is az e-mail-címed." };

  const supabase = await createClient();
  const check = await checkCurrentPassword(supabase, parsed.data.current, formData, "Az e-mail-címet most nem lehet módosítani. Jelentkezz be újra.");
  if (check) return check;

  const { error } = await supabase.auth.updateUser(
    { email: parsed.data.email },
    { emailRedirectTo: `${await appOrigin()}/auth/confirm?next=/settings` },
  );
  if (error) return { error: (error.code && emailChangeErrors[error.code]) || authErrorMessage(error) };
  return {
    ok: true,
    message: "Elküldtük a megerősítő levelet. A cím a levélben lévő linkkel változik meg; lehet, hogy a régi címedre is kapsz egyet.",
  };
}

/** Ends every other session of the user (other browsers, phones); this one stays. */
export async function signOutOthersAction(_: SettingsState, _formData: FormData): Promise<SettingsState> {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { error: "Nem sikerült. Próbáld újra." };
  return { ok: true, message: "A többi eszközön kijelentkeztettünk." };
}

/** Deletes the account for good after checking the password; see lib/account/delete.ts. */
export async function deleteAccountAction(_: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await getCurrentUser();
  const parsed = z
    .object({
      current: z.string().min(1, "Add meg a jelszavad."),
      understood: z.literal("on", { error: "Jelöld be, hogy érted: a törlés végleges." }),
    })
    .safeParse({ current: formData.get("current"), understood: formData.get("understood") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const check = await checkCurrentPassword(supabase, parsed.data.current, formData, "A fiókot most nem lehet törölni. Jelentkezz be újra.");
  if (check) return check;

  const result = await deleteOwnAccount(user);
  if (!result.ok) return { error: result.error };

  // The user is gone: the sign-out only clears this browser's cookies.
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete(WORKSPACE_COOKIE);
  redirect("/login?error=deleted");
}
