import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isMailCryptoConfigured } from "@/lib/mail/crypto";
import { safeNext } from "@/lib/mail/google";
import { microsoftAuthUrl, microsoftConfig, microsoftScopes } from "@/lib/mail/microsoft";
import { listMailboxes } from "@/lib/mail/sync";
import { appOrigin } from "@/lib/origin";

const OAUTH_COOKIE = "mail_oauth_ms";

/**
 * Starts "Connect Outlook": PKCE + state in a short-lived, http-only cookie.
 * Reading, sending and the calendar are asked for together, so the agent
 * agrees once; the callback stores what was granted. `?send=1` /
 * `?calendar=1` make that permission required, `?mailbox=<id>` asks for that
 * account. Without a mailbox the agent picks an account.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  const origin = await appOrigin();
  if (!microsoftConfig() || !isMailCryptoConfigured()) {
    return NextResponse.redirect(new URL("/inbox?mail_error=config", origin));
  }

  const mailboxId = request.nextUrl.searchParams.get("mailbox");
  const outlook = mailboxId ? ((await listMailboxes(user).catch(() => [])).find((m) => m.id === mailboxId && m.provider === "outlook") ?? null) : null;
  const next = safeNext(request.nextUrl.searchParams.get("next"));

  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  const response = NextResponse.redirect(
    microsoftAuthUrl({
      redirectUri: `${origin}/api/mail/microsoft/callback`,
      state,
      codeChallenge: challenge,
      // Asked for together, so the agent agrees once; the callback stores what was granted.
      send: true,
      calendar: true,
      loginHint: outlook?.email_address ?? null,
    }),
  );
  response.cookies.set(
    OAUTH_COOKIE,
    JSON.stringify({
      state,
      verifier,
      scopes: microsoftScopes({ send: true, calendar: true }),
      send: request.nextUrl.searchParams.get("send") === "1",
      calendar: request.nextUrl.searchParams.get("calendar") === "1",
      next,
    }),
    { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/mail/microsoft", maxAge: 600 },
  );
  return response;
}
