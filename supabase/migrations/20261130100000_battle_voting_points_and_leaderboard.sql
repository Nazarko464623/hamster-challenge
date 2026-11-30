-- Battle duration is the entry period; voting starts at ends_at and lasts 24 hours.
-- Existing battles and their uploaded artwork are intentionally removed as requested.

alter table public.battle_entry_votes
  add column if not exists vote_type text not null default 'like';

alter table public.battle_entry_votes
  drop constraint if exists battle_entry_votes_vote_type_check;
alter table public.battle_entry_votes
  add constraint battle_entry_votes_vote_type_check check (vote_type in ('like', 'dislike'));

alter table public.profiles
  add column if not exists last_active_at timestamptz;

update public.profiles as profile
set last_active_at = coalesce(auth_user.last_sign_in_at, profile.created_at, now())
from auth.users as auth_user
where auth_user.id = profile.id
  and profile.last_active_at is null;

update public.profiles
set last_active_at = now()
where last_active_at is null;

alter table public.profiles
  alter column last_active_at set default now(),
  alter column last_active_at set not null;

create or replace function public.battle_status(
  battle_created_at timestamptz,
  battle_ends_at timestamptz,
  at_time timestamptz default now()
)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when at_time >= battle_ends_at + interval '24 hours' then 'ended'
    when at_time >= battle_ends_at then 'active'
    else 'open'
  end;
$$;

comment on function public.battle_status(timestamptz, timestamptz, timestamptz) is
  'Battle stage: open until ends_at, voting for the next 24 hours, then ended.';

create or replace view public.battles_with_status
with (security_invoker = true)
as
  select b.*, public.battle_status(b.created_at, b.ends_at) as status
  from public.battles b;

drop policy if exists "Players can vote on other entries in live battles" on public.battle_entry_votes;
drop policy if exists "Players can vote on other entries during voting" on public.battle_entry_votes;
create policy "Players can vote on other entries during voting"
  on public.battle_entry_votes for insert
  to authenticated
  with check (
    auth.uid() = voter_id
    and vote_type in ('like', 'dislike')
    and exists (
      select 1
      from public.battle_entries as entry
      join public.battles as battle on battle.id = entry.battle_id
      where entry.id = battle_entry_votes.entry_id
        and entry.creator_id <> auth.uid()
        and public.battle_status(battle.created_at, battle.ends_at) = 'active'
    )
  );

drop policy if exists "Players can update their own votes during voting" on public.battle_entry_votes;
create policy "Players can update their own votes during voting"
  on public.battle_entry_votes for update
  to authenticated
  using (
    auth.uid() = voter_id
    and exists (
      select 1
      from public.battle_entries as entry
      join public.battles as battle on battle.id = entry.battle_id
      where entry.id = battle_entry_votes.entry_id
        and entry.creator_id <> auth.uid()
        and public.battle_status(battle.created_at, battle.ends_at) = 'active'
    )
  )
  with check (
    auth.uid() = voter_id
    and vote_type in ('like', 'dislike')
    and exists (
      select 1
      from public.battle_entries as entry
      join public.battles as battle on battle.id = entry.battle_id
      where entry.id = battle_entry_votes.entry_id
        and entry.creator_id <> auth.uid()
        and public.battle_status(battle.created_at, battle.ends_at) = 'active'
    )
  );

drop policy if exists "Players can remove their own votes" on public.battle_entry_votes;
create policy "Players can remove their own votes"
  on public.battle_entry_votes for delete
  to authenticated
  using (
    auth.uid() = voter_id
    and exists (
      select 1
      from public.battle_entries as entry
      join public.battles as battle on battle.id = entry.battle_id
      where entry.id = battle_entry_votes.entry_id
        and public.battle_status(battle.created_at, battle.ends_at) = 'active'
    )
  );

grant update (entry_id, voter_id, vote_type) on public.battle_entry_votes to authenticated;
grant insert (entry_id, voter_id, vote_type) on public.battle_entry_votes to authenticated;

create or replace function public.touch_profile_activity()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to update profile activity.';
  end if;

  update public.profiles
  set last_active_at = now()
  where id = auth.uid();
end;
$$;

revoke all on function public.touch_profile_activity() from public, anon;
grant execute on function public.touch_profile_activity() to authenticated;

create or replace view public.player_battle_stats
with (security_invoker = true)
as
with entry_scores as (
  select
    entry.id,
    entry.battle_id,
    entry.creator_id,
    count(vote.entry_id) filter (where vote.vote_type = 'like') as likes,
    count(vote.entry_id) filter (where vote.vote_type = 'dislike') as dislikes,
    count(vote.entry_id) as total_votes,
    count(vote.entry_id) filter (where vote.vote_type = 'like')
      - count(vote.entry_id) filter (where vote.vote_type = 'dislike') as net_score
  from public.battle_entries as entry
  left join public.battle_entry_votes as vote on vote.entry_id = entry.id
  group by entry.id, entry.battle_id, entry.creator_id
),
ranked_entries as (
  select
    entry_scores.*,
    battle.ends_at + interval '24 hours' as results_at,
    count(*) over (partition by entry_scores.battle_id) as player_count,
    sum(entry_scores.total_votes) over (partition by entry_scores.battle_id) as battle_vote_count,
    rank() over (
      partition by entry_scores.battle_id
      order by entry_scores.net_score desc
    ) as best_rank,
    rank() over (
      partition by entry_scores.battle_id
      order by entry_scores.net_score asc
    ) as last_rank
  from entry_scores
  join public.battles as battle on battle.id = entry_scores.battle_id
  where public.battle_status(battle.created_at, battle.ends_at) = 'ended'
),
participant_points as (
  select
    ranked_entries.creator_id as player_id,
    ranked_entries.results_at,
    ranked_entries.best_rank,
    ranked_entries.last_rank,
    ranked_entries.battle_vote_count,
    (
      case
        when ranked_entries.battle_vote_count > 0 and ranked_entries.best_rank = 1 then 3
        else 0
      end
      + case when ranked_entries.likes > 0 then 1 else 0 end
      - case
        when ranked_entries.battle_vote_count > 0
          and ranked_entries.player_count > 1
          and ranked_entries.last_rank = 1 then 1
        else 0
      end
    ) as points
  from ranked_entries
),
completed_stats as (
  select
    player_id,
    sum(points) as points,
    sum(points) filter (where results_at >= now() - interval '7 days') as weekly_points,
    count(*) filter (where battle_vote_count > 0 and best_rank = 1) as wins,
    count(*) filter (where battle_vote_count > 0 and last_rank = 1) as last_places
  from participant_points
  group by player_id
),
entry_stats as (
  select
    creator_id as player_id,
    count(*) as entries_played,
    count(*) filter (where likes > 0) as entries_with_likes,
    sum(likes) as likes_received
  from entry_scores
  group by creator_id
),
vote_stats as (
  select
    voter_id as player_id,
    count(*) as votes_cast,
    count(*) filter (where vote_type = 'like') as likes_cast,
    count(*) filter (where vote_type = 'dislike') as dislikes_cast
  from public.battle_entry_votes
  group by voter_id
)
select
  profile.id,
  profile.nickname,
  profile.last_active_at,
  coalesce(completed_stats.points, 0) as points,
  coalesce(completed_stats.weekly_points, 0) as weekly_points,
  coalesce(completed_stats.wins, 0) as wins,
  coalesce(completed_stats.last_places, 0) as last_places,
  coalesce(entry_stats.entries_played, 0) as entries_played,
  coalesce(entry_stats.entries_with_likes, 0) as entries_with_likes,
  coalesce(entry_stats.likes_received, 0) as likes_received,
  coalesce(vote_stats.votes_cast, 0) as votes_cast,
  coalesce(vote_stats.likes_cast, 0) as likes_cast,
  coalesce(vote_stats.dislikes_cast, 0) as dislikes_cast
from public.profiles as profile
left join completed_stats on completed_stats.player_id = profile.id
left join entry_stats on entry_stats.player_id = profile.id
left join vote_stats on vote_stats.player_id = profile.id;

grant select on public.player_battle_stats to authenticated;

create or replace view public.active_player_battle_stats
with (security_invoker = true)
as
  select *
  from public.player_battle_stats
  where last_active_at >= now() - interval '30 days';

grant select on public.active_player_battle_stats to authenticated;

create table if not exists public.battle_cleanup_runs (
  migration_name text primary key,
  completed_at timestamptz not null default now()
);
revoke all on public.battle_cleanup_runs from public, anon, authenticated;

do $$
declare
  should_clean boolean := false;
begin
  insert into public.battle_cleanup_runs (migration_name)
  values ('20261130100000_battle_voting_points_and_leaderboard')
  on conflict do nothing
  returning true into should_clean;

  if should_clean then
    -- Battle records cascade to entries and votes. Storage objects must be removed with the Storage API.
    delete from public.battles;
  end if;
end;
$$;

notify pgrst, 'reload schema';
