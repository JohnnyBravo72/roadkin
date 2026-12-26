-- Pitstop's Top lists (M12 task 2, part 2; RK-194, D31, D61; docs/ARCHITECTURE.md, Pitstop):
-- Quests by completions in the last 30 days, for everyone (a visitor too, D32), and Bikers: the
-- signed-in rider and their friends by quests completed this Riga month, only friends who let
-- friends see their quest progress, never across a block. Counts of quests only: never km, time or
-- speed (RK-150), and no runs, check-ins or dates leave the database. Routes come with the route
-- library (M12 task 4). Additive: two functions, nothing else changes.

-- ---------- Top quests ----------
-- The 10 published quests completed most in the last 30 days, with their place (ties share one).
-- A rider who shows quest progress to nobody isn't counted, so "Only me" holds for counts too.
create function public.top_quests()
returns table (place integer, quest_id uuid, title jsonb, kind text, completions integer)
language sql
stable
security definer
set search_path = ''
as $$
  select (rank() over (order by count(*) desc))::integer, q.id, q.title, q.kind, count(*)::integer
  from public.quest_runs r
  join public.quests q on q.id = r.quest_id
  join public.profiles p on p.id = r.rider_id
  where r.status = 'completed'
    and r.completed_at > now() - interval '30 days'
    and q.status = 'published'
    and p.quest_progress_visibility <> 'nobody'
  group by q.id, q.title, q.kind
  order by count(*) desc, q.title ->> 'en', q.id
  limit 10
$$;

comment on function public.top_quests() is
  'Pitstop › Top › Quests (D61): published quests by completions in 30 days, riders who show quest progress to nobody not counted. For everyone.';

-- ---------- Top bikers among friends ----------
-- The signed-in rider and their accepted friends who completed at least one quest this Riga month,
-- by how many, with their place (ties share one). A friend shows only when their quest progress is
-- for friends or everyone, and never across a block either way; the photo only as the profile's
-- rules allow. At most 20.
create function public.top_bikers()
returns table (
  place integer,
  rider_id uuid,
  display_name text,
  avatar_path text,
  quests integer,
  me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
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

comment on function public.top_bikers() is
  'Pitstop › Top › Bikers (D61): the rider and friends who show quest progress to friends, by quests completed this Riga month. Never km or time.';

-- ---------- who may call what ----------
revoke all on function public.top_quests() from public;
grant execute on function public.top_quests() to anon, authenticated;
revoke all on function public.top_bikers() from public, anon;
grant execute on function public.top_bikers() to authenticated;
