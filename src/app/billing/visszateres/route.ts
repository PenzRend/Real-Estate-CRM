import { NextResponse, type NextRequest } from "next/server";
import { settlePayment } from "@/lib/billing/data";

/**
 * Back from Barion's payment page: the payment is settled right away (from
 * Barion's own account of it), so the customer lands on a working app
 * instead of waiting for the notice. Safe without more checks: it only
 * reads Barion and acts on what Barion says.
 */
export async function GET(request: NextRequest) {
  const paymentId = request.nextUrl.searchParams.get("paymentId") ?? request.nextUrl.searchParams.get("PaymentId");
  let outcome = "pending";
  if (paymentId && /^[A-Za-z0-9-]{8,64}$/.test(paymentId)) {
    outcome = await settlePayment(paymentId).catch((e) => {
      console.error("barion return failed", e instanceof Error ? e.message : e);
      return "pending" as const;
    });
  }
  const to = new URL("/billing", request.nextUrl.origin);
  to.searchParams.set(outcome === "succeeded" ? "fizetve" : outcome === "failed" ? "sikertelen" : "folyamatban", "1");
  return NextResponse.redirect(to);
}
