-- Allow votes while entries are open and during the Voting stage.
-- Keep votes immutable after the battle ends and prohibit self-voting.

comment on function public.battle_status(timestamptz, timestamptz, timestamptz) is
  'Battle stage: entries can be submitted and votes can be cast while open; voting continues for 24 hours after entries close, then results are final.';

drop policy if exists "Players can vote on other entries in live battles" on public.battle_entry_votes;
drop policy if exists "Players can vote on other entries during voting" on public.battle_entry_votes;
drop policy if exists "Players can vote on other entries before battle ends" on public.battle_entry_votes;
create policy "Players can vote on other entries before battle ends"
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
        and public.battle_status(battle.created_at, battle.ends_at) <> 'ended'
    )
  );

drop policy if exists "Players can update their own votes during voting" on public.battle_entry_votes;
drop policy if exists "Players can update their own votes before battle ends" on public.battle_entry_votes;
create policy "Players can update their own votes before battle ends"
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
        and public.battle_status(battle.created_at, battle.ends_at) <> 'ended'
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
        and public.battle_status(battle.created_at, battle.ends_at) <> 'ended'
    )
  );

drop policy if exists "Players can remove their own votes" on public.battle_entry_votes;
drop policy if exists "Players can remove their own votes before battle ends" on public.battle_entry_votes;
create policy "Players can remove their own votes before battle ends"
  on public.battle_entry_votes for delete
  to authenticated
  using (
    auth.uid() = voter_id
    and exists (
      select 1
      from public.battle_entries as entry
      join public.battles as battle on battle.id = entry.battle_id
      where entry.id = battle_entry_votes.entry_id
        and entry.creator_id <> auth.uid()
        and public.battle_status(battle.created_at, battle.ends_at) <> 'ended'
    )
  );
