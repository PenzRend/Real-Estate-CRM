import { cacheLife } from "next/cache";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

// Same as DEFAULT_PLAN in ./data (which is server-only with the session client).
const DEFAULT_PLAN_ID = "flavio";

export type PublicPlan = { name: string; priceMonth: number; priceYear: number; aiDailyPerSeat: number };

/**
 * The plan on sale, for the public pages: the same row the Előfizetés page
 * charges from, read without a session so the landing page stays cached.
 */
export async function publicPlan(): Promise<PublicPlan | null> {
  "use cache";
  cacheLife("hours");
  if (!supabaseUrl || !supabasePublishableKey) return null;
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/plans?id=eq.${DEFAULT_PLAN_ID}&active=eq.true&select=name,price_month_huf,price_year_huf,ai_daily_per_seat`,
      { headers: { apikey: supabasePublishableKey } },
    );
    if (!res.ok) return null;
    const [row] = (await res.json()) as { name: string; price_month_huf: number; price_year_huf: number; ai_daily_per_seat: number }[];
    return row ? { name: row.name, priceMonth: row.price_month_huf, priceYear: row.price_year_huf, aiDailyPerSeat: row.ai_daily_per_seat } : null;
  } catch {
    return null;
  }
}
