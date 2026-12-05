import { NextResponse, type NextRequest } from "next/server";
import { appOrigin } from "@/lib/origin";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = new URL("/login", await appOrigin());
  const error = request.nextUrl.searchParams.get("error");
  if (error === "profile") url.searchParams.set("error", "profile");
  // E.g. an invite opened in the wrong account: sign out, then back to the invite.
  const next = safePath(request.nextUrl.searchParams.get("next"), "");
  if (next) url.searchParams.set("next", next);
  // 303 so a POST is followed by a GET of the login page.
  return NextResponse.redirect(url, 303);
}

/** Logout button (form POST). */
export async function POST(request: NextRequest) {
  // Another site's form could log the user out; browsers say where a request came from.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return new NextResponse("Forbidden", { status: 403 });
  return signOut(request);
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * Used by the data access layer when a session has no usable profile (a
 * redirect within the app). From anywhere else (an <img> on another site) it
 * only offers a button, so no other site can log the user out.
 */
export async function GET(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return signOut(request);
  const action = escapeHtml(`/auth/signout${request.nextUrl.search}`);
  return new NextResponse(
    `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kijelentkezés</title></head>` +
      `<body style="font-family:system-ui,sans-serif;max-width:28rem;margin:4rem auto;padding:0 1rem">` +
      `<p>Ki szeretnél jelentkezni?</p><form method="post" action="${action}"><button type="submit">Kijelentkezés</button></form>` +
      `</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}
