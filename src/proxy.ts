import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

// Pages reachable without a session ("/" is the landing page; matched exactly;
// "/l/…" are listing pages shared with clients, "/b/…" an agent's viewing booking page). Everything else requires sign-in.
// "/invite/…" is a team invitation; it works signed in or out. "/api/calendar/…"
// is a calendar subscription, read by calendar apps that carry no session.
// "/api/cron" is the server's scheduler (it checks its own secret); "/sw.js"
// and the manifest make Flavio installable as an app with notifications.
const PUBLIC_PATHS = ["/", "/login", "/signup", "/forgot-password", "/auth", "/l", "/b", "/invite", "/api/calendar", "/api/feed", "/api/calls", "/adatvedelem", "/aszf", "/bemutato", "/adatfeldolgozas", "/api/health", "/api/cron", "/sw.js", "/manifest.webmanifest", "/app-icon", "/apple-icon", "/v", "/robots.txt", "/sitemap.xml", "/llms.txt", "/opengraph-image", "/icon", "/api/barion/callback"];
// Signed-in users have no reason to see these.
const GUEST_ONLY_PATHS = ["/", "/login", "/signup", "/forgot-password"];

const matches = (pathname: string, paths: string[]) =>
  paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/**
 * Refreshes the Supabase session cookie on every request and does an
 * optimistic redirect. This is not the authorization boundary: pages verify
 * the user again (src/lib/auth.ts) and RLS protects every row.
 */
export async function proxy(request: NextRequest) {
  // Production answers on APP_URL only: the *.vercel.app address sends people
  // there (sign-in cookies belong to one host). /api stays, for the scheduler
  // and calendar subscriptions that still call the old address.
  const canonical = canonicalRedirect(request);
  if (canonical) return canonical;

  // Without Supabase configured the app shows its setup notice instead.
  if (!isSupabaseConfigured) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not run code between createServerClient and getClaims: it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    if (path === "/login" && pathname !== "/") url.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  if (!signedIn && !matches(pathname, PUBLIC_PATHS)) return redirectTo("/login");
  if (signedIn && matches(pathname, GUEST_ONLY_PATHS)) return redirectTo("/dashboard");

  return response;
}

function canonicalRedirect(request: NextRequest) {
  const appUrl = process.env.APP_URL;
  if (process.env.VERCEL_ENV !== "production" || !appUrl) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const host = request.headers.get("host") ?? "";
  if (!host.endsWith(".vercel.app") || request.nextUrl.pathname.startsWith("/api/")) return null;
  let target: URL;
  try {
    target = new URL(request.nextUrl.pathname + request.nextUrl.search, appUrl);
  } catch {
    return null;
  }
  if (target.host === host) return null;
  return NextResponse.redirect(target, 308);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
