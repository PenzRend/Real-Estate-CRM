-- Pilot requests from the landing page's form land among the admin's outreach
-- contacts (status "requested"), with when and what they wrote. Templates can
-- be marked as the one for accepting or declining a request.

alter table public.outreach_prospects
  add column requested_at timestamptz,
  add column request_message text check (char_length(request_message) <= 2000);

alter table public.outreach_prospects drop constraint outreach_prospects_status_check;
alter table public.outreach_prospects add constraint outreach_prospects_status_check
  check (status in ('requested', 'new', 'contacted', 'invited', 'replied', 'interested', 'meeting', 'signed_up', 'not_interested', 'declined', 'bounced'));

create index outreach_prospects_requested_idx on public.outreach_prospects (requested_at desc) where requested_at is not null;

alter table public.outreach_templates
  add column purpose text check (purpose in ('pilot_accept', 'pilot_decline'));
-- At most one template per purpose.
create unique index outreach_templates_purpose_idx on public.outreach_templates (purpose) where purpose is not null;
