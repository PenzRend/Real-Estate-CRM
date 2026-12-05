-- Background-job fixes from the December review.
--
-- 1. email_outbox: a "sending" state. Whoever sends a message first moves it
--    from queued (or awaiting_approval / failed) to sending, so the mail job and
--    "Küldés most", or two overlapping runs, never send it twice. A row stuck in
--    sending (the job died) is marked failed by the mail job after 15 minutes.
-- 2. ai_processing_logs: a "pending" state. An AI call is logged before it
--    starts, so calls running side by side count each other against the caps,
--    and finished afterwards with its tokens (the sender may update only their
--    own pending rows). ai_units() is the caps' measure: one per call, plus one
--    per 10 000 tokens beyond the first (lib/ai/limits.ts has the same sum).
-- 3. billing_attempts: one pending renewal per workspace at most, so a charge
--    still waiting (e.g. for 3-D Secure) is never doubled by the next run.

-- 1 + 2. Status checks ---------------------------------------------------------

do $$
declare
  c record;
begin
  for c in
    select conname, conrelid::regclass as tbl
      from pg_constraint
     where contype = 'c'
       and conrelid in ('public.email_outbox'::regclass, 'public.ai_processing_logs'::regclass)
       and pg_get_constraintdef(oid) like '%status%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end;
$$;

alter table public.email_outbox add constraint email_outbox_status_check
  check (status in ('awaiting_approval', 'queued', 'sending', 'sent', 'failed', 'cancelled'));
create index email_outbox_sending_idx on public.email_outbox (updated_at) where status = 'sending';

alter table public.ai_processing_logs add constraint ai_processing_logs_status_check
  check (status in ('pending', 'success', 'error', 'rejected'));

-- 2. Finishing a reservation ---------------------------------------------------

grant update (operation_type, status, model, input_tokens, output_tokens) on public.ai_processing_logs to authenticated;
create policy "members finish own pending AI logs" on public.ai_processing_logs for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending' and private.is_org_member(organization_id))
  with check (user_id = (select auth.uid()) and status in ('success', 'error', 'rejected') and private.is_org_member(organization_id));

-- Security invoker: a member sees only their own workspace's logs (RLS); the cron's service key any.
create function public.ai_units(p_org uuid, p_since timestamptz)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(greatest(1, ceil((coalesce(l.input_tokens, 0) + coalesce(l.output_tokens, 0)) / 10000.0)::bigint)), 0)::bigint
    from public.ai_processing_logs l
   where l.organization_id = p_org
     and l.created_at >= p_since
     and l.status <> 'rejected';
$$;
revoke all on function public.ai_units(uuid, timestamptz) from public, anon;
grant execute on function public.ai_units(uuid, timestamptz) to authenticated, service_role;

-- 3. One pending renewal per workspace -------------------------------------------

do $$
begin
  create unique index billing_attempts_one_pending_renewal on public.billing_attempts (organization_id)
    where kind = 'renewal' and status = 'pending';
exception
  when unique_violation then
    -- Doubles already pending: the daily job settles them from Barion; run this index again after.
    raise notice 'billing_attempts has several pending renewals for one workspace; index not created';
end;
$$;
