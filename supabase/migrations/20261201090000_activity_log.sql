-- What Flavio did by itself or on the agent's word: the assistant's actions,
-- the automations (contract drafts, emails, documents, reminders, reports) and
-- what a dictated note closed. Members read their workspace's log on the
-- Napló page; it is written by the app, never edited.

create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Whose action or session it ran in; null when the person has since left.
  user_id uuid references public.profiles (id) on delete set null,
  actor text not null check (actor in ('assistant', 'automation', 'dictation')),
  summary text not null check (char_length(summary) between 1 and 500),
  href text check (href is null or (char_length(href) <= 300 and href like '/%')),
  created_at timestamptz not null default now()
);
create index activity_log_org_created_idx on public.activity_log (organization_id, created_at desc);

alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon;
grant select, insert on public.activity_log to authenticated;

create policy "members read" on public.activity_log for select to authenticated
  using (private.is_org_member(organization_id));
create policy "members write their own" on public.activity_log for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));
