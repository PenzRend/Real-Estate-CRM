-- When a client's status changed (Új érdeklődő → Megkeresve → …), for the
-- client's Kommunikáció timeline. Written only by the trigger below, whoever
-- changes the status (form, quick edit, assistant, booking page); members of
-- the workspace read it, nobody edits it.

create table public.client_status_changes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  client_id uuid not null,
  from_status text,
  to_status text not null,
  -- Null when the change came from the server (a job) or the person has since left.
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now(),
  foreign key (client_id, organization_id)
    references public.clients (id, organization_id) on delete cascade
);
create index client_status_changes_client_idx on public.client_status_changes (client_id, changed_at desc);
create index client_status_changes_org_idx on public.client_status_changes (organization_id);

alter table public.client_status_changes enable row level security;
revoke all on public.client_status_changes from anon, authenticated;
grant select on public.client_status_changes to authenticated;

create policy "members read" on public.client_status_changes for select to authenticated
  using (private.is_org_member(organization_id));

create function private.log_client_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.client_status_changes (organization_id, client_id, from_status, to_status, changed_by)
  values (new.organization_id, new.id, old.status, new.status, auth.uid());
  return new;
end;
$$;
revoke all on function private.log_client_status_change() from public, anon, authenticated;

create trigger clients_log_status_change
  after update of status on public.clients
  for each row
  when (old.status is distinct from new.status)
  execute function private.log_client_status_change();

-- The timeline and the dashboard's "Válaszra vár" list read a client's emails newest first.
create index emails_client_received_idx on public.emails (client_id, received_at desc) where client_id is not null;
