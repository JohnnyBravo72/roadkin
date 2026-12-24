-- M9b task 6, part 1: the admin area's switches for location pins and photos in chat (D83).
-- docs/ARCHITECTURE.md §5.
--
-- Two switches, made with their first setting in *_chat_pins.sql: pins and photos in direct
-- messages (on) and in groups (off). An admin with the second factor reads them and turns either
-- on or off in one call; each change is in the audit log (the switches' own trigger), with who made
-- it. Off stops new pins and photos at once (send_pin, start_photo and send_photo check it); those
-- already sent stay as they are.

-- For the admin area: whether pins and photos are on in direct messages and in groups. Errors:
-- admin.forbidden (42501).
create function public.chat_extras_switches()
returns table (direct boolean, groups boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  return query select
    coalesce((select s.is_on from private.app_switches s where s.key = 'pins_photos_direct'), false),
    coalesce((select s.is_on from private.app_switches s where s.key = 'pins_photos_groups'), false);
end;
$$;

-- An admin (with the second factor) turns pins and photos on or off in direct messages ('direct')
-- or in groups ('groups'). Answers whether it is on now. Errors: admin.forbidden (42501),
-- admin.switch (22023: no such place).
create function public.set_chat_extras(place text, is_on boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  switch text := case set_chat_extras.place
    when 'direct' then 'pins_photos_direct'
    when 'groups' then 'pins_photos_groups'
  end;
begin
  if not private.is_admin() then
    raise exception 'admin.forbidden' using errcode = '42501';
  end if;
  if switch is null then
    raise exception 'admin.switch' using errcode = '22023';
  end if;
  insert into private.app_switches (key, is_on, updated_at, updated_by)
  values (switch, coalesce(set_chat_extras.is_on, false), now(), (select auth.uid()))
  on conflict (key) do update
  set is_on = excluded.is_on, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return coalesce(set_chat_extras.is_on, false);
end;
$$;

revoke all on function public.chat_extras_switches() from public, anon;
revoke all on function public.set_chat_extras(text, boolean) from public, anon;
grant execute on function public.chat_extras_switches() to authenticated;
grant execute on function public.set_chat_extras(text, boolean) to authenticated;
