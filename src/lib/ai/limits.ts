// How the AI allowance is counted. Pure, so it is tested; usage.ts reads the
// numbers from ai_processing_logs.
//
// Each call is logged before it starts (a "pending" row, finished with its
// tokens afterwards), so calls running side by side see each other. A call
// counts as one unit, plus one for every TOKENS_PER_UNIT tokens beyond the
// first: a long assistant run with many steps costs what it really used.
// The same sum is in the ai_units() SQL function – keep them equal.

export const TOKENS_PER_UNIT = 10_000;

/** What one logged call counts as against the daily and monthly caps. */
export function aiUnits(inputTokens: number | null | undefined, outputTokens: number | null | undefined): number {
  const tokens = Math.max(0, inputTokens ?? 0) + Math.max(0, outputTokens ?? 0);
  return Math.max(1, Math.ceil(tokens / TOKENS_PER_UNIT));
}

export type LimitCounts = {
  /** The user's calls in the last hour. */
  hour: number;
  /** The workspace's units today and this month. */
  today: number;
  month: number;
  dailyLimit: number;
  monthlyLimit: number | null;
  perHour: number;
  /**
   * The counts already hold this call's own reservation. Without one (an older
   * database), the call is still to come and must fit under the cap itself.
   */
  includesThisCall: boolean;
};

/** Which cap a new call would break, if any. */
export function limitReason(c: LimitCounts): "month" | "day" | "hour" | null {
  const add = c.includesThisCall ? 0 : 1;
  if (c.monthlyLimit !== null && c.month + add > c.monthlyLimit) return "month";
  if (c.today + add > c.dailyLimit) return "day";
  if (c.hour + add > c.perHour) return "hour";
  return null;
}
