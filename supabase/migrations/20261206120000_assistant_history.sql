-- AI assistant conversations, kept so a reload (or another device) can reopen
-- them. Private to the agent who had them: not shared with the workspace, not
-- even with owners and admins.
--
-- Only the text and the records an answer cited are stored. Steps waiting for
-- "Jóváhagyás" (their sealed tokens) and email drafts are not, so reopening a
-- conversation can never replay an old approval.
--
-- Conversations idle for 90 days are removed by the daily job
-- (lib/cron/jobs.ts); their messages go with them.

create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 200),
  created_at timestamptz not null default now(),
  -- The last message's time: the list's order and the retention clock.
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index assistant_conversations_user_updated_idx on public.assistant_conversations (user_id, updated_at desc);
create index assistant_conversations_updated_idx on public.assistant_conversations (updated_at);

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  -- Insertion order: a question and its answer are saved in one statement, with the same created_at.
  seq bigint generated always as identity,
  conversation_id uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 20000),
  -- user: {"spoken": true} or {"label": "…"}; assistant: {"sources": [{ref, type, label, href}]}.
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 20000),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, organization_id)
    references public.assistant_conversations (id, organization_id) on delete cascade
);
create index assistant_messages_conversation_idx on public.assistant_messages (conversation_id, seq);

create trigger prevent_org_change before update on public.assistant_conversations
  for each row execute function private.prevent_org_change();

-- A new message moves its conversation to the top of the list.
create function private.touch_assistant_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.assistant_conversations set updated_at = now() where id = new.conversation_id;
  return null;
end;
$$;
revoke all on function private.touch_assistant_conversation() from public, anon, authenticated;

create trigger touch_conversation after insert on public.assistant_messages
  for each row execute function private.touch_assistant_conversation();

-- Grants: only what the app does (messages are never edited; deleting a
-- conversation removes its messages through the foreign key).
revoke all on public.assistant_conversations from anon, authenticated;
revoke all on public.assistant_messages from anon, authenticated;
grant select, insert, delete on public.assistant_conversations to authenticated;
grant update (title) on public.assistant_conversations to authenticated;
grant select, insert on public.assistant_messages to authenticated;

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;

create policy "own conversations" on public.assistant_conversations for select to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id));
create policy "start own conversations" on public.assistant_conversations for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));
create policy "rename own conversations" on public.assistant_conversations for update to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id))
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));
create policy "delete own conversations" on public.assistant_conversations for delete to authenticated
  using (user_id = (select auth.uid()) and private.is_org_member(organization_id));

-- A message belongs to whoever owns its conversation (the subquery sees only
-- the caller's own conversations, through the policies above).
create policy "own messages" on public.assistant_messages for select to authenticated
  using (
    private.is_org_member(organization_id)
    and exists (
      select 1 from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id and c.user_id = (select auth.uid())
    )
  );
create policy "write own messages" on public.assistant_messages for insert to authenticated
  with check (
    private.is_org_member(organization_id)
    and exists (
      select 1 from public.assistant_conversations c
       where c.id = assistant_messages.conversation_id
         and c.organization_id = assistant_messages.organization_id
         and c.user_id = (select auth.uid())
    )
  );
