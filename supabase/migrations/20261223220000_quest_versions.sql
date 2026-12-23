-- Quest editor, part 3d (M9 task 3): "Copy as new version" and moving checkpoints. Both run as the
-- admin who calls them (security invoker): the tables' own rules and quests_guard decide, so
-- nobody else can, and a published quest still keeps its checkpoints' order.

-- ---------- a new version ----------
-- The quest a draft will replace: once the draft is published, the old one is archived, so riders
-- never see both, nor neither. Riders on the old one finish it (M10).
alter table public.quests
  add column replaces uuid references public.quests (id) on delete set null;

comment on column public.quests.replaces is
  'The published quest this draft is a new version of: archived when this one is published.';

-- A new draft with the same details, route and checkpoints; no cover (a file is never shared, so
-- replacing one's cover can't take the other's away). Answers the new draft's id.
-- Errors: admin.forbidden (42501), quest.not_found (P0002).
create function public.copy_quest(quest uuid)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  copy uuid;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  insert into public.quests (
    kind, theme_id, partner_id, title, summary, difficulty, beginner_friendly, route, in_order,
    points, available_from, available_until, replaces
  )
  select q.kind, q.theme_id, q.partner_id, q.title, q.summary, q.difficulty, q.beginner_friendly,
    q.route, q.in_order, q.points, q.available_from, q.available_until, q.id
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

-- Publishing a new version archives the one it replaces.
create function private.quests_replace()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.quests q set status = 'archived'
  where q.id = new.replaces and q.status = 'published';
  return null;
end;
$$;

create trigger quests_replace
  after update of status on public.quests
  for each row
  when (old.status = 'draft' and new.status = 'published' and new.replaces is not null)
  execute function private.quests_replace();

-- ---------- moving a checkpoint ----------
-- Swaps it with the one before (up) or after; false at either end or when it isn't there. The
-- position key is deferred, so the swap holds. Errors: quest.published (22023) on a published one.
create function public.move_quest_checkpoint(checkpoint uuid, up boolean)
returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  mine public.quest_checkpoints%rowtype;
  other public.quest_checkpoints%rowtype;
begin
  select * into mine from public.quest_checkpoints c where c.id = move_quest_checkpoint.checkpoint;
  if not found then
    return false;
  end if;
  if move_quest_checkpoint.up then
    select * into other from public.quest_checkpoints c
    where c.quest_id = mine.quest_id and c.position < mine.position
    order by c.position desc limit 1;
  else
    select * into other from public.quest_checkpoints c
    where c.quest_id = mine.quest_id and c.position > mine.position
    order by c.position limit 1;
  end if;
  if not found then
    return false;
  end if;
  update public.quest_checkpoints c set position = other.position where c.id = mine.id;
  update public.quest_checkpoints c set position = mine.position where c.id = other.id;
  return true;
end;
$$;

-- ---------- covers ----------
-- Covers are landscape photos of up to 1 MB (as bike photos are); logos stay far smaller.
update storage.buckets set file_size_limit = 1048576 where id = 'partner-media';

revoke all on function public.copy_quest(uuid) from public, anon;
revoke all on function public.move_quest_checkpoint(uuid, boolean) from public, anon;
grant execute on function public.copy_quest(uuid) to authenticated;
grant execute on function public.move_quest_checkpoint(uuid, boolean) to authenticated;
revoke all on function private.quests_replace() from public, anon, authenticated;
