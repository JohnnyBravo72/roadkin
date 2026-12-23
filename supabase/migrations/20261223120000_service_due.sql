-- A push once a service is due (M8 task 4, RK-169). Once a day every service item that has become
-- due, by its date or by the odometer the rider typed in, gets one inbox entry for its owner,
-- pushed unless they turned Garage off in Settings › Notifications (held during riding mode like
-- everything but safety alerts). Marking it done, or changing its interval, takes the entry away, so
-- it comes again the next time it is due. The km recorded on rides come with M8 task 2; until then
-- a bike's km is its latest odometer reading, as in bike_status(). docs/ARCHITECTURE.md §4.

-- ---------- the entry ----------
alter table public.notifications
  add column service_item_id uuid references public.bike_service_items (id) on delete cascade;

create index notifications_service_item_idx on public.notifications (service_item_id)
  where service_item_id is not null;

comment on column public.notifications.service_item_id is
  'service_due: the item that is due. Its bike''s name is in destination_name, as it was then.';

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted',
  'ride_request', 'ride_accepted', 'ride_plan_changed', 'ride_cancelled', 'ride_removed',
  'contact_opted_out', 'account_suspended', 'suspension_lifted', 'suspension_kept',
  'staff_report_new', 'staff_review_asked',
  'group_opening', 'group_invite', 'group_request', 'group_joined', 'group_ride',
  'group_reset', 'group_reset_kept', 'group_reset_restored',
  'report_actioned', 'report_dismissed',
  'message_removed', 'message_removed_kept', 'message_restored',
  'direct_message_removed', 'direct_message_removed_kept', 'direct_message_restored',
  'sos_urgent', 'sos_help', 'sos_answer', 'sos_ok', 'sos_expired',
  'safety_friend_added', 'safety_friend_opted_out',
  'service_due'
));

-- ---------- the switch ----------
alter table public.notification_prefs add column garage boolean not null default true;

comment on column public.notification_prefs.garage is
  'Push service reminders (service_due). The inbox gets them anyway.';

-- As before (20261222120000_sos_friends.sql), with service_% following the Garage switch.
create or replace function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select wants_push.kind like 'contact\_%' or wants_push.kind like 'account\_%'
    or wants_push.kind like 'suspension\_%' or wants_push.kind like 'staff\_%'
    or wants_push.kind like 'report\_%' or wants_push.kind like 'group\_reset%'
    or wants_push.kind = 'group_opening' or wants_push.kind like 'message\_%'
    or wants_push.kind like 'direct\_message\_%' or wants_push.kind like 'sos\_%'
    or wants_push.kind like 'safety\_%' or coalesce(
    (
      select case
        when wants_push.kind like 'friend\_%' then p.friends
        when wants_push.kind like 'group\_%' then p.groups
        when wants_push.kind like 'service\_%' then p.garage
        else p.ride_outs
      end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- ---------- once a day ----------
-- Due as bike_status() says it: the km left (to the latest reading) or the days left at 0 or less.
create function private.service_due_tick()
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
  with latest as (
    select distinct on (r.bike_id) r.bike_id, r.km
    from public.odometer_readings r
    order by r.bike_id, r.read_at desc
  ),
  due as (
    select i.id, b.owner_id, b.manufacturer, b.model
    from public.bike_service_items i
    join public.bikes b on b.id = i.bike_id
    left join latest l on l.bike_id = i.bike_id
    where i.last_done_km + i.interval_km - l.km <= 0
       or (i.last_done_on + pg_catalog.make_interval(months => i.interval_months))::date <= current_date
  ),
  added as (
    insert into public.notifications (rider_id, kind, service_item_id, destination_name)
    select d.owner_id, 'service_due', d.id, concat_ws(' ', d.manufacturer, d.model)
    from due d
    where not exists (
      select 1 from public.notifications n
      where n.kind = 'service_due' and n.service_item_id = d.id
    )
    returning 1
  )
  select count(*)::integer from added
$$;

-- Done, or a changed interval: the entry goes, and the next time the item is due it comes again.
create function private.service_item_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.kind = 'service_due' and n.service_item_id = new.id;
  return new;
end;
$$;

create trigger bike_service_items_due_reset
  after update of last_done_on, last_done_km, interval_km, interval_months
  on public.bike_service_items
  for each row
  when (
    old.last_done_on is distinct from new.last_done_on
    or old.last_done_km is distinct from new.last_done_km
    or old.interval_km is distinct from new.interval_km
    or old.interval_months is distinct from new.interval_months
  )
  execute function private.service_item_changed();

-- 06:00 UTC: 08:00 in Riga in winter, 09:00 in summer.
select cron.schedule('service-due', '0 6 * * *', 'select private.service_due_tick()');

revoke all on function private.service_due_tick() from public, anon, authenticated;
revoke all on function private.service_item_changed() from public, anon, authenticated;
