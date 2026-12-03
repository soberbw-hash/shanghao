-- Preserve existing public avatars and close the authenticated upload/write paths.
drop policy if exists "users upload their own avatar" on storage.objects;
drop policy if exists "users update their own avatar" on storage.objects;
revoke update (avatar_url) on public.profiles from authenticated;
