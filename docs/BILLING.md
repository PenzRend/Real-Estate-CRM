# Packages and payments

Flavio sells one plan, priced per agent (every member of a workspace is one
seat), monthly or yearly. The price and the AI caps per agent are edited on
**/admin → Előfizetések**. Prices are final amounts: the seller is VAT-exempt
(alanyi adómentes).

Who can use the app:

| Workspace | Access |
|---|---|
| **Pilot** | Free until the admin changes it (everyone who was here before billing). |
| **Próbaidő** | Free until a date: 30 days from a sign-up code, or set by the admin. |
| **Előfizető** | Paid through Barion. A missed payment keeps working for 7 days. |
| **Lemondva** | Works until the end of the paid period. |
| **Nincs hozzáférés** | Signed up without a code, or the free period ended: the app sends them to **/billing**. |

The data is never deleted for lack of payment; the paywall only stops using
the app (and its AI) until they subscribe.

## How paying works (Barion)

- **First payment**: the owner (or an admin) gives the invoice details on
  **/billing**, picks monthly or yearly, and pays on Barion's page. Barion
  saves the card there (Flavio only keeps a token and the last four digits).
- **Renewals**: the daily job (`/api/cron?job=daily`) charges the saved card
  on the day the period ends, for the team's size at that moment. A failed
  charge makes the workspace *Elmaradt fizetés*: the owners get a phone
  notification, the card is tried again once a day (four times at most), and
  the app keeps working for 7 days after the period's end. The owner can pay
  at once on /billing, with any card.
- **Cancelling**: on /billing; the paid period runs out, nothing more is
  charged. It can be taken back until then.
- **Confirming**: Barion's notice (`/api/barion/callback`) and the customer's
  return (`/billing/visszateres`) both only name a payment; its state is
  always read back from Barion with the shop's key, and each payment counts
  once (`billing_attempts`).

## 1. Barion account

1. Register a shop at https://www.barion.com (Üzleti fiók → Webshop), with
   the e.v. details; Barion checks the business and approves the shop.
2. Ask Barion to enable **token payments (recurring / RecurringPayment)**
   for the shop: subscriptions need them.
3. Try everything first in Barion's **test system** (https://secure.test.barion.com):
   a separate test shop and wallet; no money moves. Barion's docs list the
   test cards.

## 2. Keys in Vercel

| Name | Value |
|---|---|
| `BARION_POS_KEY` | The shop's secret key (**Webshopok → a shop → Titkos kulcs / POSKey**) |
| `BARION_PAYEE` | The e-mail address of the Barion wallet the money goes to |
| `BARION_ENV` | `prod` for real payments; leave it out (or `test`) for the test system |

Test and live shops have different keys. Never paste them into chat or
commit them. Redeploy after changing them.

## 3. Callback

Nothing to set: every payment tells Barion its callback URL
(`<APP_URL>/api/barion/callback`). `APP_URL` must be the real address.

## 4. Invoices

Every payment needs a Hungarian invoice; Barion doesn't issue it. Until
Billingo is automated: **/admin → Előfizetések → Fizetések** lists each
payment with the buyer's name, address and tax number (asked on /billing
before paying). Issue the invoice in Billingo (AAM), type its number next to
the payment, and press **Számlázva**.

## Day to day

- **Change the price or AI caps**: /admin → Előfizetések → Csomag. New
  subscriptions pay the new price at once, running ones from their next period.
- **Give someone free time**: /admin → Előfizetések → Munkaterületek
  hozzáférése → Pilot, or Próbaidő with a date.
- **Seats** follow the team: each period is charged for the members at that
  moment; there is no charge in between.
- **Earlier Stripe data**: the Stripe columns and payments stay in the
  database; Flavio no longer uses Stripe.
