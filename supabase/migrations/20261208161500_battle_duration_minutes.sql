-- Store battle durations in minutes so short durations are supported.
-- Whole-day durations remain accepted for older clients.

alter table public.battles
  add column if not exists duration_minutes integer;

update public.battles
set duration_minutes = duration_days * 1440
where duration_minutes is null;

alter table public.battles
  alter column duration_minutes set not null;

alter table public.battles
  drop constraint if exists battles_duration_minutes_check;

alter table public.battles
  add constraint battles_duration_minutes_check check (
    duration_minutes between 10 and 10080
    and (duration_minutes % 1440 = 0 or duration_minutes in (10, 30, 60, 720))
  );

grant insert (duration_minutes) on public.battles to authenticated;

create or replace function public.prepare_new_battle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_duration_minutes integer;
begin
  perform public.enforce_rate_limit('battles', 'owner_id', 5, interval '1 hour', 'battles created');

  requested_duration_minutes := coalesce(new.duration_minutes, new.duration_days * 1440);
  if requested_duration_minutes < 10
    or requested_duration_minutes > 10080
    or (
      requested_duration_minutes % 1440 <> 0
      and requested_duration_minutes not in (10, 30, 60, 720)
    )
  then
    raise exception 'unsupported battle duration' using errcode = '22023';
  end if;

  new.duration_minutes := requested_duration_minutes;
  new.duration_days := ceil(requested_duration_minutes::numeric / 1440)::integer;
  new.created_at := now();
  new.ends_at := new.created_at + make_interval(mins => requested_duration_minutes);
  return new;
end;
$$;
