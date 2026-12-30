-- "Only for testers" (the project owner, 30 Dec 2026): a published quest, badge, partner or route that
-- only the tester list and admins see. For every other rider and visitor it isn't there: no list, no
-- link, no Top, no name in a challenge or in the points history. Nothing is deleted, and an admin
-- turns it on and off at any time (docs/ARCHITECTURE.md §3, Only for testers).

alter table public.quests add column testers_only boolean not null default false;
alter table public.badges add column testers_only boolean not null default false;
alter table public.partners add column testers_only boolean not null default false;
alter table public.routes add column testers_only boolean not null default false;

-- On the tester list, or an admin. No second factor here: this only shows an unfinished quest.
create function private.sees_tests(rider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.is_tester(sees_tests.rider)
    or exists (select 1 from private.staff s where s.user_id = sees_tests.rider and s.role = 'admin'),
    false
  )
$$;
create function private.sees_tests()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.sees_tests((select auth.uid()))
$$;
revoke all on function private.sees_tests(uuid), private.sees_tests() from public, anon, authenticated;
grant execute on function private.sees_tests() to authenticated;

-- ---------- reading the tables ----------
alter policy "Everyone reads published quests" on public.quests
  using (status = 'published' and not testers_only);
create policy "Testers read what is only for them" on public.quests
  for select to authenticated
  using (status = 'published' and testers_only and (select private.sees_tests()));
alter policy "Everyone reads published badges" on public.badges
  using (status = 'published' and not testers_only);
create policy "Testers read what is only for them" on public.badges
  for select to authenticated
  using (status = 'published' and testers_only and (select private.sees_tests()));
alter policy "Everyone reads published partners" on public.partners
  using (status = 'published' and not testers_only);
create policy "Testers read what is only for them" on public.partners
  for select to authenticated
  using (status = 'published' and testers_only and (select private.sees_tests()));
alter policy "Everyone reads published routes" on public.routes
  using (status = 'published' and not testers_only);
create policy "Testers read what is only for them" on public.routes
  for select to authenticated
  using (status = 'published' and testers_only and (select private.sees_tests()));
-- Checkpoints, a partner's places and saved routes ask the tables above, so they follow by themselves.

-- ---------- the functions that read past those rules ----------
create or replace function private.quest_open(quest uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select exists (
    select 1 from public.quests q
    where q.id = quest_open.quest
      and q.status = 'published'
      and (not q.testers_only or private.sees_tests())
      and (q.available_from is null or q.available_from <= (now() at time zone 'Europe/Riga')::date)
      and (q.available_until is null or q.available_until >= (now() at time zone 'Europe/Riga')::date)
  )
$$;

create or replace function public.start_checkin(checkpoint uuid, lat double precision, lng double precision, accuracy double precision)
 RETURNS TABLE(result text, checkin uuid, photo_due_by timestamp with time zone, distance_m integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
     or (q.testers_only and not private.sees_tests())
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

create or replace function public.create_challenge(quest uuid, friends uuid[], days integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  me uuid := (select auth.uid());
  picked uuid[];
  made uuid;
  today date := (now() at time zone 'Europe/Riga')::date;
begin
  if me is null then
    raise exception 'challenge.forbidden' using errcode = '42501';
  end if;
  if not private.may_post(me) then
    raise exception 'account.suspended' using errcode = '42501';
  end if;
  if not private.quest_open(create_challenge.quest) then
    raise exception 'challenge.quest' using errcode = '22023';
  end if;
  if create_challenge.days is null or create_challenge.days not between 1 and 30 then
    raise exception 'challenge.days' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct f), '{}') into picked
  from unnest(coalesce(create_challenge.friends, '{}'::uuid[])) as f
  where f is not null;
  if cardinality(picked) not between 1 and 10 or me = any(picked) or exists (
    select 1 from unnest(picked) as f
    where not private.are_kin(me, f) or private.blocks_between(me, f)
      -- A friend who couldn't open the quest can't be asked to ride it.
      or (not private.sees_tests(f) and exists (
        select 1 from public.quests q where q.id = create_challenge.quest and q.testers_only
      ))
  ) then
    raise exception 'challenge.friends' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('challenge:' || me::text, 0));
  if (
    select count(*) from public.challenges c
    where c.created_by = me and (c.created_at at time zone 'Europe/Riga')::date = today
  ) >= 5 then
    raise exception 'challenge.daily_limit' using errcode = '22023';
  end if;

  insert into public.challenges (quest_id, created_by, ends_at)
  values (create_challenge.quest, me, now() + make_interval(days => create_challenge.days))
  returning id into made;
  insert into public.challenge_members (challenge_id, rider_id, invited_by, status, answered_at)
  values (made, me, me, 'accepted', now());
  insert into public.challenge_members (challenge_id, rider_id, invited_by)
  select made, f, me from unnest(picked) as f;

  -- Each friend's inbox, the quest's title in their language.
  insert into public.notifications (rider_id, kind, actor_id, destination_name, challenge_id)
  select f, 'challenge_invite', me,
    left(coalesce(q.title ->> p.language, q.title ->> 'en', q.title ->> 'lv'), 80), made
  from unnest(picked) as f
  join public.profiles p on p.id = f
  cross join public.quests q
  where q.id = create_challenge.quest;

  -- One who already completed the quest within the time (today) counts at once.
  perform private.challenge_check(made, me);
  return made;
end;
$$;

create or replace function public.my_challenges()
 RETURNS TABLE(id uuid, quest_id uuid, quest_title jsonb, checkpoints integer, starts_at timestamp with time zone, ends_at timestamp with time zone, status text, bonus_points integer, my_status text, mine boolean, creator_name text, members jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select c.id, c.quest_id, q.title,
    (select count(*)::integer from public.quest_checkpoints k where k.quest_id = c.quest_id),
    c.starts_at, c.ends_at, c.status, c.bonus_points, me.status,
    c.created_by = (select auth.uid()),
    p.display_name,
    case when me.status in ('accepted', 'completed') then (
      select coalesce(jsonb_agg(jsonb_build_object(
          'rider_id', m.rider_id,
          'display_name', mp.display_name,
          'avatar_path', case when private.can_see_profile(mp.id) then mp.avatar_path end,
          'done', private.quest_checkpoints_done(m.rider_id, c.quest_id),
          'completed', m.status = 'completed',
          'me', m.rider_id = (select auth.uid())
        ) order by lower(mp.display_name), m.rider_id), '[]'::jsonb)
      from public.challenge_members m
      join public.profiles mp on mp.id = m.rider_id
      where m.challenge_id = c.id
        and m.status in ('accepted', 'completed')
        and (m.rider_id = (select auth.uid())
             or not private.blocks_between((select auth.uid()), m.rider_id))
    ) else '[]'::jsonb end
  from public.challenge_members me
  join public.challenges c on c.id = me.challenge_id
  join public.quests q on q.id = c.quest_id
  left join public.profiles p on p.id = c.created_by
  where me.rider_id = (select auth.uid())
    and (not q.testers_only or private.sees_tests())
    and me.status in ('invited', 'accepted', 'completed')
    and (me.status <> 'invited' or (c.status = 'open' and c.ends_at > now()))
    and (c.created_by is null or c.created_by = (select auth.uid())
         or not private.blocks_between((select auth.uid()), c.created_by))
  order by c.created_at desc, c.id
  limit 50
$$;

create or replace function private.award_badges(rider uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  today date := (now() at time zone 'Europe/Riga')::date;
  b public.badges;
  added integer := 0;
begin
  if award_badges.rider is null
     or not exists (select 1 from public.profiles p where p.id = award_badges.rider) then
    return 0;
  end if;
  for b in
    select * from public.badges x
    where x.status = 'published'
      and (not x.testers_only or private.sees_tests(award_badges.rider))
      and (x.starts_on is null or today between x.starts_on and x.ends_on)
      and not exists (
        select 1 from public.rider_badges rb
        where rb.rider_id = award_badges.rider and rb.badge_id = x.id
      )
    order by x.position, x.created_at
  loop
    if private.badge_count(award_badges.rider, b) >= b.threshold then
      insert into public.rider_badges (rider_id, badge_id)
      values (award_badges.rider, b.id)
      on conflict do nothing;
      if found then
        added := added + 1;
        perform private.award_points(award_badges.rider, b.points, 'badge', b.id);
      end if;
    end if;
  end loop;
  return added;
end;
$$;

create or replace function public.my_badges()
 RETURNS TABLE(id uuid, slug text, category text, name jsonb, how jsonb, icon text, tone text, rule text, threshold integer, points integer, starts_on date, ends_on date, progress integer, earned_at timestamp with time zone, seen_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select b.id, b.slug, b.category, b.name, b.how, b.icon, b.tone, b.rule, b.threshold, b.points,
    b.starts_on, b.ends_on,
    case when rb.badge_id is not null then b.threshold
      else least(private.badge_count((select auth.uid()), b), b.threshold) end,
    rb.earned_at, rb.seen_at
  from public.badges b
  left join public.rider_badges rb on rb.badge_id = b.id and rb.rider_id = (select auth.uid())
  where (select auth.uid()) is not null
    and (not b.testers_only or private.sees_tests())
    and (b.status = 'published' or (b.status = 'retired' and rb.badge_id is not null))
  order by b.position, b.created_at
$$;

create or replace function public.my_official_challenges()
 RETURNS TABLE(id uuid, slug text, title jsonb, summary jsonb, goal text, goal_value integer, theme_name jsonb, host_name text, badge_name jsonb, badge_icon text, badge_tone text, points integer, starts_on date, ends_on date, joined boolean, progress integer, completed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select c.id, c.slug, c.title, c.summary, c.goal, c.goal_value,
    t.name,
    case when p.status = 'published' and (not p.testers_only or private.sees_tests()) then p.name end,
    case when b.status in ('published', 'retired') and (not b.testers_only or private.sees_tests()) then b.name end,
    b.icon, b.tone, c.points, c.starts_on, c.ends_on,
    j.rider_id is not null,
    case when j.completed_at is not null then c.goal_value
      else least(private.official_progress((select auth.uid()), c), c.goal_value) end,
    j.completed_at
  from public.official_challenges c
  left join public.quest_themes t on t.id = c.theme_id
  left join public.partners p on p.id = c.partner_id
  left join public.badges b on b.id = c.badge_id
  left join public.official_challenge_riders j on j.challenge_id = c.id and j.rider_id = (select auth.uid())
  where (select auth.uid()) is not null
    and c.status = 'published'
    and c.ends_on >= (now() at time zone 'Europe/Riga')::date - 30
    and c.starts_on <= (now() at time zone 'Europe/Riga')::date + 31
  order by c.starts_on > (now() at time zone 'Europe/Riga')::date,
    c.ends_on < (now() at time zone 'Europe/Riga')::date, c.ends_on, c.id
$$;

create or replace function public.my_points_history(before bigint DEFAULT NULL::bigint, page integer DEFAULT 30)
 RETURNS TABLE(id bigint, amount integer, kind text, note text, created_at timestamp with time zone, quest_title jsonb, badge_name jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select l.id, l.amount, l.kind, l.note, l.created_at, q.title, b.name
  from public.points_ledger l
  left join public.quest_runs r on l.kind = 'quest' and r.id = l.source_id
  left join public.quests q on q.id = r.quest_id and (not q.testers_only or private.sees_tests())
  left join public.badges b on l.kind = 'badge' and b.id = l.source_id and (not b.testers_only or private.sees_tests())
  where l.rider_id = (select auth.uid())
    and (my_points_history.before is null or l.id < my_points_history.before)
  order by l.id desc
  limit least(greatest(coalesce(my_points_history.page, 30), 1), 100)
$$;

create or replace function public.top_bikers()
 RETURNS TABLE(place integer, rider_id uuid, display_name text, avatar_path text, quests integer, me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with month as (
    select (date_trunc('month', now() at time zone 'Europe/Riga') at time zone 'Europe/Riga') as starts
  ),
  riders as (
    select (select auth.uid()) as id
    union
    select case when k.requester_id = (select auth.uid()) then k.addressee_id else k.requester_id end
    from public.kin_links k
    where k.status = 'accepted'
      and (select auth.uid()) in (k.requester_id, k.addressee_id)
  )
  select (rank() over (order by count(*) desc))::integer, p.id, p.display_name,
    case when private.can_see_profile(p.id) then p.avatar_path end,
    count(*)::integer, p.id = (select auth.uid())
  from riders x
  join public.profiles p on p.id = x.id
  join public.quest_runs r on r.rider_id = p.id
  -- A quest archived since still counts; a draft never does (only staff can reach one).
  join public.quests q on q.id = r.quest_id and q.status <> 'draft'
    and (not q.testers_only or private.sees_tests())
  where (select auth.uid()) is not null
    and r.status = 'completed'
    and r.completed_at >= (select m.starts from month m)
    and (
      p.id = (select auth.uid())
      or (
        p.quest_progress_visibility in ('kin', 'everyone')
        and not private.blocks_between((select auth.uid()), p.id)
      )
    )
  group by p.id, p.display_name, p.avatar_path
  order by count(*) desc, lower(p.display_name), p.id
  limit 20
$$;

create or replace function public.top_quests()
 RETURNS TABLE(place integer, quest_id uuid, title jsonb, kind text, completions integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select (rank() over (order by count(*) desc))::integer, q.id, q.title, q.kind, count(*)::integer
  from public.quest_runs r
  join public.quests q on q.id = r.quest_id
  join public.profiles p on p.id = r.rider_id
  where r.status = 'completed'
    and r.completed_at > now() - interval '30 days'
    and q.status = 'published'
    and (not q.testers_only or private.sees_tests())
    and p.quest_progress_visibility <> 'nobody'
  group by q.id, q.title, q.kind
  order by count(*) desc, q.title ->> 'en', q.id
  limit 10
$$;

create or replace function public.top_routes()
 RETURNS TABLE(place integer, route_id uuid, title jsonb, saves integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select (rank() over (order by count(*) desc))::integer, r.id, r.title, count(*)::integer
  from public.saved_routes s
  join public.routes r on r.id = s.route_id
  where s.saved_at > now() - interval '30 days'
    and r.status = 'published'
    and (not r.testers_only or private.sees_tests())
  group by r.id, r.title
  order by count(*) desc, r.title ->> 'en', r.id
  limit 10
$$;

-- ---------- copies stay as private as what they copy ----------
create or replace function public.copy_quest(quest uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  copy uuid;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  insert into public.quests (
    kind, theme_id, partner_id, title, summary, difficulty, beginner_friendly, route, in_order,
    points, available_from, available_until, replaces, testers_only
  )
  select q.kind, q.theme_id, q.partner_id, q.title, q.summary, q.difficulty, q.beginner_friendly,
    q.route, q.in_order, q.points, q.available_from, q.available_until, q.id, q.testers_only
  from public.quests q
  where q.id = copy_quest.quest
  returning id into copy;
  if copy is null then
    raise exception 'quest.not_found' using errcode = 'P0002';
  end if;
  insert into public.quest_checkpoints (quest_id, position, name, hint, photo_rule, location, radius_m)
  select copy, c.position, c.name, c.hint, c.photo_rule, c.location, c.radius_m
  from public.quest_checkpoints c
  where c.quest_id = copy_quest.quest;
  return copy;
end;
$$;

create or replace function public.route_from_quest(quest uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  made uuid;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  select r.id into made from public.routes r where r.quest_id = route_from_quest.quest;
  if made is not null then
    return made;
  end if;
  insert into public.routes (title, summary, kinds, learner_friendly, line, quest_id, testers_only)
  select q.title, q.summary,
    case when t.slug = any (array['coast', 'twisties', 'forest', 'castles', 'abroad']::text[])
      then array[t.slug] else '{}'::text[] end,
    q.beginner_friendly, q.route, q.id, q.testers_only
  from public.quests q
  left join public.quest_themes t on t.id = q.theme_id
  where q.id = route_from_quest.quest
  returning id into made;
  if made is null then
    raise exception 'quest.not_found' using errcode = 'P0002';
  end if;
  return made;
end;
$$;

-- ---------- opened to everyone ----------
-- A badge that stops being only for testers reaches the riders who earned it meanwhile, as when it
-- is published.
drop trigger badges_published on public.badges;
create trigger badges_published
  after insert or update of status, testers_only on public.badges
  for each row when (new.status = 'published')
  execute function private.badges_published();
