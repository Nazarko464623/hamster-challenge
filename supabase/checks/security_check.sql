-- SCRUM-53: security check for the real Supabase database.
--
-- How to use: Supabase -> SQL Editor -> paste this whole file -> Run.
-- The result is a table with PASS / FAIL / SKIP for every check.
--
-- The script changes nothing: test battles, entries and votes are created inside
-- a block that is always rolled back at the end.
-- Run it after all migrations in supabase/migrations have been applied.

drop table if exists pg_temp.security_check;
create temp table security_check (
  n serial,
  area text,
  check_name text,
  result text,
  details text
);

do $check$
<<test_block>>
declare
  u1 uuid;
  u2 uuid;
  battle_id uuid;
  entry_id uuid;
  stored_ends timestamptz;
  stored_created timestamptz;
  file_path text;
  url_prefix text := 'https://check.supabase.co/storage/v1/object/public/battle-artwork/';
  results text[] := '{}';
  bucket record;
begin
  -- ------------------------------------------------------------------ structure
  insert into security_check(area, check_name, result, details)
  select 'Structure', 'RLS is on for ' || t,
         case when c.relrowsecurity then 'PASS' else 'FAIL' end,
         case when c.relrowsecurity then '' else 'row level security is disabled' end
  from unnest(array['profiles', 'messages', 'battles', 'battle_entries', 'battle_entry_votes', 'content_reports', 'player_blocks', 'moderators', 'player_sanctions', 'activity_log']) as t
  left join pg_class c on c.relname = t and c.relnamespace = 'public'::regnamespace;

  insert into security_check(area, check_name, result, details)
  select 'Structure', 'Function/view exists: ' || o,
         case when ok then 'PASS' else 'FAIL' end,
         case when ok then '' else 'migration not applied' end
  from (values
    ('battle_status()', to_regprocedure('public.battle_status(timestamptz,timestamptz,timestamptz)') is not null),
    ('battles_with_status', to_regclass('public.battles_with_status') is not null),
    ('enforce_rate_limit()', exists (select 1 from pg_proc where proname = 'enforce_rate_limit')),
    ('is_safe_storage_path()', exists (select 1 from pg_proc where proname = 'is_safe_storage_path')),
    ('is_own_avatar_url()', exists (select 1 from pg_proc where proname = 'is_own_avatar_url'))
  ) as v(o, ok);

  insert into security_check(area, check_name, result, details)
  select 'Structure', 'Trigger exists: ' || tg,
         case when exists (select 1 from pg_trigger where tgname = tg and not tgisinternal) then 'PASS' else 'FAIL' end,
         ''
  from unnest(array['prepare_new_battle', 'check_new_battle_entry', 'check_new_message', 'check_avatar_url']) as tg;

  insert into security_check(area, check_name, result, details)
  values ('Structure', 'Votes allowed until battle ends (policy)',
    case when (
                select count(*) = 3
                from pg_policies
                where tablename = 'battle_entry_votes'
                  and policyname in (
                    'Players can vote on other entries before battle ends',
                    'Players can update their own votes before battle ends',
                    'Players can remove their own votes before battle ends'
                  )
              )
          and not exists (select 1 from pg_policies where tablename = 'battle_entry_votes'
                      and policyname = 'Players can vote on other entries during voting')
         then 'PASS' else 'FAIL' end,
    'needs 20261208160000_votes_until_battle_ends.sql');

  insert into security_check(area, check_name, result, details)
  values ('Structure', 'Battle duration is stored in minutes',
    case when exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'battles'
        and column_name = 'duration_minutes'
    ) then 'PASS' else 'FAIL' end,
    'needs 20261208161500_battle_duration_minutes.sql');

  insert into security_check(area, check_name, result, details)
  values ('Structure', 'Nobody can list all uploaded files',
    case when exists (select 1 from pg_policies where schemaname = 'storage'
                      and policyname = 'Anyone can view battle artwork')
         then 'FAIL' else 'PASS' end, '');

  select * into bucket from storage.buckets where id = 'battle-artwork';
  if bucket is null then
    insert into security_check(area, check_name, result, details)
    values ('Storage', 'battle-artwork bucket exists', 'FAIL', 'bucket not found');
  else
    insert into security_check(area, check_name, result, details) values
    ('Storage', 'File size limit is set',
      case when bucket.file_size_limit is not null and bucket.file_size_limit <= 50 * 1024 * 1024 then 'PASS' else 'FAIL' end,
      coalesce(round(bucket.file_size_limit / 1024.0 / 1024.0)::text || ' MB', 'no limit')),
    ('Storage', 'Videos can be uploaded',
      case when 'video/mp4' = any(bucket.allowed_mime_types) then 'PASS' else 'FAIL' end,
      'needs 20261126130000_allow_video_entries.sql'),
    ('Storage', 'HTML/SVG pages cannot be uploaded',
      case when bucket.allowed_mime_types is not null
                and not ('text/html' = any(bucket.allowed_mime_types))
                and not ('image/svg+xml' = any(bucket.allowed_mime_types))
           then 'PASS' else 'FAIL' end,
      coalesce(array_to_string(bucket.allowed_mime_types, ', '), 'any type allowed'));
  end if;

  -- ------------------------------------------------------------------ behaviour
  select id into u1 from auth.users order by created_at limit 1;
  select id into u2 from auth.users where id <> u1 order by created_at limit 1;

  if u1 is null or u2 is null then
    insert into security_check(area, check_name, result, details)
    values ('Behaviour', 'Attack tests', 'SKIP', 'need at least two registered users');
    return;
  end if;

  begin
    -- test data: one "uploaded" photo for each player
    file_path := u2::text || '/entries/security-check.jpg';
    insert into storage.objects (bucket_id, name, owner, owner_id) values
      ('battle-artwork', file_path, u2, u2::text),
      ('battle-artwork', u1::text || '/entries/security-check.jpg', u1, u1::text),
      ('battle-artwork', u2::text || '/../' || u1::text || '/entries/security-check.jpg', u2, u2::text);

    -- act as player 1, like the app does with its public key
    perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u1::text, true);
    execute 'set local role authenticated';

    -- 1. fake end date
    begin
      insert into public.battles (owner_id, title, category, duration_days, ends_at)
      values (u1, 'security check', 'Art', 2, '2999-01-01')
      returning id, created_at, ends_at into battle_id, stored_created, stored_ends;
      results := results || array['Battles', 'End date is set by the server, not the app',
        case when stored_ends - stored_created = interval '2 days' then 'PASS' else 'FAIL' end,
        'sent 2999-01-01, stored ' || to_char(stored_ends, 'YYYY-MM-DD')];
    exception when others then
      results := results || array['Battles', 'End date is set by the server, not the app', 'SKIP', sqlerrm];
    end;

    begin
      insert into public.battles (owner_id, title, category, duration_days, duration_minutes, ends_at)
      values (u1, 'short battle check', 'Art', 1, 10, '2999-01-01')
      returning created_at, ends_at into stored_created, stored_ends;
      results := results || array['Battles', '10-minute duration is set by the server',
        case when stored_ends - stored_created = interval '10 minutes' then 'PASS' else 'FAIL' end,
        ''];
    exception when others then
      results := results || array['Battles', '10-minute duration is set by the server', 'FAIL', sqlerrm];
    end;

    begin
      insert into public.battles (owner_id, title, category, duration_days, duration_minutes, ends_at)
      values (u1, 'invalid duration check', 'Art', 1, 20, '2999-01-01');
      results := results || array['Battles', 'Unsupported duration is rejected', 'FAIL', 'duration was accepted'];
    exception when others then
      results := results || array['Battles', 'Unsupported duration is rejected', 'PASS', ''];
    end;

    -- 2. create a battle for another player
    begin
      insert into public.battles (owner_id, title, category, duration_days, ends_at)
      values (u2, 'security check', 'Art', 2, now() + interval '2 days');
      results := results || array['Battles', 'Cannot create a battle as someone else', 'FAIL', 'insert was accepted'];
    exception when others then
      results := results || array['Battles', 'Cannot create a battle as someone else', 'PASS', ''];
    end;

    -- switch to player 2 for entries
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u2::text, true);
    execute 'set local role authenticated';

    -- 3. entry that links to another website
    begin
      insert into public.battle_entries (battle_id, creator_id, artwork_url)
      values (battle_id, u2, 'https://example.com/pixel.gif');
      results := results || array['Entries', 'Entry cannot link to another website', 'FAIL', 'insert was accepted'];
    exception when others then
      results := results || array['Entries', 'Entry cannot link to another website', 'PASS', ''];
    end;

    -- 4. entry pointing to a file that was never uploaded
    begin
      insert into public.battle_entries (battle_id, creator_id, artwork_url)
      values (battle_id, u2, url_prefix || u2::text || '/entries/not-uploaded.jpg');
      results := results || array['Entries', 'Entry must be a file the player uploaded', 'FAIL', 'insert was accepted'];
    exception when others then
      results := results || array['Entries', 'Entry must be a file the player uploaded', 'PASS', ''];
    end;

    -- 4b. path traversal: a file name that walks out of the player's folder
    begin
      insert into storage.objects (bucket_id, name, owner, owner_id)
      values ('battle-artwork', u2::text || '/../' || u1::text || '/entries/stolen.jpg', u2, u2::text);
      results := results || array['Storage', 'Upload name cannot contain ../', 'FAIL', 'upload was accepted'];
    exception when others then
      results := results || array['Storage', 'Upload name cannot contain ../', 'PASS', ''];
    end;

    -- 4c. path traversal: an entry that links to another player's photo through ../
    begin
      insert into public.battle_entries (battle_id, creator_id, artwork_url)
      values (battle_id, u2, url_prefix || u2::text || '/../' || u1::text || '/entries/security-check.jpg');
      results := results || array['Entries', 'Entry cannot reach another player''s photo via ../', 'FAIL', 'insert was accepted'];
    exception when others then
      results := results || array['Entries', 'Entry cannot reach another player''s photo via ../', 'PASS', ''];
    end;

    -- 5. valid entry, then a second one in the same battle
    begin
      insert into public.battle_entries (battle_id, creator_id, artwork_url)
      values (battle_id, u2, url_prefix || file_path)
      returning id into entry_id;
      results := results || array['Entries', 'Normal entry in an open battle works', 'PASS', ''];
      begin
        insert into public.battle_entries (battle_id, creator_id, artwork_url)
        values (battle_id, u2, url_prefix || file_path);
        results := results || array['Entries', 'Only one entry per player per battle', 'FAIL', 'second entry accepted'];
      exception when others then
        results := results || array['Entries', 'Only one entry per player per battle', 'PASS', ''];
      end;
    exception when others then
      results := results || array['Entries', 'Normal entry in an open battle works', 'FAIL', sqlerrm];
    end;

    if entry_id is not null then
      -- 6. self vote
      begin
        insert into public.battle_entry_votes (entry_id, voter_id) values (entry_id, u2);
        results := results || array['Votes', 'Cannot vote for your own entry', 'FAIL', 'vote accepted'];
      exception when others then
        results := results || array['Votes', 'Cannot vote for your own entry', 'PASS', ''];
      end;

      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', u1::text, true);
      execute 'set local role authenticated';

      -- 7. vote while entries are still open
      begin
        insert into public.battle_entry_votes (entry_id, voter_id) values (entry_id, u1);
        results := results || array['Votes', 'Voting works while entries are open', 'PASS', ''];
      exception when others then
        results := results || array['Votes', 'Voting works while entries are open', 'FAIL', sqlerrm];
      end;

      -- move the test battle into the Voting stage
      execute 'reset role';
      update public.battles
      set created_at = now() - interval '1.5 days', ends_at = now() - interval '30 minutes'
      where id = battle_id;
      execute 'set local role authenticated';

      -- 8. late entry while voting
      begin
        insert into public.battle_entries (battle_id, creator_id, artwork_url)
        values (battle_id, u1, url_prefix || u1::text || '/entries/security-check.jpg');
        results := results || array['Entries', 'No new entries during voting', 'FAIL', 'insert was accepted'];
      exception when others then
        results := results || array['Entries', 'No new entries during voting', 'PASS', ''];
      end;

      -- 9. a vote cast while entries were open can still be changed during voting
      begin
        update public.battle_entry_votes as vote
        set vote_type = 'dislike'
        where vote.entry_id = test_block.entry_id and vote.voter_id = u1;
        if found then
          results := results || array['Votes', 'Player can change vote during voting', 'PASS', ''];
        else
          results := results || array['Votes', 'Player can change vote during voting', 'FAIL', 'vote was not updated'];
        end if;
      exception when others then
        results := results || array['Votes', 'Player can change vote during voting', 'FAIL', sqlerrm];
      end;

      execute 'reset role';
      update public.battles
      set ends_at = now() - interval '25 hours'
      where id = battle_id;
      execute 'set local role authenticated';

      begin
        update public.battle_entry_votes as vote
        set vote_type = 'like'
        where vote.entry_id = test_block.entry_id and vote.voter_id = u1;
        if found then
          results := results || array['Votes', 'Cannot change vote after battle ends', 'FAIL', 'vote was updated'];
        else
          results := results || array['Votes', 'Cannot change vote after battle ends', 'PASS', ''];
        end if;
      exception when others then
        results := results || array['Votes', 'Cannot change vote after battle ends', 'PASS', ''];
      end;
    end if;

    -- avatar links (SCRUM-62), saved the way Supabase Auth saves a player's user data
    execute 'reset role';

    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
      || jsonb_build_object('avatar_url', 'https://tracker.example.com/pixel.gif')
    where id = u1;
    results := results || array['Avatars', 'Avatar cannot be a link to another website',
      case when (select raw_user_meta_data ->> 'avatar_url' from auth.users where id = u1) is null
           then 'PASS' else 'FAIL' end, ''];

    update auth.users
    set raw_user_meta_data = raw_user_meta_data
      || jsonb_build_object('avatar_url', url_prefix || u2::text || '/avatars/security-check.jpg')
    where id = u1;
    results := results || array['Avatars', 'Avatar cannot be another player''s photo',
      case when (select raw_user_meta_data ->> 'avatar_url' from auth.users where id = u1) is null
           then 'PASS' else 'FAIL' end, ''];

    update auth.users
    set raw_user_meta_data = raw_user_meta_data
      || jsonb_build_object('avatar_url', url_prefix || u1::text || '/avatars/../entries/security-check.jpg')
    where id = u1;
    results := results || array['Avatars', 'Avatar link cannot contain ../',
      case when (select raw_user_meta_data ->> 'avatar_url' from auth.users where id = u1) is null
           then 'PASS' else 'FAIL' end, ''];

    update auth.users
    set raw_user_meta_data = raw_user_meta_data
      || jsonb_build_object('avatar_url', url_prefix || u1::text || '/avatars/security-check.jpg')
    where id = u1;
    results := results || array['Avatars', 'Player can set their own uploaded avatar',
      case when (select raw_user_meta_data ->> 'avatar_url' from auth.users where id = u1)
                = url_prefix || u1::text || '/avatars/security-check.jpg'
           then 'PASS' else 'FAIL' end, ''];

    -- reports and blocks (SCRUM-65)
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u2::text, true);
    execute 'set local role authenticated';
    begin
      insert into public.player_blocks (blocked_id) values (u1);
      results := results || array['Blocks', 'Player can block another player', 'PASS', ''];
    exception when others then
      results := results || array['Blocks', 'Player can block another player', 'FAIL', sqlerrm];
    end;

    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u1::text, true);
    execute 'set local role authenticated';
    begin
      insert into public.messages (sender_id, recipient_id, body) values (u1, u2, 'security check');
      results := results || array['Blocks', 'Blocked player cannot send messages', 'FAIL', 'message was sent'];
    exception when others then
      results := results || array['Blocks', 'Blocked player cannot send messages', 'PASS', ''];
    end;

    begin
      insert into public.content_reports (content_type, target_user_id, reason) values ('profile', u1, 'spam');
      results := results || array['Reports', 'Player cannot report themselves', 'FAIL', 'report was accepted'];
    exception when others then
      results := results || array['Reports', 'Player cannot report themselves', 'PASS', ''];
    end;

    begin
      insert into public.content_reports (content_type, target_user_id, reason) values ('profile', u2, 'spam');
      results := results || array['Reports', 'Player can report another player',
        case when exists (select 1 from public.content_reports where reporter_id = u1 and target_user_id = u2)
             then 'PASS' else 'FAIL' end, ''];
    exception when others then
      results := results || array['Reports', 'Player can report another player', 'FAIL', sqlerrm];
    end;

    -- moderation (SCRUM-66): ordinary players cannot read the log or punish anyone
    begin
      perform 1 from public.get_activity();
      results := results || array['Moderation', 'Players cannot read the activity log', 'FAIL', 'log was returned'];
    exception when others then
      results := results || array['Moderation', 'Players cannot read the activity log',
        case when public.is_moderator() then 'SKIP' else 'PASS' end,
        case when public.is_moderator() then 'first player is a moderator' else '' end];
    end;

    begin
      perform public.punish_player(u2, 'ban_forever', 'security check');
      results := results || array['Moderation', 'Players cannot ban others',
        case when public.is_moderator() then 'SKIP' else 'FAIL' end,
        case when public.is_moderator() then 'first player is a moderator' else 'ban was accepted' end];
    exception when others then
      results := results || array['Moderation', 'Players cannot ban others', 'PASS', ''];
    end;

    -- throw everything away
    raise exception using errcode = 'P0X01', message = 'rollback security check data';
  exception when sqlstate 'P0X01' then
    null;
  end;

  execute 'reset role';
  for i in 1 .. coalesce(array_length(results, 1), 0) / 4 loop
    insert into security_check(area, check_name, result, details)
    values (results[i * 4 - 3], results[i * 4 - 2], results[i * 4 - 1], results[i * 4]);
  end loop;
end
$check$;

select area, check_name, result, details from security_check order by n;
