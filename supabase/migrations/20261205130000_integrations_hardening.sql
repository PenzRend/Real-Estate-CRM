-- Integration fixes from the December review.
--
-- 1. Online booking: a visitor's booking always adds a new lead. It used to
--    attach the viewing to any existing client whose phone or email matched
--    what the (anonymous) visitor typed, so someone knowing a client's phone
--    could book in that client's name and trigger emails to them. A likely
--    match is now only noted on the new lead for the agent to check. Also a
--    daily cap per link next to the hourly one.
-- 2. Assistant confirmations: each prepared step ("Jóváhagyás") runs once.
--    The app records its random id here before running it; a second press or
--    a replayed request finds it taken.
-- 3. Mailboxes: an OAuth reconnect upserts within the workspace
--    (organization_id, user_id, provider, email_address); the old
--    (user_id, provider, email_address) key stays, so a mailbox connected in
--    another workspace is refused as a duplicate instead of moved here.

-- 1. Booking -------------------------------------------------------------------

create or replace function public.book_viewing_public(
  p_token text,
  p_property uuid,
  p_start timestamptz,
  p_name text,
  p_phone text,
  p_email text,
  p_note text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l public.booking_links;
  prop public.properties;
  local_ts timestamp;
  v_minute integer;
  v_digits text;
  v_email text := lower(nullif(trim(coalesce(p_email, '')), ''));
  v_match text;
  v_client uuid;
  v_viewing uuid;
begin
  select * into l from public.booking_links where token = p_token and active;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ez a foglalási link már nem él.');
  end if;
  select * into prop from public.properties
   where id = p_property and organization_id = l.organization_id and status = 'active' and archived_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Ez az ingatlan már nem foglalható.');
  end if;

  if char_length(trim(coalesce(p_name, ''))) not between 2 and 200 then
    return jsonb_build_object('ok', false, 'error', 'Add meg a neved.');
  end if;
  v_digits := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if char_length(v_digits) < 9 and v_email is null then
    return jsonb_build_object('ok', false, 'error', 'Adj meg telefonszámot vagy e-mail-címet, hogy az ingatlanos elérjen.');
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'error', 'Az e-mail-cím nem tűnik helyesnek.');
  end if;
  if char_length(coalesce(p_phone, '')) > 50 or char_length(coalesce(v_email, '')) > 320 or char_length(coalesce(p_note, '')) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'Túl hosszú adat.');
  end if;

  -- The slot: on the grid of the agent's hours, Budapest time.
  local_ts := p_start at time zone 'Europe/Budapest';
  v_minute := extract(hour from local_ts)::integer * 60 + extract(minute from local_ts)::integer;
  if p_start < now() + make_interval(hours => l.notice_hours)
     or p_start > now() + make_interval(days => l.horizon_days)
     or not (extract(isodow from local_ts)::smallint = any (l.days))
     or v_minute < l.start_minute
     or v_minute + l.slot_minutes > l.end_minute
     or (v_minute - l.start_minute) % l.slot_minutes <> 0
     or extract(second from local_ts) <> 0 then
    return jsonb_build_object('ok', false, 'error', 'Ez az időpont nem foglalható. Válassz egy másikat.');
  end if;
  if exists (
    select 1 from public.viewings v
     where v.organization_id = l.organization_id
       and coalesce(v.calendar_user_id, v.created_by) = l.user_id
       and v.status = 'scheduled'
       and v.starts_at < p_start + make_interval(mins => l.slot_minutes)
       and v.starts_at + make_interval(mins => v.duration_minutes) > p_start
  ) then
    return jsonb_build_object('ok', false, 'error', 'Ezt az időpontot közben lefoglalták. Válassz egy másikat.');
  end if;
  if (select count(*) from public.viewings v where v.booking_link_id = l.id and v.created_at > now() - interval '1 hour') >= 10
     or (select count(*) from public.viewings v where v.booking_link_id = l.id and v.created_at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'Most túl sok foglalás érkezett. Próbáld újra később, vagy hívd az ingatlanost.');
  end if;

  -- Always a new lead: the visitor isn't verified, so typing a client's phone
  -- or email must not reach that client. A likely match is only noted for the agent.
  select c.full_name into v_match from public.clients c
   where c.organization_id = l.organization_id and c.archived_at is null
     and ((char_length(v_digits) >= 9 and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 9) = right(v_digits, 9))
       or (v_email is not null and lower(c.email) = v_email))
   order by c.updated_at desc
   limit 1;
  insert into public.clients (organization_id, full_name, phone, email, client_type, status, lead_source, notes, assigned_to, created_by)
  values (
    l.organization_id, trim(p_name), nullif(trim(coalesce(p_phone, '')), ''), v_email, 'buyer', 'new_lead', 'Online foglalás',
    case when v_match is not null
      then 'Online foglalásból, nem ellenőrzött adatokkal. Azonos telefonszám vagy e-mail már szerepel: ' || v_match || '. Ha ugyanaz a személy, kezeld együtt.'
    end,
    l.user_id, l.user_id
  )
  returning id into v_client;

  insert into public.viewings (organization_id, client_id, property_id, created_by, starts_at, duration_minutes, location, notes, booking_link_id)
  values (
    l.organization_id, v_client, prop.id, l.user_id, p_start, l.slot_minutes,
    nullif(concat_ws(', ', nullif(concat_ws(' ', prop.postal_code, prop.city), ''), prop.district, prop.address), ''),
    concat_ws(E'\n', 'Online foglalás', nullif(trim(coalesce(p_note, '')), '')),
    l.id
  )
  returning id into v_viewing;

  return jsonb_build_object('ok', true, 'viewing_id', v_viewing, 'agent_id', l.user_id, 'title', prop.title);
end;
$$;

-- 2. Assistant confirmations ------------------------------------------------------

create table public.assistant_confirmations_used (
  nonce uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  -- When the sealed step would have expired anyway; older rows are cleared.
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index assistant_confirmations_used_user_idx on public.assistant_confirmations_used (user_id, expires_at);

alter table public.assistant_confirmations_used enable row level security;
revoke all on public.assistant_confirmations_used from anon, authenticated;
grant select, insert, delete on public.assistant_confirmations_used to authenticated;
create policy "own confirmations" on public.assistant_confirmations_used for select to authenticated
  using (user_id = (select auth.uid()));
create policy "claim own confirmation" on public.assistant_confirmations_used for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));
-- Given back when the step fails, so the agent can press again.
create policy "release own confirmation" on public.assistant_confirmations_used for delete to authenticated
  using (user_id = (select auth.uid()));

-- Each claim clears the same agent's long-expired ones: the table stays small.
create function private.clear_expired_confirmations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.assistant_confirmations_used
   where user_id = new.user_id and expires_at < now() - interval '1 day';
  return null;
end;
$$;
revoke all on function private.clear_expired_confirmations() from public, anon, authenticated;

create trigger clear_expired after insert on public.assistant_confirmations_used
  for each row execute function private.clear_expired_confirmations();

-- 3. Mailboxes --------------------------------------------------------------------

create unique index mailboxes_org_user_provider_email_key
  on public.mailboxes (organization_id, user_id, provider, email_address);
