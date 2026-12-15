-- Run after 008. The Databases page: each person's own Supabase accounts and notes.
-- Nobody else can read these rows through the app, admins included (there is no is_admin() exception on purpose).

-- token and cache are encrypted by /api/databases with TOKEN_KEY, which only exists in Vercel.
create table supabase_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  label text not null check (length(label) between 1 and 200),
  email text not null check (length(email) between 3 and 100),
  method text not null check (method in ('Email', 'GitHub', 'Google', 'SSO')),
  token text not null,
  cache text,
  created_at timestamptz not null default now(),
  unique (user_id, email)
);

-- Notes on a Supabase project. totals = this person turned on data totals for it.
create table supabase_projects (
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  ref text not null check (ref ~ '^[a-z]{20}$'),
  client text not null default '' check (length(client) <= 200),
  purpose text not null default '' check (length(purpose) <= 2000),
  totals boolean not null default false,
  primary key (user_id, ref)
);

-- Projects the connected accounts cannot see, written down by hand.
create table supabase_manual (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  name text not null check (length(name) between 1 and 200),
  client text not null default '' check (length(client) <= 200),
  owner text not null default '' check (length(owner) <= 200),
  login text not null default '' check (length(login) <= 200),
  purpose text not null default '' check (length(purpose) <= 2000)
);
create index on supabase_manual (user_id);

do $$
declare t text;
begin
  foreach t in array array['supabase_accounts', 'supabase_projects', 'supabase_manual'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "own rows" on %I for all to authenticated using (user_id = auth.uid() and is_approved()) with check (user_id = auth.uid() and is_approved())', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
