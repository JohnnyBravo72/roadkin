-- Quests from spots marked on the map (project owner, 27 Dec 2026; RK-175, RK-179): the admin puts
-- several marks on one map screen and saves them together, a GPX route is optional, and a new quest
-- starts with its checkpoints in order, each with a 50 m radius. No row is changed: the defaults are
-- for new rows, and a published quest keeps its route or stays without one (quests_guard).
-- docs/ARCHITECTURE.md §3, Quests.

-- ---------- defaults for new quests ----------
alter table public.quests alter column in_order set default true;
alter table public.quest_checkpoints alter column radius_m set default 50;

-- ---------- the route is optional ----------
-- The check that a published quest has both titles and a route, without the route. Found by what
-- it says, since Postgres named it.
do $$
declare
  old_check text;
begin
  select c.conname into strict old_check
  from pg_constraint c
  where c.conrelid = 'public.quests'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%route IS NOT NULL%';
  execute format('alter table public.quests drop constraint %I', old_check);
end;
$$;
alter table public.quests add constraint quests_published_titles
  check (status = 'draft' or (title ? 'en' and title ? 'lv'));

-- ---------- all the marks of a draft at once ----------
-- spots: [{"id": <checkpoint, or none for a new one>, "lat": …, "lng": …}, …] in their order, 30 at
-- most. A mark that is there keeps its texts and radius and may move; one left out goes; a new one
-- waits for its texts, which publishing asks for (quests_guard). All or nothing. Runs as the admin
-- who calls it (security invoker), so the tables' own rules decide.
-- Errors: admin.forbidden (42501), quest.not_found (P0002), quest.published, quest.spots (22023).
create function public.save_quest_spots(quest uuid, spots jsonb)
returns integer
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  quest_status text;
  spot record;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  select q.status into quest_status
  from public.quests q where q.id = save_quest_spots.quest for update;
  if not found then
    raise exception 'quest.not_found' using errcode = 'P0002';
  end if;
  if quest_status <> 'draft' then
    raise exception 'quest.published' using errcode = '22023';
  end if;
  if save_quest_spots.spots is null or jsonb_typeof(save_quest_spots.spots) <> 'array'
     or jsonb_array_length(save_quest_spots.spots) > 30 then
    raise exception 'quest.spots' using errcode = '22023';
  end if;

  delete from public.quest_checkpoints c
  where c.quest_id = save_quest_spots.quest
    and not exists (
      select 1 from jsonb_array_elements(save_quest_spots.spots) e where e ->> 'id' = c.id::text
    );
  for spot in
    select (e.value ->> 'id')::uuid as id,
      extensions.st_setsrid(extensions.st_makepoint(
        (e.value ->> 'lng')::double precision, (e.value ->> 'lat')::double precision
      ), 4326)::extensions.geography as place,
      e.ordinality::smallint as position
    from jsonb_array_elements(save_quest_spots.spots) with ordinality e
  loop
    if spot.id is null then
      insert into public.quest_checkpoints (quest_id, position, name, photo_rule, location)
      values (save_quest_spots.quest, spot.position, '{}', '{}', spot.place);
    else
      if not exists (
        select 1 from public.quest_checkpoints c
        where c.id = spot.id and c.quest_id = save_quest_spots.quest
      ) then
        raise exception 'quest.spots' using errcode = '22023';
      end if;
      -- Only what changed, so the audit log says no more than that.
      update public.quest_checkpoints c
      set position = spot.position, location = spot.place
      where c.id = spot.id
        and (c.position <> spot.position or extensions.st_distance(c.location, spot.place) > 0.1);
    end if;
  end loop;
  return jsonb_array_length(save_quest_spots.spots);
end;
$$;

revoke all on function public.save_quest_spots(uuid, jsonb) from public, anon;
grant execute on function public.save_quest_spots(uuid, jsonb) to authenticated;
