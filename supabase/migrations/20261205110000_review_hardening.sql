-- More fixes from the December review.
--
-- 1. Deletes: a plain member removes only what they added (offers, parties,
--    match decisions, document links, contract drafts, files of a listing);
--    owners and admins remove anything. Checklist marks of a listing stay
--    open to every member, and seller reports are removed by managers only.
-- 2. Cross-workspace references: the remaining single-column foreign keys
--    get a composite one (x_id, organization_id), like the initial schema.
--    NOT VALID: existing rows are not re-checked, new and changed rows are.
--    The old single-column keys stay: they still guarantee the row exists
--    for old rows and keep their ON DELETE action.
--    office_document_links.record_id points at a client, listing or deal,
--    so a trigger checks it instead.
-- 3. erase_client: the archive-first and the 8-year AML retention rules are
--    checked in the database too, not only in the app.
-- 4. activity_log: href must be a path on this site ("/x", not "//host" or
--    "/\host"); signed-in users may write only assistant and dictation
--    lines, automation lines come from the server's service key.
-- 5. accept_invitation: only for a confirmed email address.
-- 6. Grants: tables and functions that kept Supabase's default grants
--    (everything, to anon and authenticated) get only what they need.

-- 1. Deletes -----------------------------------------------------------------

-- Checklist marks ("not needed", "asked the owner") are shared state anyone flips.
drop policy "members delete" on public.property_documents;
create policy "uploader or manager deletes" on public.property_documents for delete to authenticated
  using (
    private.is_org_member(organization_id)
    and (mark is not null or created_by = (select auth.uid()) or private.has_org_role(organization_id, array['owner', 'admin']))
  );

-- A sent report is a record of what the owner was told; no app flow removes one.
drop policy "members delete" on public.seller_reports;
create policy "owners and admins delete" on public.seller_reports for delete to authenticated
  using (private.has_org_role(organization_id, array['owner', 'admin']));

drop policy "members remove" on public.contract_drafts;
create policy "creator or manager removes" on public.contract_drafts for delete to authenticated
  using (
    private.is_org_member(organization_id)
    and (created_by = (select auth.uid()) or private.has_org_role(organization_id, array['owner', 'admin']))
  );

do $$
declare
  t text;
begin
  foreach t in array array['deal_offers', 'deal_parties', 'property_client_matches'] loop
    execute format('drop policy "members delete" on public.%I', t);
    execute format(
      'create policy "creator or manager deletes" on public.%I for delete to authenticated
         using (
           private.is_org_member(organization_id)
           and (created_by = (select auth.uid()) or private.has_org_role(organization_id, array[''owner'', ''admin'']))
         )', t);
  end loop;
end;
$$;

drop policy "members unlink" on public.office_document_links;
create policy "creator or manager unlinks" on public.office_document_links for delete to authenticated
  using (
    private.is_org_member(organization_id)
    and (created_by = (select auth.uid()) or private.has_org_role(organization_id, array['owner', 'admin']))
  );

-- 2. Same-workspace references -------------------------------------------------

-- Parents need a unique (id, organization_id) to be referenced that way.
alter table public.office_documents add unique (id, organization_id);
alter table public.office_document_folders add unique (id, organization_id);
alter table public.document_templates add unique (id, organization_id);
alter table public.email_templates add unique (id, organization_id);
alter table public.booking_links add unique (id, organization_id);
alter table public.emails add unique (id, organization_id);

alter table public.contract_drafts
  add constraint contract_drafts_deal_same_org foreign key (deal_id, organization_id)
    references public.deals (id, organization_id) on delete cascade not valid,
  add constraint contract_drafts_client_same_org foreign key (client_id, organization_id)
    references public.clients (id, organization_id) on delete cascade not valid,
  add constraint contract_drafts_property_same_org foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete cascade not valid,
  add constraint contract_drafts_document_same_org foreign key (document_id, organization_id)
    references public.office_documents (id, organization_id) on delete set null (document_id) not valid;

alter table public.email_outbox
  add constraint email_outbox_template_same_org foreign key (template_id, organization_id)
    references public.email_templates (id, organization_id) on delete set null (template_id) not valid,
  add constraint email_outbox_client_same_org foreign key (client_id, organization_id)
    references public.clients (id, organization_id) on delete cascade not valid,
  add constraint email_outbox_property_same_org foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete set null (property_id) not valid,
  add constraint email_outbox_deal_same_org foreign key (deal_id, organization_id)
    references public.deals (id, organization_id) on delete set null (deal_id) not valid;

alter table public.office_documents
  add constraint office_documents_folder_same_org foreign key (folder_id, organization_id)
    references public.office_document_folders (id, organization_id) on delete set null (folder_id) not valid,
  add constraint office_documents_template_same_org foreign key (template_id, organization_id)
    references public.document_templates (id, organization_id) on delete set null (template_id) not valid;

alter table public.document_templates
  add constraint document_templates_folder_same_org foreign key (folder_id, organization_id)
    references public.office_document_folders (id, organization_id) on delete set null (folder_id) not valid;

alter table public.viewings
  add constraint viewings_booking_link_same_org foreign key (booking_link_id, organization_id)
    references public.booking_links (id, organization_id) on delete set null (booking_link_id) not valid,
  add constraint viewings_source_email_same_org foreign key (source_email_id, organization_id)
    references public.emails (id, organization_id) on delete set null (source_email_id) not valid;

-- A document link's record (client, listing or deal) must be in the link's
-- workspace. Security definer so the check sees the record whatever RLS says.
create function private.check_document_link_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  in_workspace boolean;
begin
  in_workspace := case new.record_kind
    when 'client' then exists (select 1 from public.clients r where r.id = new.record_id and r.organization_id = new.organization_id)
    when 'property' then exists (select 1 from public.properties r where r.id = new.record_id and r.organization_id = new.organization_id)
    when 'deal' then exists (select 1 from public.deals r where r.id = new.record_id and r.organization_id = new.organization_id)
    else false
  end;
  if not in_workspace then
    raise exception 'record_not_in_workspace' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke all on function private.check_document_link_record() from public, anon, authenticated;

create trigger check_record before insert or update of record_kind, record_id, organization_id on public.office_document_links
  for each row execute function private.check_document_link_record();

-- 3. Erasure -------------------------------------------------------------------

-- Same as before, plus the two rules eraseClientAction checks: the client is
-- archived first, and an identified client is kept 8 years from the
-- identification or their last deal (lib/aml/data.ts retentionFor).
create or replace function public.erase_client(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.clients;
  address text;
  verified date;
  last_business date;
  keep_until date;
  n_emails int;
  n_interactions int;
  n_tasks int;
  n_viewings int;
begin
  select * into c from public.clients where id = p_client_id;
  if not found or not private.has_org_role(c.organization_id, array['owner', 'admin']) then
    raise exception 'client_not_found';
  end if;
  if c.archived_at is null then
    raise exception 'client_not_archived';
  end if;

  -- The AML act (Pmt.): the most recently updated deal counts, as in the app.
  select i.verified_on into verified
    from public.client_identifications i
   where i.client_id = c.id and i.organization_id = c.organization_id;
  if found then
    select (coalesce(d.closed_at, d.updated_at) at time zone 'Europe/Budapest')::date into last_business
      from public.deals d
     where d.organization_id = c.organization_id
       and (d.buyer_client_id = c.id or d.seller_client_id = c.id)
     order by d.updated_at desc
     limit 1;
    keep_until := (greatest(verified, last_business) + interval '8 years')::date;
    -- Budapest's date, like the app's budapestToday().
    if keep_until > (now() at time zone 'Europe/Budapest')::date then
      raise exception 'client_retained_until %', keep_until;
    end if;
  end if;

  address := nullif(lower(trim(c.email)), '');

  select count(*) into n_interactions from public.interactions where client_id = c.id;
  select count(*) into n_tasks from public.tasks where client_id = c.id;
  select count(*) into n_viewings from public.viewings where client_id = c.id;

  delete from public.emails e
  where e.organization_id = c.organization_id
    and (
      e.client_id = c.id
      or (address is not null and (lower(e.from_email) = address or lower(e.reply_to_email) = address or address = any (select lower(t) from unnest(e.to_emails) t)))
    );
  get diagnostics n_emails = row_count;

  delete from public.clients where id = c.id;

  return jsonb_build_object('emails', n_emails, 'interactions', n_interactions, 'tasks', n_tasks, 'viewings', n_viewings);
end;
$$;

revoke all on function public.erase_client(uuid) from public, anon;
grant execute on function public.erase_client(uuid) to authenticated;

-- 4. Activity log --------------------------------------------------------------

-- Lines written before this with an off-site link lose the link.
update public.activity_log set href = null
 where href is not null and href !~ '^/([^/\\][^\\]*)?$';
alter table public.activity_log drop constraint activity_log_href_check;
alter table public.activity_log add constraint activity_log_href_check
  check (href is null or (char_length(href) <= 300 and href ~ '^/([^/\\][^\\]*)?$'));

drop policy "members write their own" on public.activity_log;
create policy "members write their own" on public.activity_log for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_org_member(organization_id)
    and actor in ('assistant', 'dictation')
  );

revoke all on public.activity_log from anon, authenticated;
grant select, insert on public.activity_log to authenticated;

-- 5. Invitations ---------------------------------------------------------------

-- Same as before, but the address must be confirmed: otherwise anyone could
-- sign up with the invited address and join without owning the mailbox.
create or replace function public.accept_invitation(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  inv public.organization_invitations;
  user_email text;
  confirmed timestamptz;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select * into inv from public.organization_invitations where token_hash = p_token_hash for update;
  if not found then
    raise exception 'invite_not_found';
  end if;
  if inv.accepted_at is not null then
    if inv.accepted_by = uid then
      return inv.organization_id;
    end if;
    raise exception 'invite_used';
  end if;
  if inv.revoked_at is not null or inv.expires_at < now() then
    raise exception 'invite_closed';
  end if;

  select lower(u.email), u.email_confirmed_at into user_email, confirmed from auth.users u where u.id = uid;
  if user_email is distinct from inv.email then
    raise exception 'invite_wrong_email';
  end if;
  if confirmed is null then
    raise exception 'invite_email_unconfirmed';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (inv.organization_id, uid, inv.role)
  on conflict (organization_id, user_id) do nothing;

  update public.organization_invitations set accepted_at = now(), accepted_by = uid where id = inv.id;
  -- A workspace with more than one person is a team, not someone's personal space.
  update public.organizations set is_personal = false where id = inv.organization_id;

  return inv.organization_id;
end;
$$;

revoke all on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;

-- 6. Grants --------------------------------------------------------------------

-- Supabase grants every new table in public to anon and authenticated
-- (including delete and truncate); RLS hides rows but not truncate.
revoke all on public.product_feedback from anon, authenticated;
grant select, insert on public.product_feedback to authenticated;

revoke all on public.organization_invitations from anon, authenticated;
grant select, insert, update (token_hash, expires_at, revoked_at) on public.organization_invitations to authenticated;

revoke all on public.plans from anon, authenticated;
grant select on public.plans to anon, authenticated;

-- New functions are granted to anon directly, so "from public" alone leaves it.
revoke all on function public.redeem_signup_code(uuid, text) from anon;
