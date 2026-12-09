-- Run after 007. User-chosen pictures: profiles.profile_picture (already exists) and projects.icon hold public URLs
-- of files in the public "icons" bucket: users/<user_id>/avatar.webp and projects/<project_id>/icon.webp.
alter table projects add column icon text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('icons', 'icons', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

-- Any approved member may set project icons; only you may write your own users/<id>/ folder.
create policy "icons write" on storage.objects for all to authenticated
  using (bucket_id = 'icons' and is_approved()
    and ((storage.foldername(name))[1] = 'projects' or (storage.foldername(name))[2] = auth.uid()::text))
  with check (bucket_id = 'icons' and is_approved()
    and ((storage.foldername(name))[1] = 'projects' or (storage.foldername(name))[2] = auth.uid()::text));
