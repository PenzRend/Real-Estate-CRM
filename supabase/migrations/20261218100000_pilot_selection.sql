-- Pilot by selection: a website request only waits for review. The admin
-- picks the testers ("selected", told by email that they are in, without a
-- code), and the codes go out on the pilot's start date, by the morning job
-- (or by hand from Admin).

alter table public.outreach_prospects drop constraint outreach_prospects_status_check;
alter table public.outreach_prospects add constraint outreach_prospects_status_check
  check (status in ('requested', 'selected', 'new', 'contacted', 'invited', 'replied', 'interested', 'meeting', 'signed_up', 'not_interested', 'declined', 'bounced'));

-- "Pilot kiválasztás": the "you are in, we start on ..." email (no code in it).
alter table public.outreach_templates drop constraint outreach_templates_purpose_check;
alter table public.outreach_templates add constraint outreach_templates_purpose_check
  check (purpose in ('pilot_accept', 'pilot_decline', 'pilot_selected'));

-- When the selected testers get their codes (the every-few-minutes job sends
-- them from this moment). Null: only by hand. pilot_codes_alerted_at keeps
-- problem notifications to the admin from repeating every run.
alter table public.outreach_settings
  add column pilot_start_at timestamptz default '2027-01-15 10:00:00 Europe/Budapest',
  add column pilot_codes_alerted_at timestamptz;
update public.outreach_settings set pilot_start_at = '2027-01-15 10:00:00 Europe/Budapest' where pilot_start_at is null;

-- The second page of the application: the applicant accepted the pilot terms
-- (test product, confidentiality, a feedback call at the end). Which wording
-- (lib/outreach/pilot-terms.ts) and when.
alter table public.outreach_prospects
  add column pilot_terms_version text,
  add column pilot_terms_accepted_at timestamptz;

-- Nobody gets in straight from the form any more.
alter table public.outreach_settings alter column auto_accept_enabled set default false;
update public.outreach_settings set auto_accept_enabled = false;
