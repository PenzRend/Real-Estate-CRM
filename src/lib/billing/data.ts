import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentUser } from "@/lib/auth";
import { appOrigin } from "@/lib/origin";
import { pushToUser } from "@/lib/push/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { db } from "@/lib/supabase/db";
import { createClient } from "@/lib/supabase/server";
import type { BillingStatus, WorkspaceBilling } from "./access";
import { barionConfig, BarionError, gatewayUrl, paymentState, startPayment } from "./barion";
import { addressLine, cardOf, chargeAmount, outcomeOf, paidPeriod, pendingRenewalAction, renewalDue, startRequest, type BillingDetails, type Interval } from "./barion-model";

export type Plan = {
  id: string;
  name: string;
  priceMonth: number;
  priceYear: number;
  aiDailyPerSeat: number;
  aiMonthlyPerSeat: number | null;
};

type PlanRow = { id: string; name: string; price_month_huf: number; price_year_huf: number; ai_daily_per_seat: number; ai_monthly_per_seat: number | null };
const PLAN_COLUMNS = "id, name, price_month_huf, price_year_huf, ai_daily_per_seat, ai_monthly_per_seat";
const toPlan = (r: PlanRow): Plan => ({
  id: r.id,
  name: r.name,
  priceMonth: r.price_month_huf,
  priceYear: r.price_year_huf,
  aiDailyPerSeat: r.ai_daily_per_seat,
  aiMonthlyPerSeat: r.ai_monthly_per_seat,
});

/** The plan on sale; one to start with. */
export const DEFAULT_PLAN = "flavio";

export async function getPlan(id = DEFAULT_PLAN): Promise<Plan | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("plans").select(PLAN_COLUMNS).eq("id", id).maybeSingle();
  return data ? toPlan(data as PlanRow) : null;
}

async function getPlanWith(admin: SupabaseClient, id = DEFAULT_PLAN): Promise<Plan | null> {
  const { data } = await admin.from("plans").select(PLAN_COLUMNS).eq("id", id).maybeSingle();
  return data ? toPlan(data as PlanRow) : null;
}

const BILLING_COLUMNS =
  "billing_status, trial_ends_at, current_period_end, cancel_at_period_end, plan_id, billing_interval, seats, barion_recurrence_id, card_mask, card_valid_thru, payment_failures, billing_name, billing_email, billing_zip, billing_city, billing_street, billing_tax_id";
type BillingRow = {
  billing_status: BillingStatus;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  plan_id: string | null;
  billing_interval: "month" | "year" | null;
  seats: number | null;
  barion_recurrence_id: string | null;
  card_mask: string | null;
  card_valid_thru: string | null;
  payment_failures: number | null;
  billing_name: string | null;
  billing_email: string | null;
  billing_zip: string | null;
  billing_city: string | null;
  billing_street: string | null;
  billing_tax_id: string | null;
};
export const toBilling = (r: BillingRow): WorkspaceBilling => ({
  status: r.billing_status,
  trialEndsAt: r.trial_ends_at,
  currentPeriodEnd: r.current_period_end,
  cancelAtPeriodEnd: r.cancel_at_period_end,
  planId: r.plan_id,
  interval: r.billing_interval,
  seats: r.seats,
  hasCard: !!r.barion_recurrence_id,
  card: r.card_mask ? { mask: r.card_mask, validThru: r.card_valid_thru } : null,
  paymentFailures: r.payment_failures ?? 0,
  details: r.billing_name
    ? { name: r.billing_name, email: r.billing_email ?? "", zip: r.billing_zip ?? "", city: r.billing_city ?? "", street: r.billing_street ?? "", taxId: r.billing_tax_id }
    : null,
});

const PILOT: WorkspaceBilling = {
  status: "pilot",
  trialEndsAt: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  planId: null,
  interval: null,
  seats: null,
  hasCard: false,
  card: null,
  paymentFailures: 0,
  details: null,
};

/**
 * The user's current workspace's billing state. Before the billing columns
 * exist, everyone counts as a pilot. db(): automations check it too (no
 * session there), or a cancelled workspace would read as a pilot and keep
 * spending AI.
 */
export async function workspaceBilling(user: CurrentUser): Promise<WorkspaceBilling> {
  const supabase = await db();
  const { data, error } = await supabase.from("organizations").select(BILLING_COLUMNS).eq("id", user.organization.id).maybeSingle();
  if (error || !data) {
    if (error) console.error("workspaceBilling failed", error.code ?? error.message);
    return PILOT;
  }
  return toBilling(data as BillingRow);
}

export async function memberCount(organizationId: string) {
  const supabase = await createClient();
  const { count } = await supabase.from("organization_members").select("user_id", { count: "exact", head: true }).eq("organization_id", organizationId);
  return Math.max(1, count ?? 1);
}

function adminOrThrow() {
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SECRET_KEY is not set");
  return admin;
}

function configOrThrow() {
  const config = barionConfig();
  if (!config) throw new Error("BARION_POS_KEY / BARION_PAYEE are not set");
  return config;
}

/**
 * Starts a payment on Barion's page for the chosen period, one seat per
 * member; Barion saves the card there for the next periods. Returns the page's
 * URL. Also how a workspace pays again after a failed renewal (any card).
 */
export async function startCheckout(user: CurrentUser, interval: Interval, details: BillingDetails): Promise<string> {
  const config = configOrThrow();
  const admin = adminOrThrow();
  const plan = await getPlan();
  if (!plan) throw new Error("No plan");
  const [seats, origin] = await Promise.all([memberCount(user.organization.id), appOrigin()]);
  const amount = chargeAmount({ month: plan.priceMonth, year: plan.priceYear }, interval, seats);

  const { error: saveError } = await admin
    .from("organizations")
    .update({ billing_name: details.name, billing_email: details.email, billing_zip: details.zip, billing_city: details.city, billing_street: details.street, billing_tax_id: details.taxId })
    .eq("id", user.organization.id);
  if (saveError) throw new Error(`billing details: ${saveError.message}`);

  const recurrenceId = crypto.randomUUID();
  const { data: attempt, error } = await admin
    .from("billing_attempts")
    .insert({ organization_id: user.organization.id, kind: "start", recurrence_id: recurrenceId, billing_interval: interval, seats, amount_huf: amount })
    .select("id")
    .single();
  if (error || !attempt) throw new Error(`billing attempt: ${error?.message}`);

  let paymentId: string;
  try {
    const started = await startPayment(
      config,
      startRequest({
        posKey: config.posKey,
        payee: config.payee,
        attemptId: attempt.id,
        recurrenceId,
        first: true,
        interval,
        seats,
        unitPrice: interval === "year" ? plan.priceYear : plan.priceMonth,
        planName: plan.name,
        billing: details,
        redirectUrl: `${origin}/billing/visszateres`,
        callbackUrl: `${origin}/api/barion/callback`,
        now: new Date(),
      }),
    );
    if (!started.PaymentId) throw new BarionError("Payment/Start without a PaymentId");
    paymentId = started.PaymentId;
  } catch (e) {
    await failAttempt(admin, attempt.id, e);
    throw e;
  }
  await admin.from("billing_attempts").update({ barion_payment_id: paymentId }).eq("id", attempt.id);
  return gatewayUrl(config, paymentId);
}

/** Marks a pending attempt failed; true if this call did it (so its consequences happen once). */
async function failAttempt(admin: SupabaseClient, attemptId: string, why: unknown) {
  const { data } = await admin
    .from("billing_attempts")
    .update({ status: "failed", settled_at: new Date().toISOString(), detail: String(why instanceof Error ? why.message : why).slice(0, 500) })
    .eq("id", attemptId)
    .eq("status", "pending")
    .select("id");
  return !!data?.length;
}

type Attempt = { id: string; organization_id: string; kind: "start" | "renewal"; recurrence_id: string; billing_interval: Interval; seats: number; amount_huf: number; status: string };

/**
 * Settles a payment from Barion's own account of it. Called by Barion's
 * notice, by the customer's return from the payment page, and right after a
 * renewal charge; whatever calls it, the state is read from Barion, and each
 * payment counts once. Returns how it ended ("pending" while on its way).
 */
export async function settlePayment(paymentId: string): Promise<"succeeded" | "failed" | "pending" | "unknown"> {
  const config = configOrThrow();
  const admin = adminOrThrow();
  const { data: found } = await admin
    .from("billing_attempts")
    .select("id, organization_id, kind, recurrence_id, billing_interval, seats, amount_huf, status")
    .eq("barion_payment_id", paymentId)
    .maybeSingle();
  if (!found) return "unknown";
  const attempt = found as Attempt;
  if (attempt.status !== "pending") return attempt.status as "succeeded" | "failed";

  const state = await paymentState(config, paymentId);
  const outcome = outcomeOf(state.Status);
  if (outcome === "pending") return "pending";

  // Only the first to get here acts on it.
  const now = new Date();
  const { data: claimed } = await admin
    .from("billing_attempts")
    .update({ status: outcome, settled_at: now.toISOString(), detail: `Barion: ${state.Status}` })
    .eq("id", attempt.id)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) return outcome;

  if (outcome === "failed") {
    if (attempt.kind === "renewal") await renewalFailed(admin, attempt.organization_id);
    return outcome;
  }

  const { data: org } = await admin
    .from("organizations")
    .select("current_period_end, barion_trace_id, card_mask, card_valid_thru, billing_name, billing_email, billing_zip, billing_city, billing_street, billing_tax_id")
    .eq("id", attempt.organization_id)
    .maybeSingle();
  const period = paidPeriod(org?.current_period_end ?? null, now, attempt.billing_interval);
  const card = cardOf(state);
  const { error } = await admin
    .from("organizations")
    .update({
      billing_status: "active",
      plan_id: DEFAULT_PLAN,
      billing_interval: attempt.billing_interval,
      seats: attempt.seats,
      current_period_end: period.end,
      trial_ends_at: null,
      payment_failures: 0,
      barion_recurrence_id: attempt.recurrence_id,
      // A new card's first payment brings its own trace; a renewal keeps the card's.
      barion_trace_id: attempt.kind === "start" ? (state.TraceId ?? null) : (org?.barion_trace_id ?? state.TraceId ?? null),
      card_mask: card.mask ?? (attempt.kind === "start" ? null : (org?.card_mask ?? null)),
      card_valid_thru: card.validThru ?? (attempt.kind === "start" ? null : (org?.card_valid_thru ?? null)),
      ...(attempt.kind === "start" ? { cancel_at_period_end: false } : {}),
    })
    .eq("id", attempt.organization_id);
  if (error) throw new Error(`settlePayment org: ${error.message}`);

  const plan = await getPlanWith(admin);
  const { error: payError } = await admin.from("payments").upsert(
    {
      provider: "barion",
      barion_payment_id: paymentId,
      organization_id: attempt.organization_id,
      amount_huf: state.Total ?? attempt.amount_huf,
      paid_at: state.CompletedAt ?? now.toISOString(),
      period_start: period.start,
      period_end: period.end,
      description: `${plan?.name ?? "Flavio"} előfizetés, ${attempt.seats} fő, 1 ${attempt.billing_interval === "year" ? "év" : "hónap"}`,
      customer_email: org?.billing_email ?? null,
      customer_name: org?.billing_name ?? null,
      customer_address: org ? addressLine({ zip: org.billing_zip ?? "", city: org.billing_city ?? "", street: org.billing_street ?? "" }) || null : null,
      customer_tax_id: org?.billing_tax_id ?? null,
    },
    { onConflict: "barion_payment_id", ignoreDuplicates: true },
  );
  if (payError) throw new Error(`settlePayment payment: ${payError.message}`);
  return outcome;
}

/** The workspace's owners and admins, who hear about its payments. */
async function payers(admin: SupabaseClient, organizationId: string) {
  const { data } = await admin.from("organization_members").select("user_id").eq("organization_id", organizationId).in("role", ["owner", "admin"]);
  return (data ?? []).map((m) => m.user_id as string);
}

/** A renewal that didn't go through: the workspace is behind, and its owners hear about it. */
async function renewalFailed(admin: SupabaseClient, organizationId: string) {
  const { data: org } = await admin.from("organizations").select("payment_failures").eq("id", organizationId).maybeSingle();
  await admin
    .from("organizations")
    .update({ billing_status: "past_due", payment_failures: (org?.payment_failures ?? 0) + 1 })
    .eq("id", organizationId);
  for (const userId of await payers(admin, organizationId)) {
    await pushToUser(userId, {
      title: "Nem sikerült levonni az előfizetés díját",
      body: "Fizess az Előfizetés oldalon, akár másik kártyával, különben pár nap múlva szünetel a hozzáférés.",
      url: "/billing",
      tag: "billing-failed",
    }).catch(() => 0);
  }
}

/** Renewals left pending by earlier runs: settled from Barion's own state, or given up when they never reached it. */
async function resolvePendingRenewals(admin: SupabaseClient, now: Date, result: { renewed: number; renewFailed: number }) {
  const { data: pending } = await admin.from("billing_attempts").select("id, organization_id, barion_payment_id, created_at").eq("kind", "renewal").eq("status", "pending").limit(200);
  for (const a of pending ?? []) {
    try {
      const action = pendingRenewalAction({ paymentId: a.barion_payment_id, createdAt: a.created_at }, now);
      if (action === "check") {
        const r = await settlePayment(a.barion_payment_id as string);
        if (r === "succeeded") result.renewed++;
        else if (r === "failed") result.renewFailed++;
      } else if (action === "fail" && (await failAttempt(admin, a.id, "No Barion PaymentId: the charge never started"))) {
        // Rare (the job died between saving the attempt and Barion's answer); worth a look in Barion's dashboard.
        console.error("orphan renewal attempt failed", a.id);
        await renewalFailed(admin, a.organization_id);
        result.renewFailed++;
      }
    } catch (e) {
      console.error("pending renewal check failed", a.id, e instanceof Error ? e.message : e);
    }
  }
}

/**
 * The daily job's part: charges each saved card whose period ends today,
 * tries a failed one again once a day, and closes the subscriptions that were
 * cancelled once their paid period is over.
 */
export async function renewSubscriptions(admin: SupabaseClient, now: Date): Promise<{ renewed: number; renewFailed: number; ended: number }> {
  const { data: closed } = await admin
    .from("organizations")
    .update({ billing_status: "canceled" })
    .in("billing_status", ["active", "past_due"])
    .eq("cancel_at_period_end", true)
    .lte("current_period_end", now.toISOString())
    .select("id");
  const result = { renewed: 0, renewFailed: 0, ended: closed?.length ?? 0 };
  const config = barionConfig();
  if (!config) return result;

  // Earlier runs' charges first: one settled now may renew the workspace, and
  // one still open keeps its workspace from being charged a second time.
  await resolvePendingRenewals(admin, now, result);

  const { data: orgs, error } = await admin
    .from("organizations")
    .select(
      "id, billing_status, barion_recurrence_id, barion_trace_id, current_period_end, cancel_at_period_end, payment_failures, last_charge_at, billing_interval, billing_name, billing_email, billing_zip, billing_city, billing_street, billing_tax_id",
    )
    .in("billing_status", ["active", "past_due"])
    .not("barion_recurrence_id", "is", null)
    .lte("current_period_end", new Date(now.getTime() + 12 * 3_600_000).toISOString())
    .limit(500);
  if (error) throw new Error(`renewals: ${error.message}`);
  const plan = await getPlanWith(admin);
  if (!plan || !orgs?.length) return result;
  const origin = await appOrigin();

  for (const o of orgs) {
    const due = renewalDue(
      {
        status: o.billing_status,
        recurrenceId: o.barion_recurrence_id,
        periodEnd: o.current_period_end,
        cancelAtPeriodEnd: o.cancel_at_period_end,
        failures: o.payment_failures ?? 0,
        lastChargeAt: o.last_charge_at,
      },
      now,
    );
    if (!due) continue;
    // A charge still on its way (e.g. waiting for 3-D Secure) is never doubled.
    const { count: open } = await admin.from("billing_attempts").select("id", { count: "exact", head: true }).eq("organization_id", o.id).eq("kind", "renewal").eq("status", "pending");
    if (open) continue;
    // Claimed: of two overlapping runs, only the one that moves last_charge_at on from what it read charges.
    const claim = admin.from("organizations").update({ last_charge_at: now.toISOString() }).eq("id", o.id);
    const { data: claimed } = await (o.last_charge_at ? claim.eq("last_charge_at", o.last_charge_at) : claim.is("last_charge_at", null)).select("id");
    if (!claimed?.length) continue;
    const interval: Interval = o.billing_interval === "year" ? "year" : "month";
    const { count } = await admin.from("organization_members").select("user_id", { count: "exact", head: true }).eq("organization_id", o.id);
    const seats = Math.max(1, count ?? 1);
    const amount = chargeAmount({ month: plan.priceMonth, year: plan.priceYear }, interval, seats);
    // 23505 here: another run's renewal is pending (one per workspace, see the jobs_hardening migration).
    const { data: attempt } = await admin
      .from("billing_attempts")
      .insert({ organization_id: o.id, kind: "renewal", recurrence_id: o.barion_recurrence_id, billing_interval: interval, seats, amount_huf: amount })
      .select("id")
      .single();
    if (!attempt) continue;
    try {
      const started = await startPayment(
        config,
        startRequest({
          posKey: config.posKey,
          payee: config.payee,
          attemptId: attempt.id,
          recurrenceId: o.barion_recurrence_id as string,
          first: false,
          traceId: o.barion_trace_id,
          interval,
          seats,
          unitPrice: interval === "year" ? plan.priceYear : plan.priceMonth,
          planName: plan.name,
          billing: { name: o.billing_name ?? "", email: o.billing_email ?? "", zip: o.billing_zip ?? "", city: o.billing_city ?? "", street: o.billing_street ?? "", taxId: o.billing_tax_id },
          redirectUrl: `${origin}/billing`,
          callbackUrl: `${origin}/api/barion/callback`,
          now,
        }),
      );
      if (!started.PaymentId) throw new BarionError(`no PaymentId (${started.RecurrenceResult ?? "?"})`);
      await admin.from("billing_attempts").update({ barion_payment_id: started.PaymentId }).eq("id", attempt.id);
      const r = await settlePayment(started.PaymentId);
      if (r === "succeeded") result.renewed++;
      else if (r === "failed") result.renewFailed++;
    } catch (e) {
      console.error("renewal failed", o.id, e instanceof Error ? e.message : e);
      if (await failAttempt(admin, attempt.id, e)) {
        await renewalFailed(admin, o.id);
        result.renewFailed++;
      }
    }
  }
  return result;
}

/** Cancels at the end of the paid period, or takes that back. Nothing is charged after a cancelled period. */
export async function setCancelAtPeriodEnd(user: CurrentUser, cancel: boolean) {
  const admin = adminOrThrow();
  const { error } = await admin.from("organizations").update({ cancel_at_period_end: cancel }).eq("id", user.organization.id).in("billing_status", ["active", "past_due"]);
  if (error) throw new Error(`cancel: ${error.message}`);
}

/**
 * Keeps the recorded seats equal to the team's size after someone joins or
 * leaves. The next period is charged for the team as it is then.
 */
export async function syncSeats(organizationId: string) {
  const admin = createAdminClient();
  if (!admin) return;
  const { count } = await admin.from("organization_members").select("user_id", { count: "exact", head: true }).eq("organization_id", organizationId);
  await admin.from("organizations").update({ seats: Math.max(1, count ?? 1) }).eq("id", organizationId).not("barion_recurrence_id", "is", null);
}
