-- Security fixes from the December review.
--
-- 1. email_outbox: a message can only be queued in your own name (it is sent
--    from user_id's mailbox), and only its sender edits or approves it.
--    Owners and admins may still cancel anyone's message, nothing more.
-- 2. documents bucket: a file is deleted by whoever uploaded it, or by an
--    owner or admin, matching the office_documents table rule.
-- 3. property-media bucket: no anonymous read at all. Public listing pages
--    and portal feeds get photos signed by the server for the exact paths
--    their token function returned.
-- 4. booking_links: a link stops working when its agent leaves the
--    workspace; owners and admins can see and switch off agents' links.

-- 1. Outbox ------------------------------------------------------------------

drop policy "members queue" on public.email_outbox;
create policy "members queue own mail" on public.email_outbox for insert to authenticated
  with check (private.is_org_member(organization_id) and user_id = (select auth.uid()));

drop policy "members approve or cancel" on public.email_outbox;
create policy "sender edits, managers cancel" on public.email_outbox for update to authenticated
  using (
    private.is_org_member(organization_id)
    and (user_id = (select auth.uid()) or private.has_org_role(organization_id, array['owner', 'admin']))
  )
  with check (
    private.is_org_member(organization_id)
    and (user_id = (select auth.uid()) or (private.has_org_role(organization_id, array['owner', 'admin']) and status = 'cancelled'))
  );

-- 2 + 3. Storage ---------------------------------------------------------------

-- Is the signed-in user an owner or admin of the workspace in the path's first folder?
create function private.is_manager_of_folder(path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when split_part(path, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.has_org_role(split_part(path, '/', 1)::uuid, array['owner', 'admin'])
    else false
  end;
$$;
revoke all on function private.is_manager_of_folder(text) from public, anon;
grant execute on function private.is_manager_of_folder(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute $p$drop policy if exists "documents: members delete" on storage.objects$p$;
    execute $p$create policy "documents: uploader or manager deletes" on storage.objects for delete to authenticated
      using (
        bucket_id = 'documents'
        and private.is_member_of_folder(name)
        and (owner = (select auth.uid()) or private.is_manager_of_folder(name))
      )$p$;

    execute $p$drop policy if exists "property media: shared listings" on storage.objects$p$;
    execute $p$drop policy if exists "property media: portal feed" on storage.objects$p$;
  end if;
end;
$$;

drop function public.shared_media_visible(text);
drop function public.feed_media_visible(text);

-- 4. Booking links -------------------------------------------------------------

drop policy "own link edit" on public.booking_links;
create policy "own link edit" on public.booking_links for update to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id))
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));

create policy "managers see links" on public.booking_links for select to authenticated
  using (private.has_org_role(organization_id, array['owner', 'admin']));
create policy "managers switch links" on public.booking_links for update to authenticated
  using (private.has_org_role(organization_id, array['owner', 'admin']))
  with check (private.has_org_role(organization_id, array['owner', 'admin']));

-- Leaving a workspace switches off the agent's booking link there.
create function private.deactivate_departed_booking_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.booking_links set active = false
   where organization_id = old.organization_id and user_id = old.user_id and active;
  return old;
end;
$$;
revoke all on function private.deactivate_departed_booking_links() from public, anon, authenticated;

create trigger deactivate_booking_links after delete on public.organization_members
  for each row execute function private.deactivate_departed_booking_links();

-- Links of agents who already left.
update public.booking_links l set active = false
 where l.active
   and not exists (select 1 from public.organization_members m where m.organization_id = l.organization_id and m.user_id = l.user_id);
