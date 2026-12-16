"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { paymentsEnabled } from "@/lib/billing/access";
import { setCancelAtPeriodEnd, startCheckout } from "@/lib/billing/data";
import { createClient } from "@/lib/supabase/server";

export type BillingActionState = { error?: string; fields?: Record<string, string> };

const canPay = (role: string) => role === "owner" || role === "admin";

const detailsSchema = z.object({
  name: z.string().trim().min(2, "Add meg a számlán szereplő nevet.").max(200),
  email: z.email("Adj meg egy e-mail-címet a számlához.").max(320),
  zip: z.string().trim().regex(/^\d{4}$/, "Az irányítószám 4 számjegy."),
  city: z.string().trim().min(2, "Add meg a települést.").max(100),
  street: z.string().trim().min(3, "Add meg az utcát és a házszámot.").max(200),
  taxId: z
    .string()
    .trim()
    .max(40)
    .refine((v) => v === "" || /^\d{8}-?\d-?\d{2}$/.test(v), "Az adószám formája: 12345678-1-12.")
    .transform((v) => v || null),
});

/** The invoice details, then on to Barion's payment page for the chosen period. */
export async function checkoutAction(_: BillingActionState, formData: FormData): Promise<BillingActionState> {
  const user = await getCurrentUser();
  if (!canPay(user.organization.role)) return { error: "Az előfizetést a munkaterület tulajdonosa vagy egy admin intézheti." };
  if (!paymentsEnabled()) return { error: "Előfizetni most nem lehet: a Flavio meghívókóddal használható." };
  const fields = Object.fromEntries(["name", "email", "zip", "city", "street", "taxId"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = detailsSchema.safeParse(fields);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  if (formData.get("terms") !== "on") return { error: "A fizetéshez fogadd el az ÁSZF-et és az Adatkezelési tájékoztatót.", fields };
  const interval = formData.get("interval") === "year" ? "year" : "month";
  let url: string;
  try {
    url = await startCheckout(user, interval, parsed.data);
  } catch (error) {
    console.error("checkout failed", error instanceof Error ? error.message : error);
    return { error: "A fizetési oldal most nem érhető el. Próbáld újra pár perc múlva.", fields };
  }
  redirect(url);
}

/** Cancels at the end of the paid period, or takes it back. */
export async function cancelAction(cancel: boolean): Promise<BillingActionState> {
  const user = await getCurrentUser();
  if (!canPay(user.organization.role)) return { error: "Az előfizetést a munkaterület tulajdonosa vagy egy admin kezelheti." };
  try {
    await setCancelAtPeriodEnd(user, cancel);
  } catch (error) {
    console.error("cancel failed", error instanceof Error ? error.message : error);
    return { error: "Most nem sikerült. Próbáld újra pár perc múlva." };
  }
  redirect("/billing");
}

export type RedeemState = { error?: string; code?: string };

const redeemErrors: Record<string, string> = {
  unknown: "Ez a meghívókód nem érvényes. Ellenőrizd a betűket és a kötőjelet.",
  used: "Ezt a meghívókódot már felhasználták.",
  expired: "Ez a meghívókód lejárt.",
  other_email: "Ez a meghívókód egy másik e-mail-címhez szól, mint amivel bejelentkeztél.",
  not_allowed: "Meghívókódot csak még nem előfizetett munkaterületre, a tulajdonos vagy egy admin válthat be.",
};

/** An invite code entered on the payment page: 30 free days, then on into Flavio. */
export async function redeemCodeAction(_: RedeemState, formData: FormData): Promise<RedeemState> {
  const user = await getCurrentUser();
  const code = String(formData.get("code") ?? "").trim().toUpperCase().slice(0, 20);
  if (!code) return { error: "Írd be a meghívókódot." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("redeem_signup_code", { p_org: user.organization.id, p_code: code });
  if (error) {
    console.error("redeem_signup_code failed", error.code ?? error.message);
    return { error: "A kód beváltása most nem sikerült. Próbáld újra pár perc múlva.", code };
  }
  if (data !== "ok") return { error: redeemErrors[data as string] ?? redeemErrors.unknown, code };
  redirect("/dashboard");
}
