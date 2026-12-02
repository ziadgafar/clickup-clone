-- Run after 006. Task images live in a private Storage bucket under "<task_id>/<file>".
-- No table: the folder listing is the source of truth (web UI and /api/mcp both list it).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-images', 'task-images', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

create policy "task images team access" on storage.objects for all to authenticated
  using (bucket_id = 'task-images' and is_approved())
  with check (bucket_id = 'task-images' and is_approved());
