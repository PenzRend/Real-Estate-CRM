-- The first N pilot requests from the website get their invite at once, by
-- email from the admin's mailbox, without review; the rest wait for the admin.
-- One settings row; the slot counter is taken and given back atomically, so
-- simultaneous requests never send more than N.

create table public.outreach_settings (
  id boolean primary key default true check (id),
  auto_accept_enabled boolean not null default true,
  auto_accept_limit integer not null default 10 check (auto_accept_limit between 0 and 1000),
  auto_accept_used integer not null default 0 check (auto_accept_used >= 0),
  updated_at timestamptz not null default now()
);
insert into public.outreach_settings (id) values (true);

create trigger outreach_settings_updated_at before update on public.outreach_settings
  for each row execute function private.set_updated_at();

alter table public.outreach_settings enable row level security;
revoke all on public.outreach_settings from anon, authenticated;

alter table public.outreach_prospects add column auto_invited_at timestamptz;

-- Takes one automatic-invite slot; false when switched off or all are used.
create function public.claim_pilot_auto_accept()
returns boolean
language sql
security definer
set search_path = ''
as $$
  with taken as (
    update public.outreach_settings
    set auto_accept_used = auto_accept_used + 1
    where id and auto_accept_enabled and auto_accept_used < auto_accept_limit
    returning 1
  )
  select exists (select 1 from taken);
$$;

-- Gives a slot back when the invite could not be sent.
create function public.release_pilot_auto_accept()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.outreach_settings set auto_accept_used = greatest(auto_accept_used - 1, 0) where id;
$$;

revoke all on function public.claim_pilot_auto_accept() from public, anon, authenticated;
revoke all on function public.release_pilot_auto_accept() from public, anon, authenticated;
grant execute on function public.claim_pilot_auto_accept() to service_role;
grant execute on function public.release_pilot_auto_accept() to service_role;
