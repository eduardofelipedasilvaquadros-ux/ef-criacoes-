-- =====================================================================
-- Logos das barbearias (Supabase Storage)
-- Bucket público "logos"; cada loja grava só na pasta com o próprio id:
--   logos/<barbearia_id>/logo.png
-- Rode depois do 001_estrutura.sql.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.pode_gravar_logo(pasta text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when pasta ~ '^[0-9a-f-]{36}$' then e_dono(pasta::uuid) else false end;
$$;
grant execute on function public.pode_gravar_logo(text) to authenticated;

drop policy if exists "dono envia logo" on storage.objects;
create policy "dono envia logo" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.pode_gravar_logo((storage.foldername(name))[1]));
drop policy if exists "dono troca logo" on storage.objects;
create policy "dono troca logo" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.pode_gravar_logo((storage.foldername(name))[1]));
drop policy if exists "dono apaga logo" on storage.objects;
create policy "dono apaga logo" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.pode_gravar_logo((storage.foldername(name))[1]));
