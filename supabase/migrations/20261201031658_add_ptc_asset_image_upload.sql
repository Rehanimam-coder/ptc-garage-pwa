alter table public.ptc_assets add column if not exists image_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ptc-asset-images', 'ptc-asset-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create policy "Public can view PTC asset images"
on storage.objects for select
using (bucket_id = 'ptc-asset-images');

create policy "Admins can upload PTC asset images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'ptc-asset-images'
  and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin' and p.is_active = true)
);

create policy "Admins can update PTC asset images"
on storage.objects for update to authenticated
using (
  bucket_id = 'ptc-asset-images'
  and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin' and p.is_active = true)
)
with check (
  bucket_id = 'ptc-asset-images'
  and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin' and p.is_active = true)
);

create policy "Admins can delete PTC asset images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'ptc-asset-images'
  and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin' and p.is_active = true)
);