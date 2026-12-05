// Barion's payment API, the parts Flavio uses, and the billing rules around
// it. Pure, so it is tested; lib/billing/barion.ts makes the calls.
// Field names follow Barion's own API (Payment/Start v2, PaymentState v4).

export type Interval = "month" | "year";

/** What a period costs: the plan's price for each seat (whole forints). */
export const chargeAmount = (price: { month: number; year: number }, interval: Interval, seats: number) =>
  Math.round((interval === "year" ? price.year : price.month) * Math.max(1, seats));

/** One month or one year after `from`, on the same day where the month has it (Jan 31 → Feb 28). */
export function addPeriod(from: Date, interval: Interval): Date {
  const d = new Date(from);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/**
 * The new period's start and end after a payment: it continues the paid
 * period if that is still running (paying early loses nothing), else starts now.
 */
export function paidPeriod(currentEnd: string | null, now: Date, interval: Interval) {
  const end = currentEnd ? new Date(currentEnd) : null;
  const start = end && end.getTime() > now.getTime() ? end : now;
  return { start: start.toISOString(), end: addPeriod(start, interval).toISOString() };
}

export type BarionStatus =
  | "Prepared"
  | "Started"
  | "InProgress"
  | "Waiting"
  | "Reserved"
  | "Authorized"
  | "Canceled"
  | "Succeeded"
  | "Failed"
  | "PartiallySucceeded"
  | "Expired";

/** Whether a payment is done, and how: the rest are still on their way. */
export function outcomeOf(status: string): "succeeded" | "failed" | "pending" {
  if (status === "Succeeded") return "succeeded";
  if (status === "Failed" || status === "Canceled" || status === "Expired") return "failed";
  return "pending";
}

export type BillingDetails = { name: string; email: string; zip: string; city: string; street: string; taxId: string | null };

/** The invoice's address line. */
export const addressLine = (b: Pick<BillingDetails, "zip" | "city" | "street">) => [b.zip, b.city, b.street].filter(Boolean).join(" ").trim();

const RECURRING_EXPIRY_YEARS = 10;

export type StartInput = {
  posKey: string;
  payee: string;
  attemptId: string;
  recurrenceId: string;
  /** The first payment of the card (on Barion's page), or a later charge without the customer. */
  first: boolean;
  traceId?: string | null;
  interval: Interval;
  seats: number;
  unitPrice: number;
  planName: string;
  billing: BillingDetails;
  redirectUrl: string;
  callbackUrl: string;
  now: Date;
};

/** The Payment/Start request: one transaction to the shop's Barion wallet, the card saved for the next periods. */
export function startRequest(i: StartInput) {
  const total = chargeAmount({ month: i.unitPrice, year: i.unitPrice }, "month", i.seats);
  const period = i.interval === "year" ? "év" : "hónap";
  return {
    POSKey: i.posKey,
    PaymentType: "Immediate",
    GuestCheckOut: true,
    FundingSources: ["All"],
    PaymentRequestId: i.attemptId,
    OrderNumber: i.attemptId.slice(0, 8).toUpperCase(),
    PaymentWindow: "00:30:00",
    PayerHint: i.billing.email,
    CardHolderNameHint: i.billing.name,
    Locale: "hu-HU",
    Currency: "HUF",
    RedirectUrl: i.redirectUrl,
    CallbackUrl: i.callbackUrl,
    InitiateRecurrence: i.first,
    RecurrenceId: i.recurrenceId,
    RecurrenceType: "RecurringPayment",
    ...(i.first
      ? {
          ChallengePreference: "NoPreference",
          // The 3-D Secure check is told this card will be charged every period, for years.
          PurchaseInformation: {
            RecurringExpiry: new Date(Date.UTC(i.now.getUTCFullYear() + RECURRING_EXPIRY_YEARS, i.now.getUTCMonth(), 1)).toISOString(),
            RecurringFrequency: i.interval === "year" ? "365" : "30",
          },
        }
      : { TraceId: i.traceId ?? undefined }),
    BillingAddress: { Country: "HU", City: i.billing.city, Zip: i.billing.zip, Street: i.billing.street },
    Transactions: [
      {
        POSTransactionId: i.attemptId,
        Payee: i.payee,
        Total: total,
        Comment: `${i.planName} előfizetés, 1 ${period}`,
        Items: [
          {
            Name: `${i.planName} előfizetés`,
            Description: `${i.seats} fő, 1 ${period}`,
            Quantity: i.seats,
            Unit: "fő",
            UnitPrice: i.unitPrice,
            ItemTotal: total,
            SKU: `flavio-${i.interval}`,
          },
        ],
      },
    ],
  };
}

export type BarionError = { Title?: string; ErrorCode?: string; Description?: string };

export type StartResponse = {
  PaymentId?: string;
  Status?: string;
  RecurrenceResult?: "None" | "Successful" | "Failed" | "NotFound" | "ThreeDSAuthenticationRequired";
  TraceId?: string | null;
  Errors?: BarionError[];
};

export type PaymentState = {
  PaymentId: string;
  PaymentRequestId?: string;
  Status: string;
  Total?: number;
  Currency?: string;
  CompletedAt?: string | null;
  TraceId?: string | null;
  RecurrenceType?: string | null;
  FundingInformation?: { BankCard?: { MaskedPan?: string; ValidThruYear?: string | number; ValidThruMonth?: string | number } | null } | null;
  Errors?: BarionError[];
};

/** "**** 1234" and "2028/05" from the paying card, when Barion tells them. */
export function cardOf(state: PaymentState): { mask: string | null; validThru: string | null } {
  const card = state.FundingInformation?.BankCard;
  const digits = card?.MaskedPan?.replace(/\D/g, "").slice(-4);
  const y = card?.ValidThruYear ? String(card.ValidThruYear) : "";
  const m = card?.ValidThruMonth ? String(card.ValidThruMonth).padStart(2, "0") : "";
  return { mask: digits ? `**** ${digits}` : null, validThru: y && m ? `${y.length === 2 ? `20${y}` : y}/${m}` : null };
}

/** Barion's errors as one line, for the log. */
export const errorLine = (errors: BarionError[] | undefined) =>
  (errors ?? []).map((e) => [e.ErrorCode, e.Title, e.Description].filter(Boolean).join(": ")).join("; ").slice(0, 500);

/** A renewal charge that started but never got a PaymentId (the job died mid-way) is given up after this. */
export const ORPHAN_ATTEMPT_MS = 24 * 3_600_000;

/**
 * What the daily job does with a renewal still pending from an earlier run
 * (3-D Secure asked, Barion still working, or a crash): ask Barion again when
 * it knows the payment, give up an orphan after a day, else wait.
 */
export function pendingRenewalAction(a: { paymentId: string | null; createdAt: string }, now: Date): "check" | "fail" | "wait" {
  if (a.paymentId) return "check";
  return now.getTime() - Date.parse(a.createdAt) >= ORPHAN_ATTEMPT_MS ? "fail" : "wait";
}

export const MAX_RENEWAL_TRIES = 4;
const RETRY_GAP_MS = 20 * 3_600_000;

/**
 * Whether the daily job charges a workspace now: it has a saved card, its
 * period ends within half a day, it isn't cancelled, and a failed card is
 * tried again once a day, four times at most.
 */
export function renewalDue(
  o: { status: string; recurrenceId: string | null; periodEnd: string | null; cancelAtPeriodEnd: boolean; failures: number; lastChargeAt: string | null },
  now: Date,
) {
  if (!o.recurrenceId || !o.periodEnd || o.cancelAtPeriodEnd) return false;
  if (o.status !== "active" && o.status !== "past_due") return false;
  if (Date.parse(o.periodEnd) > now.getTime() + 12 * 3_600_000) return false;
  if (o.failures >= MAX_RENEWAL_TRIES) return false;
  return !o.lastChargeAt || now.getTime() - Date.parse(o.lastChargeAt) >= RETRY_GAP_MS;
}
