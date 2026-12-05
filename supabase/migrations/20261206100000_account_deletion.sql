-- Account settings: email change and account deletion (GDPR).
--
-- 1. profiles.email follows auth.users.email: Supabase changes the address
--    in auth.users once the change is confirmed; the app reads profiles.
-- 2. delete_own_account(): the database part of deleting one's own account.
--    Refused while the user owns a workspace that has other members. A
--    workspace where the user is the only member is deleted with all its
--    data (every table cascades from organizations). Memberships elsewhere
--    are removed; rows the user created in shared workspaces stay (their
--    created_by / assigned_to / user_id columns are ON DELETE SET NULL; the
--    ones that cascade are the user's own: mailboxes, calendars, chat,
--    booking links, push subscriptions, phone keys). Connected mailboxes and
--    calendars (tokens) are deleted here. Returns the deleted workspaces and
--    the storage files to remove through the Storage API (direct deletes from
--    storage.objects are not allowed). The app then deletes the auth user
--    with the service key, which removes the profile and the rest.
--
-- No foreign key change is needed: every column referencing auth.users or
-- profiles is already ON DELETE SET NULL or CASCADE.
--
-- Billing: deleting the workspace removes its saved Barion card token
-- (organizations.barion_recurrence_id), so the daily renewal job has nothing
-- to charge. Payments stay (organization_id set null) for invoicing.

-- 1. Email sync ------------------------------------------------------------------

create function private.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null then
    update public.profiles set email = new.email where id = new.id and email is distinct from new.email;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_profile_email() from public, anon, authenticated;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sync_profile_email();

-- Addresses changed before this trigger existed.
update public.profiles p set email = u.email
  from auth.users u
 where u.id = p.id and u.email is not null and p.email is distinct from u.email;

-- 2. Account deletion ------------------------------------------------------------

create function public.delete_own_account()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  user_email text;
  sole uuid[];
  files jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Lock the user's workspaces so nobody joins one while it is being deleted.
  perform 1 from public.organizations o
   where o.id in (select m.organization_id from public.organization_members m where m.user_id = uid)
   for update;

  if exists (
    select 1 from public.organization_members m
     where m.user_id = uid and m.role = 'owner'
       and exists (select 1 from public.organization_members x where x.organization_id = m.organization_id and x.user_id <> uid)
  ) then
    raise exception 'owner_with_members';
  end if;

  select coalesce(array_agg(m.organization_id), '{}') into sole
    from public.organization_members m
   where m.user_id = uid
     and not exists (select 1 from public.organization_members x where x.organization_id = m.organization_id and x.user_id <> uid);

  -- Files of the deleted workspaces (folders named by workspace id) and the
  -- user's avatar folder. Skipped where there is no storage schema (local tests).
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('bucket', s.bucket_id, 'name', s.name)), '[]'::jsonb)
        from storage.objects s
       where (s.bucket_id in ('property-media', 'documents') and split_part(s.name, '/', 1) = any ($1))
          or (s.bucket_id = 'avatars' and split_part(s.name, '/', 1) = $2)
    $q$ into files using array(select x::text from unnest(sole) x), uid::text;
  end if;

  delete from public.organizations where id = any (sole);

  -- Connected mailboxes and calendars, in every workspace.
  delete from public.mailboxes where user_id = uid;
  delete from public.calendar_subscriptions where user_id = uid;

  -- Open invitations to this address (other workspaces' copies of it).
  select lower(u.email) into user_email from auth.users u where u.id = uid;
  if user_email is not null then
    delete from public.organization_invitations where email = user_email and accepted_at is null;
  end if;

  delete from public.organization_members where user_id = uid;

  return jsonb_build_object('workspaces', to_jsonb(sole), 'files', files);
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
