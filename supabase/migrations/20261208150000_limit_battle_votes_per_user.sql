-- Limit voting to at most 1 like and 1 dislike per user per battle.
-- Run in the Supabase SQL Editor after 20261130100000_battle_voting_points_and_leaderboard.sql.
-- Safe to run multiple times. Existing historical rows are untouched; new/updated votes must obey the limit.

create index if not exists battle_entry_votes_voter_type_idx
  on public.battle_entry_votes (voter_id, vote_type, entry_id);

create or replace function public.enforce_battle_vote_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_battle_id uuid;
begin
  select entry.battle_id
  into target_battle_id
  from public.battle_entries as entry
  where entry.id = new.entry_id;

  if target_battle_id is null then
    raise exception 'Battle entry does not exist.' using errcode = 'P0001';
  end if;

  -- Serialize concurrent vote writes from the same user within the same battle.
  perform pg_advisory_xact_lock(
    hashtext(new.voter_id::text || ':' || target_battle_id::text)
  );

  if exists (
    select 1
    from public.battle_entry_votes as existing
    join public.battle_entries as existing_entry on existing_entry.id = existing.entry_id
    where existing.voter_id = new.voter_id
      and existing_entry.battle_id = target_battle_id
      and existing.vote_type = new.vote_type
      and existing.entry_id <> new.entry_id
  ) then
    if new.vote_type = 'like' then
      raise exception 'You can only give 1 like per battle.' using errcode = 'P0001';
    else
      raise exception 'You can only give 1 dislike per battle.' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_battle_vote_limit() from public, anon, authenticated;

drop trigger if exists enforce_battle_vote_limit on public.battle_entry_votes;
create trigger enforce_battle_vote_limit
  before insert or update of entry_id, voter_id, vote_type
  on public.battle_entry_votes
  for each row execute function public.enforce_battle_vote_limit();

notify pgrst, 'reload schema';
