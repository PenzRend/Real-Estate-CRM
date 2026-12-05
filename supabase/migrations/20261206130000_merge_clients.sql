-- Merging two client records that are the same person ("Összevonás").
--
-- merge_clients(p_keep, p_drop): the kept client takes the dropped one's
-- history and data, then the dropped one is deleted.
-- * Who: owners and admins only, the same rule as deleting a client (a merge
--   deletes one), and both clients must be in the caller's workspace.
-- * Fields: the kept client's non-empty values stay; empty ones are filled
--   from the dropped client (budget and size ranges as a pair, so a range is
--   never mixed from two people); notes and other wishes are appended; wished
--   areas and property types are unioned. lib/clients/merge.ts shows the
--   same rules as a preview.
-- * References: every foreign key to clients(id) is found in the catalog and
--   re-pointed, so a table added later is covered too. Rows that would
--   collide with a unique key first (the same listing linked to both, the
--   same file linked to both, the same call logged on both) keep the kept
--   client's row. Records pointing at a client without a foreign key (shared
--   chat cards, AI log rows, Napló links) are re-pointed by hand.
-- * Refused: a deal with one of them as buyer and the other as seller
--   (merge_same_deal_party), and two separate AML identifications
--   (merge_both_identified), which must both be kept for 8 years.

create function private.merge_fill(p_keep text, p_drop text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when nullif(btrim(p_keep), '') is null then p_drop else p_keep end;
$$;

-- Free text from both: the dropped one's goes after a blank line, unless it says nothing new.
create function private.merge_append(p_keep text, p_drop text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(btrim(p_drop), '') is null then p_keep
    when nullif(btrim(p_keep), '') is null then p_drop
    when strpos(p_keep, btrim(p_drop)) > 0 then p_keep
    else p_keep || E'\n\n' || btrim(p_drop)
  end;
$$;

-- The kept list, then what only the dropped one had, in its order.
create function private.merge_union(p_keep text[], p_drop text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_keep, '{}') || coalesce(array(
    select u.x
      from unnest(p_drop) with ordinality as u(x, n)
     where u.x is not null and u.x <> all (coalesce(p_keep, '{}'))
     group by u.x
     order by min(u.n)
  ), '{}');
$$;

revoke all on function private.merge_fill(text, text), private.merge_append(text, text), private.merge_union(text[], text[])
  from public, anon, authenticated;

create function public.merge_clients(p_keep uuid, p_drop uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  kc public.clients;
  dc public.clients;
  org uuid;
  fk record;
  keep_range boolean;
  keep_area boolean;
begin
  if p_keep is null or p_drop is null then
    raise exception 'client_not_found';
  end if;
  if p_keep = p_drop then
    raise exception 'merge_same_client';
  end if;

  -- Both rows locked, in a fixed order, so two merges of the same pair can't interleave.
  perform 1 from public.clients where id in (p_keep, p_drop) order by id for update;
  select * into kc from public.clients where id = p_keep;
  select * into dc from public.clients where id = p_drop;
  if kc.id is null or dc.id is null or kc.organization_id <> dc.organization_id
     or not private.is_org_member(kc.organization_id) then
    raise exception 'client_not_found';
  end if;
  org := kc.organization_id;
  if not private.has_org_role(org, array['owner', 'admin']) then
    raise exception 'merge_not_allowed';
  end if;

  if exists (
    select 1 from public.deals d
     where d.organization_id = org
       and ((d.buyer_client_id = p_keep and d.seller_client_id = p_drop)
         or (d.buyer_client_id = p_drop and d.seller_client_id = p_keep))
  ) then
    raise exception 'merge_same_deal_party';
  end if;

  if exists (select 1 from public.client_identifications where client_id = p_keep)
     and exists (select 1 from public.client_identifications where client_id = p_drop) then
    raise exception 'merge_both_identified';
  end if;

  -- 1. The kept record's data, filled in from the dropped one.
  keep_range := kc.budget_min is null and kc.budget_max is null;
  keep_area := kc.min_area_sqm is null and kc.max_area_sqm is null;
  update public.clients set
    email = private.merge_fill(kc.email, dc.email),
    phone = private.merge_fill(kc.phone, dc.phone),
    notes = private.merge_append(kc.notes, dc.notes),
    budget_min = case when keep_range then dc.budget_min else kc.budget_min end,
    budget_max = case when keep_range then dc.budget_max else kc.budget_max end,
    budget_currency = case when keep_range and (dc.budget_min is not null or dc.budget_max is not null) then dc.budget_currency else kc.budget_currency end,
    preferred_locations = private.merge_union(kc.preferred_locations, dc.preferred_locations),
    preferred_property_types = private.merge_union(kc.preferred_property_types, dc.preferred_property_types),
    min_rooms = coalesce(kc.min_rooms, dc.min_rooms),
    min_bedrooms = coalesce(kc.min_bedrooms, dc.min_bedrooms),
    min_area_sqm = case when keep_area then dc.min_area_sqm else kc.min_area_sqm end,
    max_area_sqm = case when keep_area then dc.max_area_sqm else kc.max_area_sqm end,
    preferred_condition = private.merge_fill(kc.preferred_condition, dc.preferred_condition),
    desired_move_date = coalesce(kc.desired_move_date, dc.desired_move_date),
    other_requirements = private.merge_append(kc.other_requirements, dc.other_requirements),
    lead_source = private.merge_fill(kc.lead_source, dc.lead_source),
    assigned_to = coalesce(kc.assigned_to, dc.assigned_to),
    last_contacted_at = greatest(kc.last_contacted_at, dc.last_contacted_at),
    next_follow_up_at = least(kc.next_follow_up_at, dc.next_follow_up_at),
    -- Active if either was: merging a live lead into an archived record revives it.
    archived_at = case when kc.archived_at is null or dc.archived_at is null then null else kc.archived_at end
  where id = p_keep;

  -- 2. Rows that would break a unique key once re-pointed: the kept client's row wins.
  delete from public.property_clients d
   where d.client_id = p_drop
     and exists (select 1 from public.property_clients k where k.client_id = p_keep and k.property_id = d.property_id);
  delete from public.property_client_matches d
   where d.client_id = p_drop
     and exists (select 1 from public.property_client_matches k where k.client_id = p_keep and k.property_id = d.property_id);
  delete from public.phone_calls d
   where d.client_id = p_drop
     and exists (select 1 from public.phone_calls k where k.client_id = p_keep and k.user_id = d.user_id and k.started_at = d.started_at);
  delete from public.office_document_links d
   where d.record_kind = 'client' and d.record_id = p_drop
     and exists (select 1 from public.office_document_links k where k.record_kind = 'client' and k.record_id = p_keep and k.document_id = d.document_id);

  -- 3. Every foreign key to clients(id), wherever it is.
  for fk in
    -- With an empty search_path the table's name comes schema-qualified ("public.deals").
    select distinct c.conrelid::regclass::text as tbl, a.attname::text as col
      from pg_constraint c
      cross join lateral unnest(c.conkey, c.confkey) as k(src, dst)
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.src
      join pg_attribute b on b.attrelid = c.confrelid and b.attnum = k.dst
     where c.contype = 'f'
       and c.confrelid = 'public.clients'::regclass
       and b.attname = 'id'
  loop
    execute format('update %s set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col) using p_keep, p_drop;
  end loop;

  -- 4. References without a foreign key.
  update public.office_document_links set record_id = p_keep where record_kind = 'client' and record_id = p_drop;
  update public.chat_messages set ref_id = p_keep where ref_kind = 'client' and ref_id = p_drop;
  update public.ai_processing_logs set related_entity_id = p_keep where related_entity_type = 'client' and related_entity_id = p_drop;
  update public.activity_log
     set href = '/clients/' || p_keep::text || substr(href, char_length('/clients/' || p_drop::text) + 1)
   where organization_id = org and href like '/clients/' || p_drop::text || '%';

  -- 5. Kept on the timeline and in the Napló, then the duplicate goes.
  insert into public.interactions (organization_id, client_id, created_by, interaction_type, summary, source)
  values (org, p_keep, auth.uid(), 'note', left('Összevonva: ' || dc.full_name || ' adatai és előzményei ide kerültek.', 1000), 'manual');

  insert into public.activity_log (organization_id, user_id, actor, summary, href)
  values (org, auth.uid(), 'automation', left('Ügyfelek összevonva: ' || dc.full_name || ' → ' || kc.full_name, 500), '/clients/' || p_keep::text);

  delete from public.clients where id = p_drop;

  return p_keep;
end;
$$;

revoke all on function public.merge_clients(uuid, uuid) from public, anon;
grant execute on function public.merge_clients(uuid, uuid) to authenticated;
