-- SCRUM-57: block path traversal ("../") in uploaded file names and entry links.
--
-- A file named "<my id>/../<other id>/entries/photo.jpg" passed the upload rule (it only
-- checks the first folder), and an entry could link to it. Phones and browsers resolve the
-- "../", so the entry showed another player's photo as the attacker's own.
--
-- Run in the Supabase SQL Editor after the other migrations. Safe to run more than once.

create or replace function public.is_safe_storage_path(path text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select path is not null
     and path !~ '(^|/)\.\.?(/|$)'   -- no "." or ".." segments
     and path !~ '//'                -- no empty segments
     and path !~ '^/'                -- not absolute
     and path !~ '\\'                -- no backslashes
     and path !~ '%';                -- no URL-encoded tricks like %2e%2e
$$;

-- Uploads: own folder only, and no traversal in the name.
drop policy if exists "Authenticated users can upload battle artwork" on storage.objects;
create policy "Authenticated users can upload battle artwork"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'battle-artwork'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_safe_storage_path(name)
  );

-- Entries: the link must point at a clean path inside the player's own folder.
create or replace function public.check_entry_artwork_path()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_safe_storage_path(substring(new.artwork_url from '/battle-artwork/(.+)$')) then
    raise exception 'artwork must be a photo uploaded in the app.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists check_entry_artwork_path on public.battle_entries;
create trigger check_entry_artwork_path
  before insert or update of artwork_url on public.battle_entries
  for each row execute function public.check_entry_artwork_path();
