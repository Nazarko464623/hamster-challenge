-- SCRUM-65: report content and block players (Apple requirement for apps with user content).
--
-- Reports: a player can report a battle entry, a battle, a message they received, or another
-- player's avatar or profile (nickname). The database works out who the author is, so a report
-- cannot be pointed at the wrong person. Up to 20 reports per hour per player.
--
-- Automatic hiding until a moderator looks at it (SCRUM-66 adds the moderator tools):
--   * one report "18+" (sexual content) hides the entry / battle / message, or removes the avatar;
--   * 3 reports from different players hide it for any other reason.
-- The player who reported something no longer sees it at once.
--
-- Blocks: a blocked player cannot message you, and you no longer see their battles, entries
-- and messages. Blocking works both ways for messages.
--
-- Run in the Supabase SQL Editor after 20261207160000_delete_account.sql. Safe to run more than once.

-- ---------------------------------------------------------------------------------------------
-- Hidden content
-- ---------------------------------------------------------------------------------------------
alter table public.battles add column if not exists hidden_at timestamptz;
alter table public.battle_entries add column if not exists hidden_at timestamptz;
alter table public.messages add column if not exists hidden_at timestamptz;

-- ---------------------------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------------------------
create table if not exists public.player_blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint player_blocks_not_self check (blocker_id <> blocked_id)
);

alter table public.player_blocks enable row level security;
revoke all on public.player_blocks from anon, authenticated;
grant select, insert, delete on public.player_blocks to authenticated;

drop policy if exists "Players see their own blocks" on public.player_blocks;
create policy "Players see their own blocks"
  on public.player_blocks for select to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "Players can block others" on public.player_blocks;
create policy "Players can block others"
  on public.player_blocks for insert to authenticated
  with check (blocker_id = auth.uid());

drop policy if exists "Players can unblock" on public.player_blocks;
create policy "Players can unblock"
  on public.player_blocks for delete to authenticated
  using (blocker_id = auth.uid());

-- True when either player blocked the other (blocks are private, so this runs as the owner).
create or replace function public.is_blocked_between(first_player uuid, second_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.player_blocks b
    where (b.blocker_id = first_player and b.blocked_id = second_player)
       or (b.blocker_id = second_player and b.blocked_id = first_player)
  );
$$;

revoke all on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------------------------
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  content_type text not null check (content_type in ('entry', 'battle', 'message', 'avatar', 'profile')),
  content_id uuid,
  reason text not null check (reason in ('sexual', 'harassment', 'violence', 'spam', 'stolen', 'other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz
);

-- one report per player per piece of content
create unique index if not exists content_reports_one_per_reporter
  on public.content_reports (reporter_id, content_type, (coalesce(content_id, target_user_id)));
create index if not exists content_reports_open_idx
  on public.content_reports (status, created_at desc);
create index if not exists content_reports_target_idx
  on public.content_reports (target_user_id, created_at desc);

alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;
grant select, insert on public.content_reports to authenticated;

drop policy if exists "Players see their own reports" on public.content_reports;
create policy "Players see their own reports"
  on public.content_reports for select to authenticated
  using (reporter_id = auth.uid());

drop policy if exists "Players can report content" on public.content_reports;
create policy "Players can report content"
  on public.content_reports for insert to authenticated
  with check (reporter_id = auth.uid());

-- Fills in the author from the reported content and checks the report.
create or replace function public.prepare_content_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  new.reporter_id := auth.uid();
  if new.reporter_id is null then
    raise exception 'sign in to report content.' using errcode = '42501';
  end if;

  perform public.enforce_rate_limit('content_reports', 'reporter_id', 20, interval '1 hour', 'reports');

  if new.content_type = 'entry' then
    select creator_id into author from public.battle_entries where id = new.content_id;
  elsif new.content_type = 'battle' then
    select owner_id into author from public.battles where id = new.content_id;
  elsif new.content_type = 'message' then
    -- only messages you received
    select sender_id into author from public.messages
    where id = new.content_id and recipient_id = new.reporter_id;
  else
    -- avatar or profile: the reported player
    new.content_id := null;
    select id into author from public.profiles where id = new.target_user_id;
  end if;

  if author is null then
    raise exception 'this content cannot be reported.' using errcode = 'P0001';
  end if;
  if author = new.reporter_id then
    raise exception 'you cannot report yourself.' using errcode = 'P0001';
  end if;

  new.target_user_id := author;
  new.details := nullif(left(btrim(coalesce(new.details, '')), 500), '');
  new.status := 'open';
  new.created_at := now();
  new.reviewed_by := null;
  new.reviewed_at := null;
  return new;
end;
$$;

drop trigger if exists prepare_content_report on public.content_reports;
create trigger prepare_content_report
  before insert on public.content_reports
  for each row execute function public.prepare_content_report();

-- Hides content automatically. SCRUM-66 replaces this function to add automatic bans.
create or replace function public.apply_report_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reporters integer;
begin
  select count(distinct r.reporter_id) into reporters
  from public.content_reports r
  where r.content_type = new.content_type
    and coalesce(r.content_id, r.target_user_id) = coalesce(new.content_id, new.target_user_id)
    and r.status = 'open';

  if new.reason = 'sexual' or reporters >= 3 then
    perform public.hide_reported_content(new.content_type, new.content_id, new.target_user_id);
  end if;
  return null;
end;
$$;

create or replace function public.hide_reported_content(kind text, item uuid, author uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if kind = 'entry' then
    update public.battle_entries set hidden_at = coalesce(hidden_at, now()) where id = item;
  elsif kind = 'battle' then
    update public.battles set hidden_at = coalesce(hidden_at, now()) where id = item;
  elsif kind = 'message' then
    update public.messages set hidden_at = coalesce(hidden_at, now()) where id = item;
  elsif kind = 'avatar' then
    update auth.users set raw_user_meta_data = raw_user_meta_data - 'avatar_url' where id = author;
  end if;
end;
$$;

revoke all on function public.prepare_content_report() from public, anon, authenticated;
revoke all on function public.apply_report_rules() from public, anon, authenticated;
revoke all on function public.hide_reported_content(text, uuid, uuid) from public, anon, authenticated;

drop trigger if exists apply_report_rules on public.content_reports;
create trigger apply_report_rules
  after insert on public.content_reports
  for each row execute function public.apply_report_rules();

-- ---------------------------------------------------------------------------------------------
-- What players see. These are restrictive policies: they work on top of the existing ones.
-- ---------------------------------------------------------------------------------------------
drop policy if exists "Hide reported, hidden and blocked battles" on public.battles;
create policy "Hide reported, hidden and blocked battles"
  on public.battles as restrictive for select to authenticated
  using (
    (hidden_at is null or owner_id = auth.uid())
    and not exists (
      select 1 from public.player_blocks b
      where b.blocker_id = auth.uid() and b.blocked_id = battles.owner_id
    )
    and not exists (
      select 1 from public.content_reports r
      where r.reporter_id = auth.uid() and r.content_type = 'battle' and r.content_id = battles.id
    )
  );

drop policy if exists "Hide reported, hidden and blocked entries" on public.battle_entries;
create policy "Hide reported, hidden and blocked entries"
  on public.battle_entries as restrictive for select to authenticated
  using (
    (hidden_at is null or creator_id = auth.uid())
    and not exists (
      select 1 from public.player_blocks b
      where b.blocker_id = auth.uid() and b.blocked_id = battle_entries.creator_id
    )
    and not exists (
      select 1 from public.content_reports r
      where r.reporter_id = auth.uid() and r.content_type = 'entry' and r.content_id = battle_entries.id
    )
  );

drop policy if exists "Hide reported, hidden and blocked messages" on public.messages;
create policy "Hide reported, hidden and blocked messages"
  on public.messages as restrictive for select to authenticated
  using (
    (hidden_at is null or sender_id = auth.uid())
    and not exists (
      select 1 from public.player_blocks b
      where b.blocker_id = auth.uid() and b.blocked_id = messages.sender_id
    )
    and not exists (
      select 1 from public.content_reports r
      where r.reporter_id = auth.uid() and r.content_type = 'message' and r.content_id = messages.id
    )
  );

drop policy if exists "No messages between blocked players" on public.messages;
create policy "No messages between blocked players"
  on public.messages as restrictive for insert to authenticated
  with check (not public.is_blocked_between(sender_id, recipient_id));
