-- "Only for testers" for official challenges and quest themes too (the project owner, 30 Dec 2026;
-- *_testers_only.sql has the rest). A challenge is then in nobody else's list and nobody else joins
-- or finishes it. Of a theme only its name and icon go away: a quest in it that is for everyone
-- stays where it was, without a theme's name.

alter table public.quest_themes add column testers_only boolean not null default false;
alter table public.official_challenges add column testers_only boolean not null default false;

-- ---------- reading the tables ----------
alter policy "Everyone reads published themes" on public.quest_themes
  using (status = 'published' and not testers_only);
create policy "Testers read what is only for them" on public.quest_themes
  for select to authenticated
  using (status = 'published' and testers_only and (select private.sees_tests()));
alter policy "Everyone reads published official challenges" on public.official_challenges
  using (status = 'published' and not testers_only);
create policy "Testers read what is only for them" on public.official_challenges
  for select to authenticated
  using (status = 'published' and testers_only and (select private.sees_tests()));

-- ---------- the functions that read past those rules ----------
-- As before (20261225220000_official_challenges.sql), and only what the rider may see.
create or replace function private.official_challenges_check(rider uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Riga')::date;
  c public.official_challenges;
begin
  for c in
    select oc.* from public.official_challenges oc
    join public.official_challenge_riders j
      on j.challenge_id = oc.id and j.rider_id = official_challenges_check.rider
    where oc.status = 'published' and j.completed_at is null
      and (not oc.testers_only or private.sees_tests(official_challenges_check.rider))
      and today between oc.starts_on and oc.ends_on
  loop
    if private.official_progress(official_challenges_check.rider, c) >= c.goal_value then
      update public.official_challenge_riders j set completed_at = now()
      where j.challenge_id = c.id and j.rider_id = official_challenges_check.rider
        and j.completed_at is null;
      if found then
        perform private.award_points(official_challenges_check.rider, c.points, 'official_challenge', c.id);
        perform private.award_badges(official_challenges_check.rider);
      end if;
    end if;
  end loop;
end;
$$;

create or replace function public.join_official_challenge(challenge uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or not exists (
    select 1 from public.official_challenges c
    where c.id = join_official_challenge.challenge and c.status = 'published'
      and (not c.testers_only or private.sees_tests())
      and (now() at time zone 'Europe/Riga')::date between c.starts_on and c.ends_on
  ) then
    return 'none';
  end if;
  insert into public.official_challenge_riders (challenge_id, rider_id)
  values (join_official_challenge.challenge, me)
  on conflict do nothing;
  if not found then
    return 'already';
  end if;
  perform private.official_challenges_check(me);
  return 'joined';
end;
$$;

-- As before (*_testers_only.sql), and a challenge only for testers is in nobody else's list. A
-- challenge for everyone still names its theme: the goal can't be understood without it.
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
    and (not c.testers_only or private.sees_tests())
    and c.ends_on >= (now() at time zone 'Europe/Riga')::date - 30
    and c.starts_on <= (now() at time zone 'Europe/Riga')::date + 31
  order by c.starts_on > (now() at time zone 'Europe/Riga')::date,
    c.ends_on < (now() at time zone 'Europe/Riga')::date, c.ends_on, c.id
$$;

-- ---------- opened to everyone ----------
-- Riders who had joined and reached the goal meanwhile finish it then, as with a badge.
create function private.official_challenge_opened()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.official_challenges_check(j.rider_id)
  from public.official_challenge_riders j
  where j.challenge_id = new.id and j.completed_at is null;
  return null;
end;
$$;
revoke all on function private.official_challenge_opened() from public, anon, authenticated;
create trigger official_challenges_opened
  after update of testers_only on public.official_challenges
  for each row when (old.testers_only and not new.testers_only and new.status = 'published')
  execute function private.official_challenge_opened();
