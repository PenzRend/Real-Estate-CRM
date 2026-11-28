import "server-only";
import { errorLine, type PaymentState, type StartResponse } from "./barion-model";

// Calls to Barion. BARION_POS_KEY is the shop's secret key, BARION_PAYEE the
// e-mail of the Barion wallet the money goes to, BARION_ENV "prod" for real
// payments (anything else: Barion's test system, where no money moves).

export type BarionConfig = { api: string; pay: string; posKey: string; payee: string; live: boolean };

export function barionConfig(): BarionConfig | null {
  const posKey = process.env.BARION_POS_KEY;
  const payee = process.env.BARION_PAYEE;
  if (!posKey || !payee) return null;
  const live = process.env.BARION_ENV === "prod";
  return live
    ? { api: "https://api.barion.com", pay: "https://secure.barion.com/Pay", posKey, payee, live }
    : { api: "https://api.test.barion.com", pay: "https://secure.test.barion.com/Pay", posKey, payee, live };
}

export class BarionError extends Error {}

async function call<T>(config: BarionConfig, url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { ...init.headers, "x-pos-key": config.posKey, Accept: "application/json" }, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  } catch (error) {
    throw new BarionError(`Barion unreachable: ${error instanceof Error ? error.name : "unknown"}`);
  }
  const body = (await res.json().catch(() => null)) as (T & { Errors?: { ErrorCode?: string }[] }) | null;
  if (!body) throw new BarionError(`Barion ${res.status}: not JSON`);
  if (!res.ok || body.Errors?.length) throw new BarionError(`Barion ${res.status}: ${errorLine(body.Errors) || "error"}`);
  return body;
}

/** Payment/Start (v2). */
export function startPayment(config: BarionConfig, request: object): Promise<StartResponse> {
  return call<StartResponse>(config, `${config.api}/v2/Payment/Start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
}

/** A payment's state (v4), straight from Barion: the only thing a payment is believed from. */
export function paymentState(config: BarionConfig, paymentId: string): Promise<PaymentState> {
  const id = encodeURIComponent(paymentId);
  return call<PaymentState>(config, `${config.api}/v4/Payment/${id}/PaymentState?PaymentId=${id}`, { method: "GET" });
}

/** Barion's payment page for a started payment. */
export const gatewayUrl = (config: BarionConfig, paymentId: string) => `${config.pay}?id=${encodeURIComponent(paymentId)}`;
