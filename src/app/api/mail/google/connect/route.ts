import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isMailCryptoConfigured } from "@/lib/mail/crypto";
import { googleAuthUrl, googleConfig, safeNext } from "@/lib/mail/google";
import { listMailboxes } from "@/lib/mail/sync";
import { appOrigin } from "@/lib/origin";

const OAUTH_COOKIE = "mail_oauth";

/**
 * Starts "Connect Gmail": PKCE + state in a short-lived, http-only cookie.
 * Reading, sending and the calendar are asked for together, so the agent
 * agrees once (Google lets them untick any; the callback stores what was
 * granted). `?send=1` / `?calendar=1` make that permission required (the
 * callback reports it if unticked); `?mailbox=<id>` asks for that account.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  // Google needs the exact public address (https behind the proxy), so not the request's own URL.
  const origin = await appOrigin();
  if (!googleConfig() || !isMailCryptoConfigured()) {
    return NextResponse.redirect(new URL("/inbox?mail_error=config", origin));
  }

  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const send = request.nextUrl.searchParams.get("send") === "1";
  const calendar = request.nextUrl.searchParams.get("calendar") === "1";
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  const mailboxId = request.nextUrl.searchParams.get("mailbox");
  const existing = mailboxId ? (await listMailboxes(user).catch(() => [])).find((m) => m.id === mailboxId && m.provider === "gmail") : undefined;
  const response = NextResponse.redirect(
    googleAuthUrl({ redirectUri: `${origin}/api/mail/google/callback`, state, codeChallenge: challenge, send: true, calendar: true, loginHint: existing?.email_address ?? null }),
  );
  response.cookies.set(OAUTH_COOKIE, JSON.stringify({ state, verifier, send, calendar, next }), {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "lax",
    path: "/api/mail/google",
    maxAge: 600,
  });
  return response;
}
