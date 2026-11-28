import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/app-shell/logo";
import { BillingForms, ManageSubscription, RedeemCodeForm } from "@/components/billing/billing-forms";
import { FeatureShowcase } from "@/components/billing/feature-showcase";
import { PageSuspense } from "@/components/ui/page-suspense";
import { getCurrentUser } from "@/lib/auth";
import { daysLeft, hasAccess, statusLabels } from "@/lib/billing/access";
import { getPlan, memberCount, workspaceBilling } from "@/lib/billing/data";
import { chargeAmount } from "@/lib/billing/barion-model";
import { formatDate, formatNumber } from "@/lib/i18n/format";

export const metadata: Metadata = { title: "Előfizetés", robots: { index: false } };


async function BillingContent({ searchParams }: { searchParams: PageProps<"/billing">["searchParams"] }) {
  const user = await getCurrentUser();
  const [billing, plan, seats, params] = await Promise.all([workspaceBilling(user), getPlan(), memberCount(user.organization.id), searchParams]);
  const access = hasAccess(billing);
  const canPay = user.organization.role !== "member";
  const paid = params.fizetve === "1";
  const failed = params.sikertelen === "1";
  const pending = params.folyamatban === "1";
  const running = billing.hasCard && (billing.status === "active" || (billing.status === "canceled" && access));

  const status = (() => {
    switch (billing.status) {
      case "pilot":
        return "A pilot idejére ingyenesen használod a Flaviót. Ha ez véget ér, előre szólunk.";
      case "trialing":
        return access
          ? `Még ${daysLeft(billing.trialEndsAt)} napig ingyenesen használod (${formatDate(billing.trialEndsAt)}-ig). Utána előfizetéssel folytathatod; az adataid megmaradnak.`
          : "Az ingyenes próbaidő lejárt. Az adataid megvannak: előfizetéssel ott folytathatod, ahol abbahagytad.";
      case "active":
        return billing.cancelAtPeriodEnd
          ? `Az előfizetés ${formatDate(billing.currentPeriodEnd)}-ig tart, utána nem újul meg.`
          : `Az előfizetés aktív, a következő fordulónap: ${formatDate(billing.currentPeriodEnd)}.`;
      case "past_due":
        return "Nem sikerült levonni az előfizetés díját. Fizess most lent, akár másik kártyával; különben pár nap múlva szünetel a hozzáférés. Addig naponta újra megpróbáljuk.";
      case "canceled":
        return access ? `Lemondtad; ${formatDate(billing.currentPeriodEnd)}-ig még használhatod.` : "Az előfizetés véget ért. Az adataid megvannak: előfizetéssel folytathatod.";
      default:
        return canPay
          ? "A Flavio használatához válassz előfizetést, vagy ha kaptál meghívókódot, váltsd be fent: azzal 30 napig ingyenes."
          : "A munkaterületnek még nincs előfizetése. A tulajdonos vagy egy admin intézheti, meghívókóddal vagy előfizetéssel.";
    }
  })();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-sm text-muted">{user.organization.name}</p>
        <h1 className="mt-1 text-[28px] leading-tight sm:text-[34px]">Előfizetés</h1>
      </div>

      {billing.status === "none" && canPay && <RedeemCodeForm />}

      {paid && (
        <p role="status" className="rounded-2xl bg-success-soft p-4 text-sm text-success">
          Köszönjük! A fizetés megérkezett, az előfizetés aktív. A számlát e-mailben küldjük.
        </p>
      )}
      {failed && (
        <p role="alert" className="rounded-2xl bg-danger-soft p-4 text-sm text-danger">
          A fizetés nem sikerült, vagy megszakadt. Nem vontunk le semmit; próbáld újra, akár másik kártyával.
        </p>
      )}
      {pending && (
        <p role="status" className="rounded-2xl bg-surface p-4 text-sm text-ink">
          A fizetést a Barion még feldolgozza. Pár perc múlva frissítsd az oldalt; ha sikerült, itt látod.
        </p>
      )}

      <section className="flex flex-col gap-2 rounded-2xl border border-border p-5">
        <p className="text-sm font-medium text-ink">{statusLabels[billing.status]}</p>
        <p className="text-sm text-muted">{status}</p>
        {access && (
          <Link href="/dashboard" className="mt-1 text-sm font-medium text-ink underline-offset-4 hover:underline">
            Tovább a Flavióba →
          </Link>
        )}
      </section>

      {!access && !plan && <FeatureShowcase />}

      {plan && (
        <section className="flex flex-col gap-5 rounded-2xl border border-border p-5">
          <div>
            <h2 className="text-lg">{plan.name}</h2>
            <p className="mt-1 text-sm text-muted">
              Ingatlanosonként (a munkaterület minden tagja egy hely). Most {seats} fő: havonta {formatNumber(plan.priceMonth * seats)} Ft, vagy évente {formatNumber(plan.priceYear * seats)} Ft. Minden funkció benne van, AI-val
              fejenként napi {formatNumber(plan.aiDailyPerSeat)} kérésig{plan.aiMonthlyPerSeat !== null && ` (havonta ${formatNumber(plan.aiMonthlyPerSeat)})`}.
            </p>
          </div>
          {!access && <FeatureShowcase />}
          {!canPay ? (
            <p className="text-sm text-muted">Az előfizetést a munkaterület tulajdonosa vagy egy admin intézi.</p>
          ) : running ? (
            <ManageSubscription
              card={billing.card}
              nextCharge={formatDate(billing.currentPeriodEnd)}
              nextAmount={`${formatNumber(chargeAmount({ month: plan.priceMonth, year: plan.priceYear }, billing.interval ?? "month", seats))} Ft`}
              cancelAtPeriodEnd={billing.cancelAtPeriodEnd || billing.status === "canceled"}
            />
          ) : (
            <BillingForms
              priceMonth={plan.priceMonth}
              priceYear={plan.priceYear}
              seats={seats}
              details={billing.details}
              email={user.email}
              interval={billing.interval}
              payNow={billing.status === "past_due"}
            />
          )}
          <p className="text-xs text-muted">
            A fizetés a Barion biztonságos oldalán történik; a kártyát a Barion őrzi, nálunk nem fordul meg. Időszakonként automatikusan levonjuk a díjat, a csapat akkori létszámával. Az árak
            végösszegek (alanyi adómentes), a számlát e-mailben küldjük. Bármikor lemondhatod, a kifizetett időszak végéig használhatod.
          </p>
        </section>
      )}
    </div>
  );
}

export default function BillingPage({ searchParams }: PageProps<"/billing">) {
  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-6 sm:px-6">
        <div className="flex items-center justify-between">
          <Logo />
          <form action="/auth/signout" method="post">
            <button type="submit" className="text-sm text-muted hover:text-ink">
              Kijelentkezés
            </button>
          </form>
        </div>
        <PageSuspense>
          <BillingContent searchParams={searchParams} />
        </PageSuspense>
      </div>
    </div>
  );
}
