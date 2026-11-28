import { NextResponse, type NextRequest } from "next/server";
import { settlePayment } from "@/lib/billing/data";

/**
 * Barion's notice that a payment changed (see docs/BILLING.md). It only
 * names the payment: what happened is read back from Barion with the shop's
 * key, so a forged notice can do nothing. An error status makes Barion retry.
 */
export async function POST(request: NextRequest) {
  const paymentId = await paymentIdOf(request);
  if (!paymentId) return NextResponse.json({ error: "no paymentId" }, { status: 400 });
  try {
    await settlePayment(paymentId);
  } catch (error) {
    console.error("barion callback failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

/** The payment's id, from the query string or the body (form or JSON), whichever Barion sends. */
async function paymentIdOf(request: NextRequest): Promise<string | null> {
  const fromQuery = request.nextUrl.searchParams.get("paymentId") ?? request.nextUrl.searchParams.get("PaymentId");
  let id = fromQuery;
  if (!id) {
    const text = await request.text().catch(() => "");
    try {
      const json = JSON.parse(text) as { PaymentId?: string; paymentId?: string };
      id = json.PaymentId ?? json.paymentId ?? null;
    } catch {
      const form = new URLSearchParams(text);
      id = form.get("PaymentId") ?? form.get("paymentId");
    }
  }
  return id && /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : null;
}
