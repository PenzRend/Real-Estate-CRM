-- The platform admin's own outreach to agents (the pilot's prospects): email
-- templates, the people contacted, and every email to and from them. Not
-- workspace data: read and written only by the server with the service key,
-- after the platform-admin check (like signup_codes), so no policies.

create table public.outreach_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  subject text not null check (char_length(subject) between 1 and 300),
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.outreach_prospects (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 1 and 200),
  email text not null check (char_length(email) between 3 and 320 and email = lower(email)),
  phone text check (char_length(phone) <= 50),
  agency text check (char_length(agency) <= 200),
  city text check (char_length(city) <= 100),
  -- Where the contact came from (ingatlan.com, ajánlás, …).
  source text check (char_length(source) <= 200),
  -- The personal line of the email ("Láttam a hirdetéseidet …").
  personal_note text check (char_length(personal_note) <= 1000),
  notes text check (char_length(notes) <= 5000),
  status text not null default 'new' check (status in ('new', 'contacted', 'replied', 'interested', 'meeting', 'signed_up', 'not_interested', 'bounced')),
  signup_code_id uuid references public.signup_codes (id) on delete set null,
  last_contacted_at timestamptz,
  replied_at timestamptz,
  next_follow_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (email)
);
create index outreach_prospects_status_idx on public.outreach_prospects (status, last_contacted_at);

create table public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references public.outreach_prospects (id) on delete cascade,
  template_id uuid references public.outreach_templates (id) on delete set null,
  direction text not null check (direction in ('outgoing', 'incoming')),
  subject text check (char_length(subject) <= 1000),
  body text check (char_length(body) <= 20000),
  sent_at timestamptz not null,
  -- The stored copy in the admin's mailbox (sent from here, or found by the sync).
  email_id uuid references public.emails (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (email_id)
);
create index outreach_messages_prospect_idx on public.outreach_messages (prospect_id, sent_at desc);

create trigger outreach_templates_updated_at before update on public.outreach_templates
  for each row execute function private.set_updated_at();
create trigger outreach_prospects_updated_at before update on public.outreach_prospects
  for each row execute function private.set_updated_at();

alter table public.outreach_templates enable row level security;
alter table public.outreach_prospects enable row level security;
alter table public.outreach_messages enable row level security;
revoke all on public.outreach_templates, public.outreach_prospects, public.outreach_messages from anon, authenticated;
