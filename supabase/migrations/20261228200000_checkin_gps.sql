-- Check-ins that work with a real phone's GPS (D92, project owner, 28 Dec 2026; RK-176).
--
-- At a stop, a rider needed many tries, ran into the limit and couldn't finish. Now:
--   * the reading may be accurate to 100 m (was 50 m), and its error counts for the rider: they are
--     there when the distance minus the accuracy, with at most 50 m of allowance, is within the
--     checkpoint's radius;
--   * only tries that were too far count towards the limit, now 300 an hour (was 20), against abuse
--     only: never a poor reading, nor a check-in;
--   * failed tries never flag a check-in. Only impossible travel does.
-- Still only the distance and the accuracy are kept, never the position.
--
-- And a quest that waits for review with nobody who can review it is shown to the staff member
-- whose quest it is (checkin_reviews_stuck), as nobody reviews their own.

alter table public.checkins drop constraint checkins_distance_m_check;
alter table public.checkins add constraint checkins_distance_m_check check (distance_m between 0 and 250);
alter table public.checkins drop constraint checkins_accuracy_m_check;
alter table public.checkins add constraint checkins_accuracy_m_check check (accuracy_m between 1 and 100);

-- As before (20261225100000_checkins.sql), with the rules above.
create or replace function public.start_checkin(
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
    where t.rider_id = me and not t.ok and t.tried_at > now() - interval '1 hour'
  ) >= 300 then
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

  if start_checkin.accuracy > 100 then
    return query select 'poor_accuracy'::text, null::uuid, null::timestamptz, null::integer;
    return;
  end if;
  here := extensions.st_setsrid(extensions.st_makepoint(start_checkin.lng, start_checkin.lat), 4326)::extensions.geography;
  far := round(extensions.st_distance(cp.location, here))::integer;
  -- The rider is there when they may be within the radius, given how far off the reading can be.
  if far - least(start_checkin.accuracy, 50) > cp.radius_m then
    insert into private.checkin_tries (rider_id, checkpoint_id, ok) values (me, cp.id, false);
    return query select 'too_far'::text, null::uuid, null::timestamptz, far;
    return;
  end if;

  -- The flag, from what is kept: the previous check-in's checkpoint and time.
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

  insert into public.checkins (run_id, checkpoint_id, rider_id, distance_m, accuracy_m, photo_due_by, flags)
  values (run.id, cp.id, me, far, greatest(ceil(start_checkin.accuracy), 1)::integer, due, marks)
  returning id into new_checkin;
  return query select 'ok'::text, new_checkin, due, far;
end;
$$;

comment on table private.checkin_tries is
  'Check-in tries that were too far from the stop, for the limit of 300 an hour (D92); gone after a day.';

-- ---------- what the old rules left (the project owner's OK) ----------
-- The old tries were counted by the old rules, poor readings and check-ins too.
delete from private.checkin_tries;

-- A check-in flagged only for its tries counts like any other. A quest that waited only for such
-- ones completes as usual, with its points.
do $$
declare
  waiting uuid;
begin
  update public.checkins c set
    flags = array_remove(c.flags, 'tries'),
    status = case
      when c.status = 'flagged' and cardinality(array_remove(c.flags, 'tries')) = 0 then 'done'
      else c.status
    end
  where 'tries' = any (c.flags);
  for waiting in
    select r.id from public.quest_runs r
    where r.review = 'pending' and r.status = 'active'
      and not exists (select 1 from public.checkins c where c.run_id = r.id and c.status = 'flagged')
  loop
    update public.quest_runs r set review = 'none' where r.id = waiting;
    perform private.try_complete_run(waiting);
  end loop;
end;
$$;

alter table public.checkins drop constraint checkins_flags_check;
alter table public.checkins add constraint checkins_flags_check check (flags <@ array['travel']);

-- ---------- a review nobody can do ----------
-- The signed-in staff member's own quests that wait for review while no other staff member could
-- review them: one with an authenticator app set up, and not suspended. Errors:
-- moderation.forbidden (42501).
create function public.checkin_reviews_stuck()
returns table (run_id uuid, quest_title jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  if exists (
    select 1 from private.staff s
    where s.user_id <> me
      and private.may_post(s.user_id)
      and exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status = 'verified')
  ) then
    return;
  end if;
  return query
  select r.id, q.title
  from public.quest_runs r
  join public.quests q on q.id = r.quest_id
  where r.rider_id = me and r.review = 'pending' and r.status = 'active'
  order by r.started_at, r.id;
end;
$$;

revoke all on function public.checkin_reviews_stuck() from public, anon;
grant execute on function public.checkin_reviews_stuck() to authenticated;
