-- Automations that write to clients or change data without a click are OFF
-- until the agent switches each one on, after reading what it does. The
-- permission is per person (mail goes from their own mailbox, in their name)
-- and per workspace. No row = off, so everyone starts with everything off,
-- existing users included. The app server checks it before every automatic
-- send (cron included), not only the switch on the page.
--
-- automation_consents: the current state, written by the person themselves.
-- automation_consent_events: every switch-on and switch-off with its time and
-- the notice version that was shown; written only by the trigger below, never
-- edited or deleted.

create table public.automation_consents (
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key in ('ai_auto_send', 'marketing_emails', 'seller_weekly_report', 'viewing_reminders', 'client_follow_up', 'auto_status_change')),
  enabled boolean not null default false,
  -- The version of the description the person agreed to; a changed description asks again.
  notice_version integer not null default 1 check (notice_version > 0),
  enabled_at timestamptz,
  disabled_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, organization_id, key)
);
create index automation_consents_org_idx on public.automation_consents (organization_id);

create trigger set_updated_at before update on public.automation_consents for each row execute function private.set_updated_at();
create trigger prevent_org_change before update on public.automation_consents for each row execute function private.prevent_org_change();

alter table public.automation_consents enable row level security;
revoke all on public.automation_consents from anon, authenticated;
grant select, insert on public.automation_consents to authenticated;
grant update (enabled, notice_version, enabled_at, disabled_at) on public.automation_consents to authenticated;

-- Only the person decides for themselves; nobody switches automations on for a colleague.
create policy "own read" on public.automation_consents for select to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id));
create policy "own insert" on public.automation_consents for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));
create policy "own update" on public.automation_consents for update to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id))
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));

create table public.automation_consent_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null,
  action text not null check (action in ('on', 'off')),
  notice_version integer not null,
  -- Who made the change: the person, or null for the server.
  changed_by uuid references public.profiles (id) on delete set null,
  at timestamptz not null default now()
);
create index automation_consent_events_user_idx on public.automation_consent_events (user_id, organization_id, at desc);

alter table public.automation_consent_events enable row level security;
revoke all on public.automation_consent_events from anon, authenticated;
grant select on public.automation_consent_events to authenticated;
create policy "own read" on public.automation_consent_events for select to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id));

create function private.log_automation_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and not new.enabled then
    return new;
  end if;
  -- Agreeing again to a changed description counts as switching on again.
  if tg_op = 'UPDATE' and new.enabled = old.enabled and (not new.enabled or new.notice_version = old.notice_version) then
    return new;
  end if;
  insert into public.automation_consent_events (user_id, organization_id, key, action, notice_version, changed_by)
  values (new.user_id, new.organization_id, new.key, case when new.enabled then 'on' else 'off' end, new.notice_version, auth.uid());
  return new;
end;
$$;

create trigger log_automation_consent after insert or update on public.automation_consents
  for each row execute function private.log_automation_consent();

-- Times come from the database, not from the request.
create function private.stamp_automation_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.enabled and (tg_op = 'INSERT' or not old.enabled or new.notice_version <> old.notice_version) then
    new.enabled_at := now();
  elsif not new.enabled and tg_op = 'UPDATE' and old.enabled then
    new.disabled_at := now();
  end if;
  return new;
end;
$$;

create trigger stamp_automation_consent before insert or update on public.automation_consents
  for each row execute function private.stamp_automation_consent();

-- An automatic email that a person approved (or sent) is theirs; one that
-- only a rule queued is checked again against the permissions right before
-- it goes. The approval is stamped by the database when a signed-in person
-- moves the message to "queued".
alter table public.email_outbox
  add column approved_at timestamptz,
  add column approved_by uuid references public.profiles (id) on delete set null;

create function private.stamp_outbox_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'queued' and old.status is distinct from 'queued' and auth.uid() is not null then
    new.approved_at := now();
    new.approved_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger stamp_outbox_approval before update on public.email_outbox
  for each row execute function private.stamp_outbox_approval();

-- Viewing reminders: off for new viewings unless asked for (the permission
-- decides for existing ones, see the app's reminder job).
alter table public.viewings alter column client_reminders set default false;
