import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { newSignupCode } from "@/lib/admin";

// A contact as sending needs it, and their sign-up code (made on first need).

export type ProspectRow = { id: string; full_name: string; email: string; agency: string | null; city: string | null; personal_note: string | null; status: string; signup_code_id: string | null };

export async function loadProspect(admin: SupabaseClient, id: string) {
  const { data } = await admin
    .from("outreach_prospects")
    .select("id, full_name, email, agency, city, personal_note, status, signup_code_id")
    .eq("id", id)
    .maybeSingle();
  return data as ProspectRow | null;
}

/** The prospect's sign-up code; made (not locked to an address, 60 days) on first need. */
export async function codeFor(admin: SupabaseClient, p: ProspectRow): Promise<string | null> {
  if (p.signup_code_id) {
    const { data } = await admin.from("signup_codes").select("code").eq("id", p.signup_code_id).maybeSingle();
    if (data) return data.code;
  }
  for (let i = 0; i < 3; i++) {
    const code = newSignupCode();
    const { data, error } = await admin
      .from("signup_codes")
      .insert({ code, note: `Megkeresés: ${p.full_name}`.slice(0, 200), email: null })
      .select("id")
      .single();
    if (!error) {
      await admin.from("outreach_prospects").update({ signup_code_id: data.id }).eq("id", p.id);
      return code;
    }
    if (error.code !== "23505") break;
  }
  return null;
}
