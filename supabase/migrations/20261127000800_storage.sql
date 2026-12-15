-- ═════════════════════════════════════════════════════════════
-- NEUROTICA · 0008 · Storage buckets & policies
--   private-media  : photos (skin, outfits, clothing, food, plants, pets)
--   documents      : prescriptions, vet records, receipts (PDF/images)
--   public-assets  : app artwork (furniture, wallpapers) – read-only to users
-- Paths always start with the owner's user id: {user_id}/{kind}/{file}
-- Files are served with short-lived signed URLs, never public links.
-- ═════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('private-media', 'private-media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']),
  ('documents', 'documents', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('public-assets', 'public-assets', true, 5242880, array['image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

-- Owner-only access to the two private buckets.
create policy "private files: read own" on storage.objects for select to authenticated
  using (bucket_id in ('private-media', 'documents') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "private files: add own" on storage.objects for insert to authenticated
  with check (bucket_id in ('private-media', 'documents') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "private files: replace own" on storage.objects for update to authenticated
  using (bucket_id in ('private-media', 'documents') and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('private-media', 'documents') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "private files: delete own" on storage.objects for delete to authenticated
  using (bucket_id in ('private-media', 'documents') and (storage.foldername(name))[1] = (select auth.uid())::text);
-- public-assets: readable by anyone via the public URL; writes only via service role (no policy = denied).
