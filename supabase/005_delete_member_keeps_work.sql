-- Deleting a member must not fail or lose work.
-- tasks.assigned_to / created_by, comments and attachments already go to null.
-- projects.owner_id is required, so hand their projects to the admin doing the delete.
create or replace function delete_user(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only admins can delete users'; end if;
  if uid = auth.uid() then raise exception 'You cannot delete yourself'; end if;
  update projects set owner_id = auth.uid() where owner_id = uid;
  delete from auth.users where id = uid;
end $$;

revoke execute on function delete_user(uuid) from public, anon;
