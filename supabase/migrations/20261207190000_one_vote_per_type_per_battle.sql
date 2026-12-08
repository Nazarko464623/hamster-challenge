-- Each voter may cast at most one like and one dislike in a battle.
-- Keep the battle id on the vote row so PostgreSQL can enforce this with
-- partial unique indexes.

alter table public.battle_entry_votes
  add column if not exists battle_id uuid;

update public.battle_entry_votes as vote
set battle_id = entry.battle_id
from public.battle_entries as entry
where entry.id = vote.entry_id
  and vote.battle_id is null;

create or replace function public.set_battle_entry_vote_battle_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select entry.battle_id
	into new.battle_id
  from public.battle_entries as entry
  where entry.id = new.entry_id;

  if new.battle_id is null then
	raise exception 'Battle entry does not exist.';
  end if;

  return new;
end;
$$;

drop trigger if exists set_battle_entry_vote_battle_id on public.battle_entry_votes;
create trigger set_battle_entry_vote_battle_id
before insert or update of entry_id on public.battle_entry_votes
for each row
execute function public.set_battle_entry_vote_battle_id();

-- Keep the oldest existing vote of each type if data predates this rule.
with ranked_votes as (
  select
	ctid,
	row_number() over (
	  partition by voter_id, battle_id, vote_type
	  order by created_at, entry_id
	) as vote_number
  from public.battle_entry_votes
  where battle_id is not null
)
delete from public.battle_entry_votes as vote
using ranked_votes
where vote.ctid = ranked_votes.ctid
  and ranked_votes.vote_number > 1;

alter table public.battle_entry_votes
  alter column battle_id set not null;

alter table public.battle_entry_votes
  drop constraint if exists battle_entry_votes_battle_id_fkey;
alter table public.battle_entry_votes
  add constraint battle_entry_votes_battle_id_fkey
  foreign key (battle_id) references public.battles (id) on delete cascade;

create unique index if not exists battle_entry_votes_one_like_per_battle_idx
  on public.battle_entry_votes (voter_id, battle_id)
  where vote_type = 'like';

create unique index if not exists battle_entry_votes_one_dislike_per_battle_idx
  on public.battle_entry_votes (voter_id, battle_id)
  where vote_type = 'dislike';

grant select (entry_id, voter_id, battle_id, vote_type, created_at)
  on public.battle_entry_votes to authenticated;
