-- Allow the battle owner to close the entry phase early and open the 24-hour voting phase immediately.
-- Run in the Supabase SQL Editor after 20261208150000_limit_battle_votes_per_user.sql.
-- Safe to run more than once.

create or replace function public.close_battle_entries(p_battle_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_battle record;
  current_stage text;
  closed_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Sign in to close battle entries.' using errcode = 'P0001';
  end if;

  select id, owner_id, created_at, ends_at
  into target_battle
  from public.battles
  where id = p_battle_id
  for update;

  if target_battle is null then
    raise exception 'Battle not found.' using errcode = 'P0001';
  end if;

  if target_battle.owner_id <> auth.uid() then
    raise exception 'Only the battle creator can close entries early.' using errcode = 'P0001';
  end if;

  current_stage := public.battle_status(target_battle.created_at, target_battle.ends_at, now());
  if current_stage <> 'open' then
    raise exception 'Entries are already closed for this battle.' using errcode = 'P0001';
  end if;

  closed_at := now();
  update public.battles
  set ends_at = closed_at
  where id = p_battle_id;

  return closed_at;
end;
$$;

revoke all on function public.close_battle_entries(uuid) from public, anon;
grant execute on function public.close_battle_entries(uuid) to authenticated;

notify pgrst, 'reload schema';
