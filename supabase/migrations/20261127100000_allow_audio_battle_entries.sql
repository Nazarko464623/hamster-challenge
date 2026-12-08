alter table public.battle_entries
  drop constraint if exists battle_entries_media_type_check;

alter table public.battle_entries
  add constraint battle_entries_media_type_check
	check (media_type in ('image', 'video', 'audio'));

grant insert (battle_id, creator_id, artwork_url, media_type)
  on public.battle_entries to authenticated;
