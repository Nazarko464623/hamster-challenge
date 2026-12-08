-- SCRUM-66: moderation. Moderators see what players do, review reports and punish rule breakers.
--
-- * moderators: who can moderate (Ivan and Nazar). Add a moderator by account id:
--     insert into public.moderators (user_id) values ('<user id>');
-- * activity_log: what players do (created a battle, submitted an entry, voted, sent a message,
--   reported, blocked, changed nickname, got punished). Message text is NOT stored.
--   Only moderators can read it. Entries older than 90 days are removed.
-- * player_sanctions: warnings and bans. A banned player cannot create battles, submit entries,
--   vote, send messages or upload files.
-- * automatic bans:
--     - 2 reports "18+" from different players about the same player within 7 days: ban until a
--       moderator reviews it;
--     - 5 reports from different players about the same player within 24 hours: ban for 24 hours.
-- * moderator functions used by the Moderation screen: get_moderation_queue, resolve_report,
--   punish_player, lift_sanction, get_activity, get_player_sanctions.
--
-- Run in the Supabase SQL Editor after 20261207170000_reports_and_blocks.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------------------------
-- Moderators
-- ---------------------------------------------------------------------------------------------
create table if not exists public.moderators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.moderators enable row level security;
revoke all on public.moderators from anon, authenticated;
grant select on public.moderators to authenticated;

drop policy if exists "Players can see who is a moderator" on public.moderators;
create policy "Players can see who is a moderator"
  on public.moderators for select to authenticated
  using (true);

create or replace function public.is_moderator(player uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select player is not null and exists (select 1 from public.moderators m where m.user_id = player);
$$;

revoke all on function public.is_moderator(uuid) from public, anon;
grant execute on function public.is_moderator(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Warnings and bans
-- ---------------------------------------------------------------------------------------------
create table if not exists public.player_sanctions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('warning', 'ban')),
  reason text not null check (char_length(reason) between 1 and 500),
  report_id uuid references public.content_reports (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null, -- null: automatic
  created_at timestamptz not null default now(),
  ends_at timestamptz,          -- ban: null = until a moderator lifts it
  needs_review boolean not null default false,
  seen_at timestamptz,          -- warning: when the player saw it
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id) on delete set null
);

create index if not exists player_sanctions_user_idx on public.player_sanctions (user_id, created_at desc);

alter table public.player_sanctions enable row level security;
revoke all on public.player_sanctions from anon, authenticated;
grant select on public.player_sanctions to authenticated;

drop policy if exists "Players see their own sanctions, moderators see all" on public.player_sanctions;
create policy "Players see their own sanctions, moderators see all"
  on public.player_sanctions for select to authenticated
  using (user_id = auth.uid() or public.is_moderator());

create or replace function public.is_banned(player uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.player_sanctions s
    where s.user_id = player
      and s.kind = 'ban'
      and s.revoked_at is null
      and (s.ends_at is null or s.ends_at > now())
  );
$$;

revoke all on function public.is_banned(uuid) from public, anon;
grant execute on function public.is_banned(uuid) to authenticated;

-- The player marks a warning as seen.
create or replace function public.acknowledge_warning(sanction_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.player_sanctions
  set seen_at = coalesce(seen_at, now())
  where id = sanction_id and user_id = auth.uid() and kind = 'warning';
$$;

revoke all on function public.acknowledge_warning(uuid) from public, anon;
grant execute on function public.acknowledge_warning(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Banned players cannot create anything (restrictive policies, on top of the existing ones)
-- ---------------------------------------------------------------------------------------------
drop policy if exists "Banned players cannot create battles" on public.battles;
create policy "Banned players cannot create battles"
  on public.battles as restrictive for insert to authenticated
  with check (not public.is_banned());

drop policy if exists "Banned players cannot submit entries" on public.battle_entries;
create policy "Banned players cannot submit entries"
  on public.battle_entries as restrictive for insert to authenticated
  with check (not public.is_banned());

drop policy if exists "Banned players cannot send messages" on public.messages;
create policy "Banned players cannot send messages"
  on public.messages as restrictive for insert to authenticated
  with check (not public.is_banned());

drop policy if exists "Banned players cannot vote" on public.battle_entry_votes;
create policy "Banned players cannot vote"
  on public.battle_entry_votes as restrictive for insert to authenticated
  with check (not public.is_banned());

drop policy if exists "Banned players cannot change votes" on public.battle_entry_votes;
create policy "Banned players cannot change votes"
  on public.battle_entry_votes as restrictive for update to authenticated
  using (not public.is_banned());

drop policy if exists "Banned players cannot upload files" on storage.objects;
create policy "Banned players cannot upload files"
  on storage.objects as restrictive for insert to authenticated
  with check (not public.is_banned());

-- ---------------------------------------------------------------------------------------------
-- Moderators see hidden, reported and blocked content
-- ---------------------------------------------------------------------------------------------
drop policy if exists "Hide reported, hidden and blocked battles" on public.battles;
create policy "Hide reported, hidden and blocked battles"
  on public.battles as restrictive for select to authenticated
  using (
    public.is_moderator()
    or (
      (hidden_at is null or owner_id = auth.uid())
      and not exists (
        select 1 from public.player_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = battles.owner_id
      )
      and not exists (
        select 1 from public.content_reports r
        where r.reporter_id = auth.uid() and r.content_type = 'battle' and r.content_id = battles.id
      )
    )
  );

drop policy if exists "Hide reported, hidden and blocked entries" on public.battle_entries;
create policy "Hide reported, hidden and blocked entries"
  on public.battle_entries as restrictive for select to authenticated
  using (
    public.is_moderator()
    or (
      (hidden_at is null or creator_id = auth.uid())
      and not exists (
        select 1 from public.player_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = battle_entries.creator_id
      )
      and not exists (
        select 1 from public.content_reports r
        where r.reporter_id = auth.uid() and r.content_type = 'entry' and r.content_id = battle_entries.id
      )
    )
  );

drop policy if exists "Moderators can read reports" on public.content_reports;
create policy "Moderators can read reports"
  on public.content_reports for select to authenticated
  using (public.is_moderator());

-- ---------------------------------------------------------------------------------------------
-- Activity log
-- ---------------------------------------------------------------------------------------------
create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  action text not null,
  target_type text,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
create index if not exists activity_log_user_idx on public.activity_log (user_id, created_at desc);

alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

drop policy if exists "Only moderators read the activity log" on public.activity_log;
create policy "Only moderators read the activity log"
  on public.activity_log for select to authenticated
  using (public.is_moderator());

create or replace function public.log_activity(
  player uuid,
  activity text,
  kind text default null,
  item uuid default null,
  extra jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if player is null then
    return;
  end if;
  insert into public.activity_log (user_id, action, target_type, target_id, details)
  values (player, activity, kind, item, coalesce(extra, '{}'::jsonb));

  -- keep the log for 90 days
  if random() < 0.01 then
    delete from public.activity_log where created_at < now() - interval '90 days';
  end if;
end;
$$;

revoke all on function public.log_activity(uuid, text, text, uuid, jsonb) from public, anon, authenticated;

create or replace function public.log_table_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'battles' then
    perform public.log_activity(new.owner_id, 'battle_created', 'battle', new.id,
      jsonb_build_object('title', left(new.title, 80), 'category', new.category));
  elsif tg_table_name = 'battle_entries' then
    perform public.log_activity(new.creator_id, 'entry_submitted', 'entry', new.id,
      jsonb_build_object('battle_id', new.battle_id));
  elsif tg_table_name = 'battle_entry_votes' then
    perform public.log_activity(new.voter_id, 'voted', 'entry', new.entry_id,
      jsonb_build_object('vote', new.vote_type));
  elsif tg_table_name = 'messages' then
    -- who wrote to whom, never the text
    perform public.log_activity(new.sender_id, 'message_sent', 'player', new.recipient_id, '{}'::jsonb);
  elsif tg_table_name = 'content_reports' then
    perform public.log_activity(new.reporter_id, 'report_sent', new.content_type,
      coalesce(new.content_id, new.target_user_id),
      jsonb_build_object('reason', new.reason, 'against', new.target_user_id));
  elsif tg_table_name = 'player_blocks' then
    perform public.log_activity(new.blocker_id, 'player_blocked', 'player', new.blocked_id, '{}'::jsonb);
  elsif tg_table_name = 'profiles' then
    if tg_op = 'UPDATE' and new.nickname is distinct from old.nickname then
      perform public.log_activity(new.id, 'nickname_changed', 'player', new.id,
        jsonb_build_object('from', old.nickname, 'to', new.nickname));
    elsif tg_op = 'INSERT' then
      perform public.log_activity(new.id, 'signed_up', 'player', new.id,
        jsonb_build_object('nickname', new.nickname));
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.log_table_activity() from public, anon, authenticated;

drop trigger if exists log_activity on public.battles;
create trigger log_activity after insert on public.battles
  for each row execute function public.log_table_activity();
drop trigger if exists log_activity on public.battle_entries;
create trigger log_activity after insert on public.battle_entries
  for each row execute function public.log_table_activity();
drop trigger if exists log_activity on public.battle_entry_votes;
create trigger log_activity after insert or update of vote_type on public.battle_entry_votes
  for each row execute function public.log_table_activity();
drop trigger if exists log_activity on public.messages;
create trigger log_activity after insert on public.messages
  for each row execute function public.log_table_activity();
drop trigger if exists log_activity on public.content_reports;
create trigger log_activity after insert on public.content_reports
  for each row execute function public.log_table_activity();
drop trigger if exists log_activity on public.player_blocks;
create trigger log_activity after insert on public.player_blocks
  for each row execute function public.log_table_activity();
drop trigger if exists log_activity on public.profiles;
create trigger log_activity after insert or update of nickname on public.profiles
  for each row execute function public.log_table_activity();

-- ---------------------------------------------------------------------------------------------
-- Sanctions (used by moderators and by the automatic rules)
-- ---------------------------------------------------------------------------------------------
create or replace function public.add_sanction(
  player uuid,
  sanction_kind text,
  sanction_reason text,
  until timestamptz,
  by_moderator uuid,
  from_report uuid default null,
  review boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  insert into public.player_sanctions (user_id, kind, reason, report_id, created_by, ends_at, needs_review)
  values (player, sanction_kind, left(sanction_reason, 500), from_report, by_moderator, until, review)
  returning id into new_id;

  perform public.log_activity(player,
    case when sanction_kind = 'warning' then 'warned' else 'banned' end,
    'sanction', new_id,
    jsonb_build_object('reason', left(sanction_reason, 120), 'until', until,
                       'automatic', by_moderator is null));
  return new_id;
end;
$$;

revoke all on function public.add_sanction(uuid, text, text, timestamptz, uuid, uuid, boolean)
  from public, anon, authenticated;

-- Replaces the SCRUM-65 version: hides content and adds automatic bans.
create or replace function public.apply_report_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reporters integer;
  sexual_reporters integer;
  recent_reporters integer;
begin
  select count(distinct r.reporter_id) into reporters
  from public.content_reports r
  where r.content_type = new.content_type
    and coalesce(r.content_id, r.target_user_id) = coalesce(new.content_id, new.target_user_id)
    and r.status = 'open';

  if new.reason = 'sexual' or reporters >= 3 then
    perform public.hide_reported_content(new.content_type, new.content_id, new.target_user_id);
  end if;

  -- moderators are never banned automatically
  if public.is_moderator(new.target_user_id) or public.is_banned(new.target_user_id) then
    return null;
  end if;

  select count(distinct r.reporter_id) into sexual_reporters
  from public.content_reports r
  where r.target_user_id = new.target_user_id
    and r.reason = 'sexual'
    and r.status <> 'dismissed'
    and r.created_at > now() - interval '7 days';

  if sexual_reporters >= 2 then
    perform public.add_sanction(new.target_user_id, 'ban',
      'Automatic: 18+ content reported by ' || sexual_reporters || ' players. Waiting for a moderator.',
      null, null, new.id, true);
    return null;
  end if;

  select count(distinct r.reporter_id) into recent_reporters
  from public.content_reports r
  where r.target_user_id = new.target_user_id
    and r.status <> 'dismissed'
    and r.created_at > now() - interval '24 hours';

  if recent_reporters >= 5 then
    perform public.add_sanction(new.target_user_id, 'ban',
      'Automatic: reported by ' || recent_reporters || ' players in 24 hours.',
      now() + interval '24 hours', null, new.id, true);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Moderator functions (each checks that the caller is a moderator)
-- ---------------------------------------------------------------------------------------------
create or replace function public.require_moderator()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_moderator() then
    raise exception 'only moderators can do this.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.require_moderator() from public, anon, authenticated;

-- Open reports with what was reported, newest first.
create or replace function public.get_moderation_queue(include_closed boolean default false)
returns table (
  report_id uuid,
  created_at timestamptz,
  status text,
  reason text,
  details text,
  content_type text,
  content_id uuid,
  reporter_id uuid,
  reporter_name text,
  target_user_id uuid,
  target_name text,
  preview_text text,
  preview_url text,
  content_hidden boolean,
  reports_on_content bigint,
  reports_on_player bigint,
  player_banned boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_moderator();
  return query
  select
    r.id, r.created_at, r.status, r.reason, r.details, r.content_type, r.content_id,
    r.reporter_id, reporter.nickname, r.target_user_id, target.nickname,
    case r.content_type
      when 'battle' then (select b.title from public.battles b where b.id = r.content_id)
      when 'message' then (select m.body from public.messages m where m.id = r.content_id)
      when 'profile' then target.nickname
      else null
    end,
    case r.content_type
      when 'entry' then (select e.artwork_url from public.battle_entries e where e.id = r.content_id)
      when 'avatar' then (select u.raw_user_meta_data ->> 'avatar_url' from auth.users u where u.id = r.target_user_id)
      else null
    end,
    case r.content_type
      when 'entry' then (select e.hidden_at is not null from public.battle_entries e where e.id = r.content_id)
      when 'battle' then (select b.hidden_at is not null from public.battles b where b.id = r.content_id)
      when 'message' then (select m.hidden_at is not null from public.messages m where m.id = r.content_id)
      else false
    end,
    (select count(*) from public.content_reports x
      where x.content_type = r.content_type
        and coalesce(x.content_id, x.target_user_id) = coalesce(r.content_id, r.target_user_id)),
    (select count(*) from public.content_reports x where x.target_user_id = r.target_user_id),
    public.is_banned(r.target_user_id)
  from public.content_reports r
  join public.profiles reporter on reporter.id = r.reporter_id
  join public.profiles target on target.id = r.target_user_id
  where include_closed or r.status = 'open'
  order by (r.reason = 'sexual') desc, r.created_at desc
  limit 200;
end;
$$;

-- decision: 'dismiss' (nothing wrong, show the content again) or 'remove' (keep it hidden)
create or replace function public.resolve_report(report uuid, decision text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.content_reports;
begin
  perform public.require_moderator();
  select * into r from public.content_reports where id = report;
  if r.id is null then
    raise exception 'report not found.' using errcode = 'P0001';
  end if;
  if decision not in ('dismiss', 'remove') then
    raise exception 'unknown decision.' using errcode = 'P0001';
  end if;

  if decision = 'remove' then
    perform public.hide_reported_content(r.content_type, r.content_id, r.target_user_id);
  else
    if r.content_type = 'entry' then
      update public.battle_entries set hidden_at = null where id = r.content_id;
    elsif r.content_type = 'battle' then
      update public.battles set hidden_at = null where id = r.content_id;
    elsif r.content_type = 'message' then
      update public.messages set hidden_at = null where id = r.content_id;
    end if;
  end if;

  -- all open reports about the same content get the same decision
  update public.content_reports x
  set status = case when decision = 'remove' then 'actioned' else 'dismissed' end,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where x.status = 'open'
    and x.content_type = r.content_type
    and coalesce(x.content_id, x.target_user_id) = coalesce(r.content_id, r.target_user_id);

  -- automatic bans that were waiting for this review
  if decision = 'dismiss' then
    update public.player_sanctions
    set revoked_at = now(), revoked_by = auth.uid()
    where user_id = r.target_user_id and needs_review and revoked_at is null and created_by is null;
  else
    update public.player_sanctions
    set needs_review = false
    where user_id = r.target_user_id and needs_review and revoked_at is null;
  end if;

  perform public.log_activity(auth.uid(), 'report_resolved', 'report', report,
    jsonb_build_object('decision', decision, 'player', r.target_user_id));
end;
$$;

-- penalty: 'warning', 'ban_24h', 'ban_7d', 'ban_forever'
create or replace function public.punish_player(
  player uuid,
  penalty text,
  penalty_reason text,
  report uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform public.require_moderator();
  if player = auth.uid() then
    raise exception 'you cannot punish yourself.' using errcode = 'P0001';
  end if;
  if public.is_moderator(player) then
    raise exception 'moderators cannot be punished here.' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(penalty_reason, ''))) = 0 then
    raise exception 'write the reason.' using errcode = 'P0001';
  end if;
  if penalty not in ('warning', 'ban_24h', 'ban_7d', 'ban_forever') then
    raise exception 'unknown penalty.' using errcode = 'P0001';
  end if;

  -- a new ban replaces the old one
  if penalty <> 'warning' then
    update public.player_sanctions
    set revoked_at = now(), revoked_by = auth.uid()
    where user_id = player and kind = 'ban' and revoked_at is null;
  end if;

  new_id := public.add_sanction(
    player,
    case when penalty = 'warning' then 'warning' else 'ban' end,
    btrim(penalty_reason),
    case penalty
      when 'warning' then null
      when 'ban_24h' then now() + interval '24 hours'
      when 'ban_7d' then now() + interval '7 days'
      when 'ban_forever' then null
      else null
    end,
    auth.uid(),
    report,
    false
  );
  return new_id;
end;
$$;

create or replace function public.lift_sanction(sanction uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  player uuid;
begin
  perform public.require_moderator();
  update public.player_sanctions
  set revoked_at = now(), revoked_by = auth.uid(), needs_review = false
  where id = sanction and revoked_at is null
  returning user_id into player;
  if player is not null then
    perform public.log_activity(auth.uid(), 'sanction_lifted', 'sanction', sanction,
      jsonb_build_object('player', player));
  end if;
end;
$$;

-- Activity log for everyone (player = null) or one player, newest first.
create or replace function public.get_activity(player uuid default null, max_rows integer default 200)
returns table (
  id bigint,
  created_at timestamptz,
  user_id uuid,
  nickname text,
  action text,
  target_type text,
  target_id uuid,
  target_name text,
  details jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_moderator();
  return query
  select
    a.id, a.created_at, a.user_id, p.nickname, a.action, a.target_type, a.target_id,
    case a.target_type
      when 'player' then (select t.nickname from public.profiles t where t.id = a.target_id)
      when 'battle' then (select b.title from public.battles b where b.id = a.target_id)
      else null
    end,
    a.details
  from public.activity_log a
  left join public.profiles p on p.id = a.user_id
  where player is null or a.user_id = player
  order by a.created_at desc
  limit least(greatest(coalesce(max_rows, 200), 1), 500);
end;
$$;

-- Warnings and bans of one player (or all active bans when player is null).
create or replace function public.get_player_sanctions(player uuid default null)
returns table (
  id uuid,
  user_id uuid,
  nickname text,
  kind text,
  reason text,
  created_at timestamptz,
  ends_at timestamptz,
  needs_review boolean,
  automatic boolean,
  moderator_name text,
  active boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_moderator();
  return query
  select
    s.id, s.user_id, p.nickname, s.kind, s.reason, s.created_at, s.ends_at, s.needs_review,
    s.created_by is null, m.nickname,
    s.revoked_at is null and (s.ends_at is null or s.ends_at > now()) and s.kind = 'ban'
  from public.player_sanctions s
  join public.profiles p on p.id = s.user_id
  left join public.profiles m on m.id = s.created_by
  where (player is not null and s.user_id = player)
     or (player is null and s.kind = 'ban' and s.revoked_at is null and (s.ends_at is null or s.ends_at > now()))
  order by s.created_at desc
  limit 200;
end;
$$;

revoke all on function public.get_moderation_queue(boolean) from public, anon;
revoke all on function public.resolve_report(uuid, text) from public, anon;
revoke all on function public.punish_player(uuid, text, text, uuid) from public, anon;
revoke all on function public.lift_sanction(uuid) from public, anon;
revoke all on function public.get_activity(uuid, integer) from public, anon;
revoke all on function public.get_player_sanctions(uuid) from public, anon;
grant execute on function public.get_moderation_queue(boolean) to authenticated;
grant execute on function public.resolve_report(uuid, text) to authenticated;
grant execute on function public.punish_player(uuid, text, text, uuid) to authenticated;
grant execute on function public.lift_sanction(uuid) to authenticated;
grant execute on function public.get_activity(uuid, integer) to authenticated;
grant execute on function public.get_player_sanctions(uuid) to authenticated;
