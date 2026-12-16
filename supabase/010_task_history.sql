-- Run after 009. Who created, assigned, moved and edited each task. Written only by the trigger below, so the
-- web UI and /api/mcp are both covered and nobody can forge or erase entries.
-- Names are copied as text so history survives a member being deleted.
create table task_history (
  id bigint generated always as identity primary key,
  task_id int not null references tasks on delete cascade,
  actor_name text,  -- null: changed outside the app (SQL editor)
  field text not null,  -- 'created' or the tasks column that changed
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index on task_history (task_id);

alter table task_history enable row level security;
create policy "read task history" on task_history for select to authenticated using (is_approved());

-- You are the creator of what you create. Only an admin may credit someone else (and the history says so).
create function guard_task_creator() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  elsif new.created_by is distinct from old.created_by then
    raise exception 'Only admins can change who created a task';
  end if;
  return new;
end $$;

create trigger guard_task_creator before insert or update on tasks
  for each row execute function guard_task_creator();

create function log_task_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- /api/mcp uses the service role, so it names its user in a header. Ignored for everyone else.
  actor uuid := case when auth.role() = 'service_role'
    then (nullif(current_setting('request.headers', true), '')::json ->> 'x-actor-id')::uuid
    else auth.uid() end;
  actor_name text := (select name from profiles where id = actor);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else jsonb_build_object('created_by', actor) end;
  n jsonb := to_jsonb(new);
  f text;
  a text;
  b text;
begin
  if tg_op = 'INSERT' then
    insert into task_history (task_id, actor_name, field) values (new.id, actor_name, 'created');
  end if;
  foreach f in array array['created_by', 'assigned_to', 'status', 'priority', 'title', 'description', 'skills', 'learned', 'archived'] loop
    if tg_op = 'INSERT' and f not in ('created_by', 'assigned_to') then continue; end if;
    a := coalesce(o ->> f, '');
    b := coalesce(n ->> f, '');
    if a = b then continue; end if;
    if f = 'created_by' and b = '' then continue; end if;  -- creator's account deleted; keep their name on record
    if f in ('created_by', 'assigned_to') then
      a := case when a <> '' then coalesce((select name from profiles where id = a::uuid), 'a deleted member') end;
      b := (select name from profiles where id = nullif(b, '')::uuid);
    elsif f in ('description', 'skills', 'learned') then  -- long text: record that it changed, not the text
      a := null;
      b := null;
    end if;
    insert into task_history (task_id, actor_name, field, old_value, new_value) values (new.id, actor_name, f, a, b);
  end loop;
  return null;
end $$;

create trigger log_task_history after insert or update on tasks
  for each row execute function log_task_history();

-- Existing tasks: the creator is known; who assigned them was never recorded.
insert into task_history (task_id, actor_name, field, created_at)
select t.id, p.name, 'created', t.created_at from tasks t left join profiles p on p.id = t.created_by;
