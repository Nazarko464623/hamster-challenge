-- SCRUM-62: the avatar link must be a photo this player uploaded to our storage.
--
-- The app saves the avatar as avatar_url in the account's user data (auth.users.raw_user_meta_data).
-- Before this migration the database did not check it, so anyone with the public key could put any
-- link there: someone else's picture, shock content or a tracking pixel that loads for every player
-- who opens their profile or chat.
--
-- Now only links to the player's own folder in the battle-artwork bucket are kept:
--   https://<project>.supabase.co/storage/v1/object/public/battle-artwork/<user id>/avatars/<file>
-- (http://localhost or 127.0.0.1 is allowed for a local Supabase). Any other link is removed
-- from the user data, so the player simply has no avatar. Removing an avatar (null) still works.
--
-- Run in the Supabase SQL Editor after 20261202210000_block_path_traversal.sql. Safe to run more than once.
-- Existing avatars are not changed; the rule applies when an account's user data is saved.

create or replace function public.is_own_avatar_url(user_id uuid, url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select url is not null
    and url ~* (
      '^(https://[a-z0-9-]+\.supabase\.co|https?://(localhost|127\.0\.0\.1)(:[0-9]+)?)'
      || '/storage/v1/object/public/battle-artwork/'
      || user_id::text
      || '/avatars/[A-Za-z0-9._-]+$'
    )
    and public.is_safe_storage_path(substring(url from '/battle-artwork/(.+)$'));
$$;

create or replace function public.check_avatar_url()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  avatar text;
begin
  if new.raw_user_meta_data is null or not (new.raw_user_meta_data ? 'avatar_url') then
    return new;
  end if;

  avatar := new.raw_user_meta_data ->> 'avatar_url';
  if avatar is null or avatar = '' then
    return new; -- no avatar or avatar removed
  end if;

  if not public.is_own_avatar_url(new.id, avatar) then
    new.raw_user_meta_data := new.raw_user_meta_data - 'avatar_url';
  end if;
  return new;
end;
$$;

revoke all on function public.check_avatar_url() from public, anon, authenticated;

drop trigger if exists check_avatar_url on auth.users;
create trigger check_avatar_url
  before insert or update of raw_user_meta_data on auth.users
  for each row execute function public.check_avatar_url();
