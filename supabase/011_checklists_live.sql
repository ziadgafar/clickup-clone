-- Run after 010, BEFORE deploying the matching app version (the board query reads checklist_items).
-- Checklists inside tasks, and live updates for the board.
create table checklist_items (
  id bigint generated always as identity primary key,
  task_id int not null references tasks on delete cascade,
  text text not null check (length(trim(text)) between 1 and 500),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index on checklist_items (task_id);

alter table checklist_items enable row level security;
create policy "team access" on checklist_items for all to authenticated using (is_approved()) with check (is_approved());
revoke all on checklist_items from anon;
grant select, insert, update, delete on checklist_items to authenticated, service_role;

-- Who added, ticked, reopened or removed each step goes into the task's history too.
create function log_checklist_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- Same rule as log_task_history() in 010: the header only counts for the service role (/api/mcp).
  actor uuid := case when auth.role() = 'service_role'
    then (nullif(current_setting('request.headers', true), '')::json ->> 'x-actor-id')::uuid
    else auth.uid() end;
  item checklist_items := case when tg_op = 'DELETE' then old else new end;
  what text := case tg_op when 'INSERT' then 'checklist_added' when 'DELETE' then 'checklist_removed' end;
begin
  if tg_op = 'UPDATE' then
    if new.done = old.done then return null; end if;
    what := case when new.done then 'checklist_done' else 'checklist_reopened' end;
  end if;
  -- The whole task is being deleted: its history goes with it.
  if not exists (select 1 from tasks where id = item.task_id) then return null; end if;
  insert into task_history (task_id, actor_name, field, new_value)
  values (item.task_id, (select name from profiles where id = actor), what, item.text);
  return null;
end $$;

create trigger log_checklist_history after insert or update or delete on checklist_items
  for each row execute function log_checklist_history();

-- Live updates: Supabase Realtime sends changes on these tables to signed-in members (RLS still applies).
alter publication supabase_realtime add table tasks, task_tags, checklist_items, comments, task_history;
