import "server-only";
import { refresh } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentUser } from "@/lib/auth";
import { startOfZonedDay, utcToZonedLocal, zonedLocalToUtc } from "@/lib/i18n/timezone";
import { hasAccess } from "@/lib/billing/access";
import { workspaceBilling } from "@/lib/billing/data";
import { db } from "@/lib/supabase/db";
import { limitReason } from "./limits";

// Per-user limit on bursts of expensive AI calls, enforced on the server.
const PER_HOUR = 60;

// db(), not the cookie client: automations (the cron's emails) run AI with no
// session, as the admin client. RLS doesn't apply there, so every query here
// names the workspace itself.

const parseLimit = (v: string | undefined) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * AI calls a workspace may make in a calendar month, unless the platform admin
 * set its own number (organizations.ai_monthly_limit). AI_MONTHLY_LIMIT on the
 * server; empty means no monthly cap.
 */
export function defaultMonthlyLimit(): number | null {
  return parseLimit(process.env.AI_MONTHLY_LIMIT);
}

/**
 * AI calls a workspace may make in a day (Budapest time), unless the admin set
 * its own (organizations.ai_daily_limit). The provider's free tier is counted
 * per day and shared by all workspaces, so there is always a default: 100.
 */
export function defaultDailyLimit(): number {
  return parseLimit(process.env.AI_DAILY_LIMIT) ?? 100;
}

/** First moment of the current month, Budapest time, as an ISO string. */
export function monthStart(now = new Date()) {
  return zonedLocalToUtc(`${utcToZonedLocal(now.toISOString()).slice(0, 7)}-01T00:00`)!;
}

/** First moment of today, Budapest time, as an ISO string. */
export function dayStart(now = new Date()) {
  return startOfZonedDay(now).toISOString();
}

export type AiUsage = { today: number; dailyLimit: number; month: number; monthlyLimit: number | null };

/** The workspace's AI units since `since` (lib/ai/limits.ts); a plain call count before ai_units() exists. */
async function unitsSince(supabase: SupabaseClient, organizationId: string, since: string): Promise<number> {
  const { data, error } = await supabase.rpc("ai_units", { p_org: organizationId, p_since: since });
  if (!error && data != null) return Number(data) || 0;
  const { count } = await supabase
    .from("ai_processing_logs")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .neq("status", "rejected")
    .gte("created_at", since);
  return count ?? 0;
}

/** Today's and this month's AI use of the user's workspace, with its caps. */
export async function aiUsage(user: CurrentUser): Promise<AiUsage> {
  const supabase = await db();
  const org = user.organization.id;
  // "*": the billing columns may not exist yet on an older database.
  const [today, month, row] = await Promise.all([unitsSince(supabase, org, dayStart()), unitsSince(supabase, org, monthStart()), supabase.from("organizations").select("*").eq("id", org).maybeSingle()]);
  const own = row.data as { ai_daily_limit: number | null; ai_monthly_limit: number | null; billing_status?: string; plan_id?: string | null; seats?: number | null } | null;
  // A paying workspace gets its plan's caps times its seats; pilots and trials the server defaults.
  let planDaily: number | null = null;
  let planMonthly: number | null = null;
  if (own?.plan_id && (own.billing_status === "active" || own.billing_status === "past_due" || own.billing_status === "canceled")) {
    const { data: plan } = await supabase.from("plans").select("ai_daily_per_seat, ai_monthly_per_seat").eq("id", own.plan_id).maybeSingle();
    const p = plan as { ai_daily_per_seat: number; ai_monthly_per_seat: number | null } | null;
    const seats = Math.max(1, own.seats ?? 1);
    if (p) {
      planDaily = p.ai_daily_per_seat * seats;
      planMonthly = p.ai_monthly_per_seat === null ? null : p.ai_monthly_per_seat * seats;
    }
  }
  return {
    today,
    dailyLimit: own?.ai_daily_limit ?? planDaily ?? defaultDailyLimit(),
    month,
    monthlyLimit: own?.ai_monthly_limit ?? (planDaily !== null ? planMonthly : defaultMonthlyLimit()),
  };
}

const LIMIT_MESSAGES = {
  month: "Elfogyott a munkaterület havi AI-kerete. A hónap elején újraindul; ha előbb kell, írj nekünk a Visszajelzés gombbal.",
  day: "Elfogyott a munkaterület mai AI-kerete. Éjfélkor újraindul.",
  hour: "Elérted az óránkénti AI-keretet. Próbáld újra egy kicsit később.",
} as const;

/** How long a reservation waits for its call's result before logAiUsage stops matching it. */
const RESERVATION_MINUTES = 30;

/**
 * Returns a Hungarian message when the user is over the limit, otherwise null.
 * On null the call is already counted (a "pending" log row), so parallel
 * calls can't all slip under the cap; logAiUsage fills in its outcome and
 * tokens. A reservation never finished still counts as one call.
 */
export async function aiLimitMessage(user: CurrentUser): Promise<string | null> {
  const billing = await workspaceBilling(user);
  if (!hasAccess(billing)) return "Az AI-funkciókhoz aktív előfizetés kell. Az Előfizetés oldalon tudod rendezni.";
  const supabase = await db();
  // Counted first, checked after: two calls racing both see each other, so at worst both are refused, never both let over.
  const { data: reserved } = await supabase
    .from("ai_processing_logs")
    .insert({ organization_id: user.organization.id, user_id: user.id, operation_type: "assistant", status: "pending" })
    .select("id")
    .maybeSingle();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [hour, usage] = await Promise.all([
    supabase.from("ai_processing_logs").select("id", { count: "exact", head: true }).eq("user_id", user.id).neq("status", "rejected").gte("created_at", hourAgo),
    aiUsage(user),
  ]);
  const reason = limitReason({ hour: hour.count ?? 0, today: usage.today, month: usage.month, dailyLimit: usage.dailyLimit, monthlyLimit: usage.monthlyLimit, perHour: PER_HOUR, includesThisCall: !!reserved });
  if (!reason) return null;
  if (reserved) await supabase.from("ai_processing_logs").update({ status: "rejected" }).eq("id", reserved.id).eq("status", "pending");
  return LIMIT_MESSAGES[reason];
}

/**
 * Records how an AI call went. Metadata only, never the note content. It
 * finishes the call's reservation from aiLimitMessage when there is one.
 */
export async function logAiUsage(
  user: CurrentUser,
  entry: {
    status: "success" | "error" | "rejected";
    model?: string | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
    /** Reply drafts are logged as "next_actions" (the schema's existing operation type). */
    operation?: "extract_interaction" | "assistant" | "next_actions";
  },
) {
  const supabase = await db();
  const row = {
    operation_type: entry.operation ?? "extract_interaction",
    status: entry.status,
    model: entry.model ?? null,
    input_tokens: entry.inputTokens ?? null,
    output_tokens: entry.outputTokens ?? null,
  };
  let error: { code?: string } | null = null;
  let finished = false;
  if (entry.status !== "rejected") {
    // Parallel calls' reservations are interchangeable: any of the user's open ones will do.
    const { data: open } = await supabase
      .from("ai_processing_logs")
      .select("id")
      .eq("organization_id", user.organization.id)
      .eq("user_id", user.id)
      .eq("status", "pending")
      .gte("created_at", new Date(Date.now() - RESERVATION_MINUTES * 60_000).toISOString())
      .order("created_at")
      .limit(1);
    if (open?.[0]) {
      const r = await supabase.from("ai_processing_logs").update(row).eq("id", open[0].id).eq("status", "pending").select("id");
      error = r.error;
      finished = !r.error && !!r.data?.length;
    }
  }
  if (!finished) ({ error } = await supabase.from("ai_processing_logs").insert({ ...row, organization_id: user.organization.id, user_id: user.id }));
  if (error) console.error("logAiUsage failed", error.code);
  // The menu's AI allowance shows the new count without a reload (on an
  // installed iPhone app there is no reload button). Only a Server Action can
  // refresh the page; elsewhere (routes, background work) this is skipped.
  if (!error && entry.status !== "rejected") {
    try {
      refresh();
    } catch {
      // Not in a Server Action.
    }
  }
}
