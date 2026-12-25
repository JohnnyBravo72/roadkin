-- M10 task 3: points and levels (RK-180, RK-181, RK-229; D26, D27, D29). docs/ARCHITECTURE.md §4
-- (points_ledger) and PROJECT_PLAN.md §6.
--
-- Points live in an append-only ledger. Nobody writes it directly: only private.award_points, and
-- later the review, admin adjustments and (R3) spending. A row is never changed or deleted, except
-- that it goes with the rider's account, and an admin's name goes when their account does.
-- Corrections are new rows with a note. The same quest pays once; at most 1 000 points count in a
-- Riga calendar day, and what is above it isn't counted. A completed quest writes its points.
-- Levels have no table: my_points() gives what was earned, and the app shows the level (D29).
-- Expiry (points from year Y go on 31 Dec of Y + 1, D27) waits until spending opens (R3): none
-- may expire sooner than 12 months after that.

create table public.points_ledger (
  id bigint generated always as identity primary key,
  rider_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount <> 0),
  kind text not null check (kind in (
    'quest', 'challenge', 'official_challenge', 'badge', 'adjustment', 'reversal', 'expiry', 'spend'
  )),
  -- The run, challenge, badge or redemption it is for.
  source_id uuid,
  reverses bigint references public.points_ledger (id),
  -- Shown to the rider for adjustments and reversals.
  note text check (char_length(note) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.points_ledger is
  'Points (M10, D26–D29): append-only, written only by security-definer functions; read by the rider. The same quest, challenge or badge pays once; 1 000 a Riga day at most.';

-- The same quest, challenge or badge pays once.
create unique index points_ledger_once_idx on public.points_ledger (rider_id, kind, source_id)
  where kind in ('quest', 'challenge', 'official_challenge', 'badge');
create index points_ledger_rider_idx on public.points_ledger (rider_id, created_at);
create index points_ledger_reverses_idx on public.points_ledger (reverses);
create index points_ledger_created_by_idx on public.points_ledger (created_by);

alter table public.points_ledger enable row level security;
revoke all on table public.points_ledger from public, anon, authenticated, service_role;
grant select on table public.points_ledger to authenticated;

create policy "Riders read their own points"
  on public.points_ledger for select to authenticated
  using (rider_id = (select auth.uid()));

-- Append only, for everyone, the database owner included. Two changes get through: the rider's
-- account is deleted (their rows go with it), and an admin's is (their name on a row goes).
create function private.keep_points_ledger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.created_by is null
     and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
    return new;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from public.profiles p where p.id = old.rider_id) then
    return old;
  end if;
  raise exception 'points.append_only' using errcode = '42501';
end;
$$;

create trigger points_ledger_keep
  before update or delete on public.points_ledger
  for each row execute function private.keep_points_ledger();
create trigger points_ledger_keep_all
  before truncate on public.points_ledger
  for each statement execute function private.keep_points_ledger();

-- ---------- earning ----------
-- Pays a rider for one source, once, within the day's 1 000 (Riga time): answers how many points
-- were counted, 0 when already paid or the day is full. Earning kinds only.
create function private.award_points(rider uuid, amount integer, kind text, source uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Riga')::date;
  counted integer;
  room integer;
begin
  if award_points.amount is null or award_points.amount <= 0
     or award_points.kind not in ('quest', 'challenge', 'official_challenge', 'badge') then
    return 0;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('points:' || award_points.rider::text, 0));
  if exists (
    select 1 from public.points_ledger l
    where l.rider_id = award_points.rider and l.kind = award_points.kind and l.source_id = award_points.source
  ) then
    return 0;
  end if;
  select coalesce(sum(l.amount), 0) into counted
  from public.points_ledger l
  where l.rider_id = award_points.rider
    and l.kind in ('quest', 'challenge', 'official_challenge', 'badge')
    and (l.created_at at time zone 'Europe/Riga')::date = today;
  room := least(award_points.amount, 1000 - counted);
  if room <= 0 then
    return 0;
  end if;
  insert into public.points_ledger (rider_id, amount, kind, source_id)
  values (award_points.rider, room, award_points.kind, award_points.source);
  return room;
end;
$$;

-- As before (20261225100000_checkins.sql), and a completed quest writes its points.
create or replace function private.try_complete_run(run uuid)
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
    perform private.award_points(
      r.rider_id, (select q.points from public.quests q where q.id = r.quest_id), 'quest', r.id
    );
  end if;
end;
$$;

-- ---------- reading ----------
-- The signed-in rider's balance, what they have earned since joining (for the level: earning
-- kinds, adjustments and reversals; spending and expiry don't count), and this calendar year's.
create function public.my_points()
returns table (balance integer, earned integer, season integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(l.amount), 0)::integer,
    coalesce(sum(l.amount) filter (where l.kind not in ('expiry', 'spend')), 0)::integer,
    coalesce(sum(l.amount) filter (
      where l.kind not in ('expiry', 'spend')
        and extract(year from l.created_at at time zone 'Europe/Riga')
          = extract(year from now() at time zone 'Europe/Riga')
    ), 0)::integer
  from public.points_ledger l
  where l.rider_id = (select auth.uid())
$$;

-- The rider's points history, newest first, 30 at a time, before the row `before`: with the
-- quest's title for a quest's points, and the note for corrections.
create function public.my_points_history(before bigint default null, page integer default 30)
returns table (id bigint, amount integer, kind text, note text, created_at timestamptz, quest_title jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.amount, l.kind, l.note, l.created_at, q.title
  from public.points_ledger l
  left join public.quest_runs r on l.kind = 'quest' and r.id = l.source_id
  left join public.quests q on q.id = r.quest_id
  where l.rider_id = (select auth.uid())
    and (my_points_history.before is null or l.id < my_points_history.before)
  order by l.id desc
  limit least(greatest(coalesce(my_points_history.page, 30), 1), 100)
$$;

revoke all on function private.keep_points_ledger() from public, anon, authenticated;
revoke all on function private.award_points(uuid, integer, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.my_points() from public, anon;
revoke all on function public.my_points_history(bigint, integer) from public, anon;
grant execute on function public.my_points() to authenticated;
grant execute on function public.my_points_history(bigint, integer) to authenticated;
