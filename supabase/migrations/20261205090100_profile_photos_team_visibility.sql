drop policy if exists "Users can view their own profile photos" on storage.objects;
create policy "Authenticated users can view profile photos"
on storage.objects for select to authenticated
using (bucket_id = 'avatars');
