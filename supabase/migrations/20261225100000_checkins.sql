-- M10 task 1: quest check-ins, the database (RK-176, RK-140, RK-145; D26, D28, D49).
-- docs/ARCHITECTURE.md §4 (quest_runs, checkins), §6 (Quest check-in) and §9 (anti-cheat).
--
-- A rider checks in at a quest's checkpoint with one GPS reading and a photo from the app's own
-- camera. start_checkin decides on the server: the quest open, the run the rider's, the order if
-- the quest has one, accuracy 50 m or better, within the checkpoint's radius (200 m at most), and
-- 20 tries an hour. It keeps only how far from the checkpoint the reading was and its accuracy,
-- never the position, and opens a 10-minute slot for the photo: <rider id>/<check-in id>.webp|.jpg
-- in the private checkin-photos bucket. finish_checkin needs the photo. Nothing the app sends says
-- a check-in is done.
--
-- Two flags, never shown as a failure and never taking points silently (task 5 reviews them):
-- `travel`, when this checkpoint is more than 1 km from the rider's previous check-in's and they
-- would have had to cover the straight line between them faster than 150 km/h (worked out from the
-- two checkpoints' own places, as no position is kept; never shown or rewarded, RK-150); and
-- `tries`, after 5 failed tries at this checkpoint in the last hour. A run whose checkpoints are all
-- done completes; with a flag it waits for review. Points come with task 3.
--
-- For now only the rider reads their runs, check-ins and photos. Others by "Who sees my quest
-- progress" come with the screens that show them (M11, M12); moderators with the review (task 5).

-- ---------- runs ----------
create table public.quest_runs (
  id uuid primary key default gen_random_uuid(),
  -- Quests with runs are archived, never deleted.
  quest_id uuid not null references public.quests (id) on delete restrict,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  review text not null default 'none' check (review in ('none', 'pending', 'approved', 'rejected')),
  -- One run per rider and quest, so its points come once (RK-140: it waits for another day).
  unique (quest_id, rider_id),
  check ((status = 'completed') = (completed_at is not null))
);

comment on table public.quest_runs is
  'A rider''s run of a quest (M10): one per rider and quest. Written only by start_quest, start_checkin, finish_checkin and abandon_quest; read by the rider.';

create index quest_runs_rider_idx on public.quest_runs (rider_id);

alter table public.quest_runs enable row level security;
revoke all on table public.quest_runs from public, anon, authenticated;
grant select on table public.quest_runs to authenticated;

create policy "Riders read their own quest runs"
  on public.quest_runs for select to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- check-ins ----------
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.quest_runs (id) on delete cascade,
  checkpoint_id uuid not null references public.quest_checkpoints (id) on delete restrict,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- How far from the checkpoint the reading was, and its accuracy. Never the position.
  distance_m smallint not null check (distance_m between 0 and 200),
  accuracy_m smallint not null check (accuracy_m between 1 and 50),
  status text not null default 'awaiting_photo'
    check (status in ('awaiting_photo', 'done', 'flagged', 'rejected', 'expired')),
  photo_path text,
  photo_due_by timestamptz not null,
  flags text[] not null default '{}' check (flags <@ array['travel', 'tries']),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  check (photo_path is null or photo_path ~ ('^' || rider_id::text || '/' || id::text || '\.(webp|jpg)$'))
);

comment on table public.checkins is
  'A check-in at a quest''s checkpoint (M10): the distance from it and the accuracy, never the position; a 10-minute slot for the photo. Written only by start_checkin and finish_checkin; read by the rider.';

-- At most one live check-in per run and checkpoint.
create unique index checkins_live_idx on public.checkins (run_id, checkpoint_id)
  where status in ('awaiting_photo', 'done', 'flagged');
create index checkins_rider_idx on public.checkins (rider_id, created_at);
create index checkins_checkpoint_idx on public.checkins (checkpoint_id);
create index checkins_reviewed_by_idx on public.checkins (reviewed_by);

alter table public.checkins enable row level security;
revoke all on table public.checkins from public, anon, authenticated;
grant select on table public.checkins to authenticated;

create policy "Riders read their own check-ins"
  on public.checkins for select to authenticated
  using (rider_id = (select auth.uid()));

-- Every try, for the limit (20 an hour) and the `tries` flag; gone after a day.
create table private.checkin_tries (
  id bigint generated always as identity primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  checkpoint_id uuid not null references public.quest_checkpoints (id) on delete cascade,
  tried_at timestamptz not null default now(),
  ok boolean not null
);

create index checkin_tries_rider_idx on private.checkin_tries (rider_id, tried_at);
create index checkin_tries_checkpoint_idx on private.checkin_tries (checkpoint_id);

alter table private.checkin_tries enable row level security;
revoke all on table private.checkin_tries from public, anon, authenticated, service_role;

-- ---------- the photos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('checkin-photos', 'checkin-photos', false, 1572864, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Whether the signed-in rider may upload this file now: <their id>/<check-in id>.webp|.jpg for a
-- check-in of theirs waiting for its photo, before its slot closes, and no file for it yet.
create function private.checkin_photo_slot(name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  parts text[] := regexp_match(
    checkin_photo_slot.name,
    '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(webp|jpg)$'
  );
begin
  if me is null or parts is null or parts[1] <> me::text then
    return false;
  end if;
  return exists (
      select 1 from public.checkins c
      where c.id = parts[2]::uuid
        and c.rider_id = me
        and c.status = 'awaiting_photo'
        and c.photo_due_by > now()
    )
    and not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'checkin-photos' and o.name like me::text || '/' || parts[2] || '.%'
    )
    and exists (select 1 from public.profiles p where p.id = me);
end;
$$;

create policy "Riders add a check-in photo in its slot"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'checkin-photos' and private.checkin_photo_slot(name));

create policy "Riders see their own check-in photos"
  on storage.objects for select to authenticated
  using (bucket_id = 'checkin-photos' and split_part(name, '/', 1) = (select auth.uid())::text);

-- The rider may delete a photo; the check-in stays done (D28).
create policy "Riders delete their own check-in photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'checkin-photos' and split_part(name, '/', 1) = (select auth.uid())::text);

-- No update rule: a photo is never changed or moved.

-- ---------- starting ----------
-- Whether a quest takes new runs today: published, and within its dates (Riga's day).
create function private.quest_open(quest uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.quests q
    where q.id = quest_open.quest
      and q.status = 'published'
      and (q.available_from is null or q.available_from <= (now() at time zone 'Europe/Riga')::date)
      and (q.available_until is null or q.available_until >= (now() at time zone 'Europe/Riga')::date)
  )
$$;

-- Start (or take up again) a quest: answers the run. Errors: quest.closed (22023: not published,
-- or outside its dates), quest.done (22023: completed already).
create function public.start_quest(quest uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  run public.quest_runs%rowtype;
  had boolean;
begin
  select * into run from public.quest_runs r
  where r.quest_id = start_quest.quest and r.rider_id = me
  for update;
  had := found;
  if had and run.status = 'completed' then
    raise exception 'quest.done' using errcode = '22023';
  end if;
  if had and run.status = 'active' then
    return run.id;
  end if;
  -- New, or taken up again after it was left: only while the quest is open.
  if not private.quest_open(start_quest.quest) then
    raise exception 'quest.closed' using errcode = '22023';
  end if;
  if had then
    update public.quest_runs r set status = 'active' where r.id = run.id;
    return run.id;
  end if;
  insert into public.quest_runs (quest_id, rider_id) values (start_quest.quest, me)
  returning id into run.id;
  return run.id;
end;
$$;

-- Leave a quest for now; its check-ins stay, and start_quest takes it up again. Answers 'left' or
-- 'not_found' (no active run).
create function public.abandon_quest(quest uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.quest_runs r set status = 'abandoned'
  where r.quest_id = abandon_quest.quest
    and r.rider_id = (select auth.uid())
    and r.status = 'active';
  return case when found then 'left' else 'not_found' end;
end;
$$;

-- ---------- checking in ----------
-- One reading at a checkpoint. Answers one row: result 'ok' (with the check-in and when its photo
-- slot closes), 'too_far' (with how far), 'poor_accuracy', 'out_of_order', 'already',
-- 'too_many_tries' or 'closed'. Only an 'ok' keeps anything about the reading: its distance and
-- accuracy. Errors: checkin.place (22023: no such reading), checkin.checkpoint (P0002).
create function public.start_checkin(
  checkpoint uuid,
  lat double precision,
  lng double precision,
  accuracy double precision
)
returns table (result text, checkin uuid, photo_due_by timestamptz, distance_m integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  cp public.quest_checkpoints%rowtype;
  q public.quests%rowtype;
  run public.quest_runs%rowtype;
  here extensions.geography;
  far integer;
  prev public.checkins%rowtype;
  prev_place extensions.geography;
  marks text[] := '{}';
  new_checkin uuid;
  due timestamptz := now() + interval '10 minutes';
begin
  if start_checkin.lat is null or start_checkin.lng is null or start_checkin.accuracy is null
     or start_checkin.lat not between -90 and 90 or start_checkin.lng not between -180 and 180
     or start_checkin.accuracy <= 0
     or start_checkin.lat = 'NaN' or start_checkin.lng = 'NaN' or start_checkin.accuracy = 'NaN' then
    raise exception 'checkin.place' using errcode = '22023';
  end if;
  -- One check-in at a time per rider: the limits and the order can't be raced.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('checkin:' || me::text, 0));

  select * into cp from public.quest_checkpoints c where c.id = start_checkin.checkpoint;
  if not found then
    raise exception 'checkin.checkpoint' using errcode = 'P0002';
  end if;
  select * into q from public.quests x where x.id = cp.quest_id;

  if (
    select count(*) from private.checkin_tries t
    where t.rider_id = me and t.tried_at > now() - interval '1 hour'
  ) >= 20 then
    return query select 'too_many_tries'::text, null::uuid, null::timestamptz, null::integer;
    return;
  end if;

  -- The run: the rider's own, active; a new one only while the quest is open. A run already going
  -- finishes on its quest even if a newer version replaced it.
  select * into run from public.quest_runs r where r.quest_id = q.id and r.rider_id = me;
  if not found then
    if not private.quest_open(q.id) then
      return query select 'closed'::text, null::uuid, null::timestamptz, null::integer;
      return;
    end if;
    insert into public.quest_runs (quest_id, rider_id) values (q.id, me) returning * into run;
  elsif run.status = 'abandoned' and private.quest_open(q.id) then
    update public.quest_runs r set status = 'active' where r.id = run.id;
  elsif run.status <> 'active'
     or q.status not in ('published', 'archived')
     or (q.available_until is not null and q.available_until < (now() at time zone 'Europe/Riga')::date) then
    return query select (case when run.status = 'completed' then 'already' else 'closed' end)::text,
      null::uuid, null::timestamptz, null::integer;
    return;
  end if;

  -- A slot that ran out is over; a live one is replaced by this reading.
  update public.checkins c set status = 'expired'
  where c.run_id = run.id and c.status = 'awaiting_photo'
    and (c.photo_due_by <= now() or c.checkpoint_id = cp.id);
  if exists (
    select 1 from public.checkins c
    where c.run_id = run.id and c.checkpoint_id = cp.id and c.status in ('done', 'flagged')
  ) then
    return query select 'already'::text, null::uuid, null::timestamptz, null::integer;
    return;
  end if;
  if q.in_order and exists (
    select 1 from public.quest_checkpoints c
    where c.quest_id = q.id and c.position < cp.position
      and not exists (
        select 1 from public.checkins x
        where x.run_id = run.id and x.checkpoint_id = c.id and x.status in ('done', 'flagged')
      )
  ) then
    return query select 'out_of_order'::text, null::uuid, null::timestamptz, null::integer;
    return;
  end if;

  if start_checkin.accuracy > 50 then
    insert into private.checkin_tries (rider_id, checkpoint_id, ok) values (me, cp.id, false);
    return query select 'poor_accuracy'::text, null::uuid, null::timestamptz, null::integer;
    return;
  end if;
  here := extensions.st_setsrid(extensions.st_makepoint(start_checkin.lng, start_checkin.lat), 4326)::extensions.geography;
  far := round(extensions.st_distance(cp.location, here))::integer;
  if far > cp.radius_m then
    insert into private.checkin_tries (rider_id, checkpoint_id, ok) values (me, cp.id, false);
    return query select 'too_far'::text, null::uuid, null::timestamptz, far;
    return;
  end if;

  -- The flags, from what is kept: the previous check-in's checkpoint and time, and the tries.
  select * into prev from public.checkins c
  where c.rider_id = me and c.status in ('awaiting_photo', 'done', 'flagged')
  order by c.created_at desc
  limit 1;
  if found then
    select c.location into prev_place from public.quest_checkpoints c where c.id = prev.checkpoint_id;
    if extensions.st_distance(prev_place, cp.location) > 1000
       and extensions.st_distance(prev_place, cp.location) / 1000.0
         > 150 * greatest(extract(epoch from now() - prev.created_at), 1) / 3600.0 then
      marks := array_append(marks, 'travel');
    end if;
  end if;
  if (
    select count(*) from private.checkin_tries t
    where t.rider_id = me and t.checkpoint_id = cp.id and not t.ok and t.tried_at > now() - interval '1 hour'
  ) >= 5 then
    marks := array_append(marks, 'tries');
  end if;

  insert into private.checkin_tries (rider_id, checkpoint_id, ok) values (me, cp.id, true);
  insert into public.checkins (run_id, checkpoint_id, rider_id, distance_m, accuracy_m, photo_due_by, flags)
  values (run.id, cp.id, me, far, greatest(ceil(start_checkin.accuracy), 1)::integer, due, marks)
  returning id into new_checkin;
  return query select 'ok'::text, new_checkin, due, far;
end;
$$;

-- A run whose checkpoints all have a check-in completes; with a flag it waits for review.
create function private.try_complete_run(run uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.quest_runs%rowtype;
begin
  select * into r from public.quest_runs x where x.id = try_complete_run.run for update;
  if not found or r.status <> 'active' or r.review = 'pending' then
    return;
  end if;
  if exists (
    select 1 from public.quest_checkpoints c
    where c.quest_id = r.quest_id
      and not exists (
        select 1 from public.checkins x
        where x.run_id = r.id and x.checkpoint_id = c.id and x.status in ('done', 'flagged')
      )
  ) then
    return;
  end if;
  if exists (select 1 from public.checkins x where x.run_id = r.id and x.status = 'flagged') then
    update public.quest_runs x set review = 'pending' where x.id = r.id;
  else
    update public.quest_runs x set status = 'completed', completed_at = now() where x.id = r.id;
  end if;
end;
$$;

-- The photo is in: the check-in is done (or waits for review with its flags). Answers 'done',
-- 'photo_missing' (no file yet), 'expired' (its 10 minutes are up), 'already' or 'not_found'.
create function public.finish_checkin(checkin uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  c public.checkins%rowtype;
  photo text;
begin
  select * into c from public.checkins x
  where x.id = finish_checkin.checkin and x.rider_id = me
  for update;
  if not found then
    return 'not_found';
  end if;
  if c.status in ('done', 'flagged') then
    return 'already';
  end if;
  if c.status <> 'awaiting_photo' or c.photo_due_by <= now() then
    if c.status = 'awaiting_photo' then
      update public.checkins x set status = 'expired' where x.id = c.id;
    end if;
    return 'expired';
  end if;
  select o.name into photo from storage.objects o
  where o.bucket_id = 'checkin-photos'
    and o.name in (me::text || '/' || c.id::text || '.webp', me::text || '/' || c.id::text || '.jpg')
  limit 1;
  if photo is null then
    return 'photo_missing';
  end if;
  update public.checkins x set
    status = case when cardinality(c.flags) = 0 then 'done' else 'flagged' end,
    photo_path = photo
  where x.id = c.id;
  perform private.try_complete_run(c.run_id);
  return 'done';
end;
$$;

-- ---------- every night ----------
-- Slots that ran out are over, and tries older than a day go.
create function private.checkin_tick()
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.checkins c set status = 'expired'
  where c.status = 'awaiting_photo' and c.photo_due_by <= now();
  delete from private.checkin_tries t where t.tried_at <= now() - interval '1 day';
end;
$$;

select cron.schedule('checkin-tick', '37 4 * * *', 'select private.checkin_tick()');

-- ---------- who runs what ----------
revoke all on function private.checkin_photo_slot(text) from public, anon, authenticated;
revoke all on function private.quest_open(uuid) from public, anon, authenticated;
revoke all on function private.try_complete_run(uuid) from public, anon, authenticated;
revoke all on function private.checkin_tick() from public, anon, authenticated, service_role;
revoke all on function public.start_quest(uuid) from public, anon;
revoke all on function public.abandon_quest(uuid) from public, anon;
revoke all on function public.start_checkin(uuid, double precision, double precision, double precision) from public, anon;
revoke all on function public.finish_checkin(uuid) from public, anon;
-- The bucket's rule calls it as the signed-in rider; it only ever answers about the caller.
grant execute on function private.checkin_photo_slot(text) to authenticated;
grant execute on function public.start_quest(uuid) to authenticated;
grant execute on function public.abandon_quest(uuid) to authenticated;
grant execute on function public.start_checkin(uuid, double precision, double precision, double precision) to authenticated;
grant execute on function public.finish_checkin(uuid) to authenticated;
