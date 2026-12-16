#!/usr/bin/env bash
# bash scripts/history.check.sh — checks supabase/010_task_history.sql and 011_checklists_live.sql in the throwaway local database
# clickup_clone_test on the shared devdb container. Everything runs in one transaction that is rolled back.
set -euo pipefail
cd "$(dirname "$0")/../supabase"
{
cat <<'SQL'
begin;
-- Stand-in for Supabase's auth schema (storage is not needed here).
create schema auth;
create publication supabase_realtime;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' $$;
grant usage on schema auth, public to authenticated, service_role;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
SQL
cat schema.sql 002*.sql 003*.sql 004*.sql 005*.sql 006*.sql
cat <<'SQL'
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@x', '{"name":"Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@x', '{"name":"Mohamed"}'),
  ('00000000-0000-0000-0000-00000000000c', 'c@x', '{"name":"Sara"}');
update profiles set approved = true;
update profiles set role = 'admin' where name = 'Admin';
insert into projects (owner_id, name, status, priority, type) select id, 'P', 'planning', 'low', 'internal' from profiles where name = 'Admin';
insert into tasks (project_id, title, status, priority, created_by) select 1, 'old', 'todo', 'low', id from profiles where name = 'Sara';
SQL
cat 010*.sql 011*.sql
cat <<'SQL'
create function pg_temp.login(who text, r text default 'authenticated') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', right('00000000-0000-0000-0000-00000000000' || who, 36), 'role', r)::text, true) $$;
create function pg_temp.expect(t int, want text) returns void language plpgsql as $$
declare got text := (select string_agg(concat_ws(':', coalesce(actor_name, '-'), field, coalesce(old_value, '-'), coalesce(new_value, '-')), ' ' order by id) from task_history where task_id = t);
begin if got is distinct from want then raise exception E'task %\n got: %\nwant: %', t, got, want; end if; end $$;

select pg_temp.expect(1, 'Sara:created:-:-');  -- backfill

-- Member: cannot claim someone else created it, cannot change the creator, cannot write history.
set local role authenticated;
select pg_temp.login('c');
insert into tasks (project_id, title, description, status, priority, created_by, assigned_to)
  values (1, 't', null, 'todo', 'low', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b');
update tasks set description = '', status = 'done' where id = 2;  -- null -> '' is not a change
do $$ begin
  begin update tasks set created_by = '00000000-0000-0000-0000-00000000000b' where id = 2; raise exception 'member changed creator';
  exception when raise_exception then if sqlerrm not like 'Only admins%' then raise; end if; end;
  begin insert into task_history (task_id, field) values (2, 'created'); raise exception 'member forged history';
  exception when insufficient_privilege then null; end;
end $$;
delete from task_history;
-- The header only counts for the service role.
select set_config('request.headers', '{"x-actor-id":"00000000-0000-0000-0000-00000000000b"}', true);
update tasks set priority = 'high' where id = 2;
select pg_temp.expect(2, 'Sara:created:-:- Sara:assigned_to:-:Mohamed Sara:status:todo:done Sara:priority:low:high');

-- Admin: may credit someone else, when creating or later.
select pg_temp.login('a');
insert into tasks (project_id, title, status, priority, created_by) values (1, 't', 'todo', 'low', '00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(3, 'Admin:created:-:- Admin:created_by:Admin:Mohamed');
update tasks set created_by = '00000000-0000-0000-0000-00000000000b' where id = 1;
select pg_temp.expect(1, 'Sara:created:-:- Admin:created_by:Sara:Mohamed');

-- /api/mcp: service role, person named in the header.
reset role; set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update tasks set assigned_to = '00000000-0000-0000-0000-00000000000c' where id = 3;
select pg_temp.expect(3, 'Admin:created:-:- Admin:created_by:Admin:Mohamed Mohamed:assigned_to:-:Sara');

-- Deleting a member keeps their name in history.
reset role; set local role authenticated;
select pg_temp.login('a');
select delete_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(3, 'Admin:created:-:- Admin:created_by:Admin:Mohamed Mohamed:assigned_to:-:Sara');
select pg_temp.expect(2, 'Sara:created:-:- Sara:assigned_to:-:Mohamed Sara:status:todo:done Sara:priority:low:high Admin:assigned_to:a deleted member:-');

-- Checklist: each step is in the history; deleting the task with steps still works.
insert into checklist_items (task_id, text) values (1, 'step');
update checklist_items set done = true;
update checklist_items set text = 'step 2';
delete from checklist_items;
select pg_temp.expect(1, 'Sara:created:-:- Admin:created_by:Sara:Mohamed Admin:checklist_added:-:step Admin:checklist_done:-:step Admin:checklist_removed:-:step 2');
insert into checklist_items (task_id, text) values (1, 'left over');
delete from tasks where id = 1;
do $$ begin if exists (select 1 from checklist_items) then raise exception 'steps outlived their task'; end if; end $$;
rollback;
SQL
} | docker exec -i devdb psql -U supabase_admin -d clickup_clone_test -v ON_ERROR_STOP=1 -q -o /dev/null
echo "history check ok"
