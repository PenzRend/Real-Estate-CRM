-- Task editing: tasks can now be deleted from the app.
--
-- Until now only owners and admins could delete a task, so a plain member
-- could not remove even a task they added themselves. Like offers, parties and
-- contract drafts (20261205110000_review_hardening), a member deletes what they
-- added; owners and admins delete anything in the workspace. Editing and
-- snoozing use the existing "members update" policy (any member of the workspace).

drop policy if exists "owners and admins delete" on public.tasks;
drop policy if exists "creator or manager deletes" on public.tasks;
create policy "creator or manager deletes" on public.tasks for delete to authenticated
  using (
    private.is_org_member(organization_id)
    and (created_by = (select auth.uid()) or private.has_org_role(organization_id, array['owner', 'admin']))
  );
