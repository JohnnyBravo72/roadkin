-- A push once a service is due (supabase/migrations/*_service_due.sql; M8 task 4, RK-169). Runs in
-- CI on every push (npm run test:db locally, which needs Docker). One transaction, rolled back.
--
-- Riders (53xx, which no other test file uses): R has a Honda with four service items, S a bike
-- of their own.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

create function pg_temp.rider(suffix text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-00000000' || suffix)::uuid
$$;
-- R's entries about service, as "item kind: bike name".
create function pg_temp.notices(suffix text) returns setof text language sql as $$
  select i.kind || ': ' || n.destination_name
  from public.notifications n
  join public.bike_service_items i on i.id = n.service_item_id
  where n.rider_id = pg_temp.rider(suffix) and n.kind = 'service_due'
  order by 1
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000005301', 'sr@example.test', '{"full_name": "Raimonds"}'),
  ('00000000-0000-4000-8000-000000005302', 'ss@example.test', '{"full_name": "Sanita"}');
insert into public.bikes (id, owner_id, manufacturer, model, is_main) values
  ('00000000-0000-4000-8000-0000000053b1', pg_temp.rider('5301'), 'Honda', 'Africa Twin', true),
  ('00000000-0000-4000-8000-0000000053b2', pg_temp.rider('5302'), null, 'Vespa', true);
insert into public.odometer_readings (bike_id, km, source) values
  ('00000000-0000-4000-8000-0000000053b1', 11500, 'rider');
insert into public.bike_service_items (id, bike_id, kind, last_done_on, last_done_km, interval_km, interval_months) values
  -- Due by its date: done 13 months ago, every 12.
  ('00000000-0000-4000-8000-0000000053c1', '00000000-0000-4000-8000-0000000053b1', 'oil',
    current_date - interval '13 months', null, null, 12),
  -- Due by the odometer: done at 10 000, every 1 000, and the bike is at 11 500.
  ('00000000-0000-4000-8000-0000000053c2', '00000000-0000-4000-8000-0000000053b1', 'chain',
    null, 10000, 1000, null),
  -- Not due: 8 500 km left.
  ('00000000-0000-4000-8000-0000000053c3', '00000000-0000-4000-8000-0000000053b1', 'tyres',
    null, 10000, 10000, null),
  -- Counted by km without a last-done km: nothing to count yet.
  ('00000000-0000-4000-8000-0000000053c4', '00000000-0000-4000-8000-0000000053b1', 'brakes',
    null, null, 5000, null);

-- ---------- structure ----------
select ok((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'notifications_kind_check') like '%service_due%',
  'service_due is a kind of inbox entry');
select is((select count(*)::int from cron.job where jobname = 'service-due' and schedule = '0 6 * * *'), 1,
  'The check runs once a day');
select ok(not has_function_privilege('authenticated', 'private.service_due_tick()', 'execute'),
  'Riders can''t run it');

-- ---------- once a day ----------
select is(private.service_due_tick(), 2, 'The two due items get an entry');
select results_eq('select * from pg_temp.notices(''5301'')',
  $$ values ('chain: Honda Africa Twin'), ('oil: Honda Africa Twin') $$,
  '...for their owner, with the bike''s name: due by the odometer and by the date');
select is(private.service_due_tick(), 0, 'Once: the next day adds nothing while they stay due');

-- ---------- done ----------
update public.bike_service_items set last_done_on = current_date
where id = '00000000-0000-4000-8000-0000000053c1';
select results_eq('select * from pg_temp.notices(''5301'')', $$ values ('chain: Honda Africa Twin') $$,
  'Oil marked done: its entry goes');
select is(private.service_due_tick(), 0, '...and it isn''t due again yet');
update public.bike_service_items set interval_km = 5000
where id = '00000000-0000-4000-8000-0000000053c2';
select is_empty('select * from pg_temp.notices(''5301'')', 'A longer interval for the chain: its entry goes too');
select is(private.service_due_tick(), 0, '...as it is no longer due');
update public.bike_service_items set last_done_km = 6000
where id = '00000000-0000-4000-8000-0000000053c2';
select is(private.service_due_tick(), 1, 'Due again: it comes again');

-- Another rider's bike: their own entry, with a bike that has no manufacturer.
insert into public.bike_service_items (bike_id, kind, last_done_on, interval_months) values
  ('00000000-0000-4000-8000-0000000053b2', 'service', current_date - interval '2 years', 12);
select private.service_due_tick();
select results_eq('select * from pg_temp.notices(''5302'')', $$ values ('service: Vespa') $$,
  'Each owner gets only their own bikes''');

-- ---------- the Garage switch ----------
select ok(private.wants_push(pg_temp.rider('5301'), 'service_due'), 'Pushed by default');
insert into public.notification_prefs (rider_id, garage) values (pg_temp.rider('5301'), false);
select ok(not private.wants_push(pg_temp.rider('5301'), 'service_due')
          and private.wants_push(pg_temp.rider('5301'), 'ride_cancelled'),
  'Garage off: not pushed, and the other switches keep their own say');

select * from finish();
rollback;
