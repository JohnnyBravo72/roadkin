-- M3.4: Ask once (RK-164, decision D13). docs/ARCHITECTURE.md §4 and §6 (Friends),
-- PROJECT_PLAN.md M3 task 4.
--
-- After the first sign-in, and once for every existing rider, the app asks "Can riders find you
-- by name?" with two equal buttons and nothing pre-selected. Yes makes the rider findable by
-- everyone; the other button, or closing the card, keeps what they have (by default 'link':
-- full @handle, personal link or QR only). find_me_asked_at makes it once per account, not
-- once per device.
--
-- A rider who already changed "Who can find me" in Settings has answered in effect: the
-- backfill below marks them, and from now on any change to findable_by does the same.

alter table public.profiles add column find_me_asked_at timestamptz;

comment on column public.profiles.find_me_asked_at is
  'When the rider answered or closed "Can riders find you by name?" (D13), or first changed '
  'Who can find me. Null: the app asks once. Private: the owner reads it through my_profile().';

-- Riders who chose something other than the default chose it in Settings.
update public.profiles set find_me_asked_at = now() where findable_by <> 'link';

-- A change to Who can find me (a direct update of findable_by, which only the owner may make)
-- counts as the answer. Before update: it rides on the same row change.
create function private.mark_find_me_asked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.find_me_asked_at := now();
  return new;
end;
$$;

revoke all on function private.mark_find_me_asked() from public, anon, authenticated;

create trigger profiles_mark_find_me_asked
  before update of findable_by on public.profiles
  for each row
  when (new.findable_by is distinct from old.findable_by and old.find_me_asked_at is null)
  execute function private.mark_find_me_asked();

-- The rider's answer: true = "Yes, find me by name" (findable by everyone); false = "Only by my
-- @handle or QR", or the card was closed: findable_by stays as it is. Either way the question
-- is answered. Returns findable_by as it now is. Nothing else in the row changes, and riders
-- can't write find_me_asked_at themselves (no column privilege).
create function public.answer_find_me(find_me boolean)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  now_findable text;
begin
  if find_me is null then
    raise exception 'profile.find_me' using errcode = '22023';
  end if;

  update public.profiles p
  set findable_by = case when find_me then 'everyone' else p.findable_by end,
      find_me_asked_at = coalesce(p.find_me_asked_at, now())
  where p.id = me
  returning p.findable_by into now_findable;

  return now_findable;
end;
$$;

revoke all on function public.answer_find_me(boolean) from public, anon;
grant execute on function public.answer_find_me(boolean) to authenticated;
