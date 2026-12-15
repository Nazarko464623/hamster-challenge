-- SCRUM-75: the host can end their battle early ("End battle" button).
--
-- A battle goes open -> voting (24 hours after ends_at) -> ended, worked out from ends_at.
-- Players cannot change ends_at themselves (no update policy on battles), so ending early
-- goes through end_battle(): it moves ends_at 24 hours back, which makes the battle "ended"
-- right away. The winner and the leaderboard points are counted from the votes it has now.
--
-- Who can end a battle: its host, or a moderator. A banned player cannot.
-- A battle that has already ended cannot be ended again.
--
-- Run in the Supabase SQL Editor after 20261208161500_battle_duration_minutes.sql. Safe to run more than once.

create or replace function public.end_battle(target_battle uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  battle record;
  new_ends_at timestamptz := now() - interval '24 hours';
begin
  if current_user_id is null then
    raise exception 'sign in to end a battle.' using errcode = '42501';
  end if;

  if public.is_banned(current_user_id) then
    raise exception 'your account is blocked.' using errcode = '42501';
  end if;

  select id, owner_id, created_at, ends_at
  into battle
  from public.battles
  where id = target_battle
  for update;

  if not found then
    raise exception 'battle not found.' using errcode = 'P0002';
  end if;

  if battle.owner_id <> current_user_id and not public.is_moderator(current_user_id) then
    raise exception 'only the host can end this battle.' using errcode = '42501';
  end if;

  if public.battle_status(battle.created_at, battle.ends_at) = 'ended' then
    raise exception 'this battle has already ended.' using errcode = '22023';
  end if;

  update public.battles
  set ends_at = new_ends_at
  where id = target_battle;

  perform public.log_activity(
    current_user_id,
    'battle_ended',
    'battle',
    target_battle,
    jsonb_build_object('by_moderator', battle.owner_id <> current_user_id)
  );

  return new_ends_at;
end;
$$;

revoke all on function public.end_battle(uuid) from public, anon;
grant execute on function public.end_battle(uuid) to authenticated;
