-- Payments through Barion instead of Stripe. The first payment saves the card
-- with Barion (a token, never the card itself); each period's end the daily job
-- charges it again. The invoice details are asked by Flavio, as Barion does not.
-- Stripe's columns stay (empty), so nothing is lost.

alter table public.organizations
  -- The saved card's token at Barion, and the trace of its first payment (sent with every later charge).
  add column barion_recurrence_id text unique,
  add column barion_trace_id text,
  -- Shown on the billing page: "**** 1234, 2028/05".
  add column card_mask text check (char_length(card_mask) <= 32),
  add column card_valid_thru text check (char_length(card_valid_thru) <= 7),
  -- For the Hungarian invoice (and for the card's 3-D Secure check).
  add column billing_name text check (char_length(billing_name) <= 200),
  add column billing_email text check (char_length(billing_email) <= 320),
  add column billing_zip text check (char_length(billing_zip) <= 12),
  add column billing_city text check (char_length(billing_city) <= 100),
  add column billing_street text check (char_length(billing_street) <= 200),
  add column billing_tax_id text check (char_length(billing_tax_id) <= 40),
  -- Renewal attempts that failed in a row, and when the card was last charged (or tried).
  add column payment_failures integer not null default 0 check (payment_failures >= 0),
  add column last_charge_at timestamptz;

-- Every payment started with Barion, until it succeeds or fails: which
-- workspace, for what, and how much. Service key only.
create table public.billing_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- start: paid on Barion's page (saves the card); renewal: charged by the daily job.
  kind text not null check (kind in ('start', 'renewal')),
  barion_payment_id text unique,
  recurrence_id text not null,
  billing_interval text not null check (billing_interval in ('month', 'year')),
  seats integer not null check (seats >= 1),
  amount_huf integer not null check (amount_huf > 0),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  detail text check (char_length(detail) <= 500),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index billing_attempts_org_idx on public.billing_attempts (organization_id, created_at desc);
alter table public.billing_attempts enable row level security;
revoke all on public.billing_attempts from anon, authenticated;

-- Payments from either provider.
alter table public.payments
  alter column stripe_invoice_id drop not null,
  add column barion_payment_id text unique,
  add column provider text not null default 'stripe' check (provider in ('stripe', 'barion'));
