import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { encryptToken } from "@/lib/mail/crypto";
import { CALENDAR_SCOPE, exchangeCode, gmail, GMAIL_SEND_SCOPE, safeNext } from "@/lib/mail/google";
import { appOrigin } from "@/lib/origin";
import { isFirstMailbox } from "@/lib/mail/sync";
import { createClient } from "@/lib/supabase/server";
import { syncPendingToCalendar } from "@/lib/viewings/data";

const OAUTH_COOKIE = "mail_oauth";

function back(origin: string, query: string, path = "/inbox") {
  const res = NextResponse.redirect(new URL(`${path}?${query}`, origin));
  res.cookies.delete({ name: OAUTH_COOKIE, path: "/api/mail/google" });
  return res;
}

/** Google redirects here after consent: verify state, store the encrypted tokens. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  const { searchParams } = request.nextUrl;
  // Must match the redirect URI the connect route sent to Google.
  const origin = await appOrigin();

  if (searchParams.get("error")) return back(origin, "mail_error=denied");

  let saved: { state?: string; verifier?: string; send?: boolean; calendar?: boolean; next?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(OAUTH_COOKIE)?.value ?? "{}");
  } catch {
    // treated as missing below
  }
  const code = searchParams.get("code");
  if (!code || !saved.state || !saved.verifier || searchParams.get("state") !== saved.state) {
    return back(origin, "mail_error=state");
  }

  try {
    const tokens = await exchangeCode(code, saved.verifier, `${origin}/api/mail/google/callback`);
    if (!tokens.refresh_token) return back(origin, "mail_error=no_refresh");
    if (!tokens.scope?.includes("gmail.readonly")) return back(origin, "mail_error=scope");
    // Google lets the user untick the send permission on the consent screen.
    const granted = tokens.scope.split(" ");
    const canSend = granted.includes(GMAIL_SEND_SCOPE);
    const canCalendar = granted.includes(CALENDAR_SCOPE);
    if (saved.send && !canSend) return back(origin, "mail_error=send_scope", safeNext(saved.next ?? null));
    if (saved.calendar && !canCalendar) return back(origin, "mail_error=calendar_scope", safeNext(saved.next ?? null));
    const profile = await gmail<{ emailAddress: string }>("profile", tokens.access_token);

    const first = await isFirstMailbox(user);
    const supabase = await createClient();
    const { error } = await supabase.from("mailboxes").upsert(
      {
        organization_id: user.organization.id,
        user_id: user.id,
        provider: "gmail",
        ...(first ? { is_primary: true } : {}),
        email_address: profile.emailAddress.toLowerCase(),
        refresh_token_enc: encryptToken(tokens.refresh_token),
        access_token_enc: encryptToken(tokens.access_token),
        access_token_expires_at: new Date(Date.now() + (tokens.expires_in - 60) * 1000).toISOString(),
        status: "active",
        last_error: null,
        can_send: canSend,
        can_calendar: canCalendar,
      },
      // Scoped to this workspace: the same address connected in another office is never
      // moved here (the old user/provider/address key still refuses that as a duplicate).
      { onConflict: "organization_id,user_id,provider,email_address" },
    );
    if (error) {
      console.error("mailbox upsert failed", error.code);
      return back(origin, "mail_error=save");
    }
  } catch (error) {
    console.error("gmail connect failed", error instanceof Error ? error.message : error);
    return back(origin, "mail_error=exchange");
  }
  if (saved.calendar) {
    // Viewings booked before the permission was given go into the calendar now.
    const { added, problem } = await syncPendingToCalendar(user, new Date()).catch(() => ({ added: 0, problem: "failed" as const }));
    return back(origin, `calendar_enabled=${added}${problem ? `&calendar_problem=${problem}` : ""}`, safeNext(saved.next ?? null));
  }
  if (saved.send) return back(origin, "send_enabled=1", safeNext(saved.next ?? null));
  // A first connection asks for the calendar too: viewings booked before go in now (nothing happens without the permission).
  await syncPendingToCalendar(user, new Date()).catch(() => undefined);
  return back(origin, "connected=1");
}
