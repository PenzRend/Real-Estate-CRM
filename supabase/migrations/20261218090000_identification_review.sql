-- Identification data the AI read from photos is saved only after the agent
-- confirmed they compared it with the document. Recorded in the open, for
-- audits: where the data came from, and who checked it when.

alter table public.client_identifications
  add column source text not null default 'manual' check (source in ('manual', 'scan')),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add constraint client_identifications_scan_reviewed check (source = 'manual' or (reviewed_at is not null and reviewed_by is not null));
