-- "Pilot visszaigazolás": the "megkaptam a jelentkezésed" email that goes to a
-- pilot applicant through Brevo right after the form (no code in it).
alter table public.outreach_templates drop constraint outreach_templates_purpose_check;
alter table public.outreach_templates add constraint outreach_templates_purpose_check
  check (purpose in ('pilot_accept', 'pilot_decline', 'pilot_selected', 'pilot_received'));
