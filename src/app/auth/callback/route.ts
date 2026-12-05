import { NextResponse, type NextRequest } from "next/server";
import { TERMS_VERSION } from "@/lib/legal";
import { appOrigin } from "@/lib/origin";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

/**
 * Back from "Folytatás Google-fiókkal" (Supabase OAuth, PKCE): signs in with
 * the code, records the terms acceptance on a new account (the button showed
 * the notice), then on to `next`, e.g. a team invite.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = await appOrigin();
  const next = safePath(searchParams.get("next"), "/dashboard");
  const failed = () => NextResponse.redirect(new URL(`/login?${new URLSearchParams({ error: "google", next })}`, origin));

  const code = searchParams.get("code");
  if (!code) return failed();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    if (error) console.error("oauth callback", error.code ?? error.message);
    return failed();
  }

  // Email sign-up stores these at sign-up; a Google account gets them on its first sign-in.
  if (!data.user.user_metadata?.terms_version) {
    const { error: termsError } = await supabase.auth.updateUser({ data: { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() } });
    if (termsError) console.error("oauth terms", termsError.code ?? termsError.message);
  }

  return NextResponse.redirect(new URL(next, origin));
}
