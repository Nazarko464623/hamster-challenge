-- SCRUM-64: players can delete their account from the app (required by Apple; promised in the Privacy Policy).
--
-- How it works in the app:
--   1. The app removes the player's own files from the battle-artwork bucket through the Storage API
--      (Supabase does not allow deleting storage files with SQL). The policy below allows a player
--      to delete files only in their own folder <user id>/...
--   2. The app calls delete_my_account(). It deletes the auth user; the profile, battles, entries,
--      votes and messages are removed with it (all foreign keys use on delete cascade).
--
-- Run in the Supabase SQL Editor after 20261207150000_check_avatar_url.sql. Safe to run more than once.

drop policy if exists "Users can delete their own battle artwork" on storage.objects;
create policy "Users can delete their own battle artwork"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'battle-artwork' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'sign in to delete your account.' using errcode = '42501';
  end if;

  -- only the signed-in player's own account, never anyone else's
  delete from auth.users where id = current_user_id;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
