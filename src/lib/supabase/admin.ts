import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

/**
 * The service client, which bypasses RLS: for background jobs that act for
 * every workspace (mail sync, reminders, reports), the platform admin area,
 * billing, and signing the exact files a public token page was already
 * allowed to show. Never with ids or paths taken straight from a request.
 * Null until SUPABASE_SECRET_KEY is set on the server.
 */
export function createAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !key) return null;
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
