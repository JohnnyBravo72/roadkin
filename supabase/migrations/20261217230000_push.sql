-- M6 task 3, second half: push (RK-206, RK-122, D76). docs/ARCHITECTURE.md §4, §5 and §6.
--
-- A new inbox entry (private.notify, *_notifications.sql) is handed to the Edge Function `notify`,
-- which sends it to the rider's phones. The request carries the entry's id and nothing else; the
-- function asks push_job() for the rest with the service role, so every rule stays here.
--
-- Two secrets in Supabase Vault, set on the dashboard and never in the repo: `notify_url`, the
-- function's address, and `notify_secret`, which the function checks, so nobody else can make it
-- send. Until both are there no push is sent and the inbox works as before.

create extension if not exists pg_net;

-- ---------- the rider's phones ----------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references public.profiles (id) on delete cascade,
  -- The push service's address for this browser. Whoever has it and our key could write to it.
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  -- The language of the app on that phone: the push is written in it.
  language text not null default 'en' check (language in ('en', 'lv', 'ru')),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

comment on table public.push_subscriptions is
  'One row per phone or browser that allowed notifications. Written through save_push_subscription(), read only by push_job().';

create index push_subscriptions_rider_idx on public.push_subscriptions (rider_id);

alter table public.push_subscriptions enable row level security;
-- No privilege for riders: the app knows its own subscription from the browser.
revoke all on table public.push_subscriptions from public, anon, authenticated;
create policy "Riders see their own subscriptions"
  on public.push_subscriptions
  for select
  to authenticated
  using (rider_id = (select auth.uid()));

-- ---------- what the rider wants pushed ----------
-- No row: everything on. The inbox gets every entry either way.
create table public.notification_prefs (
  rider_id uuid primary key references public.profiles (id) on delete cascade,
  friends boolean not null default true,
  ride_outs boolean not null default true
);

comment on table public.notification_prefs is
  'Settings > Notifications: which kinds are pushed to the rider''s phones. The inbox gets them all.';

alter table public.notification_prefs enable row level security;
revoke all on table public.notification_prefs from public, anon, authenticated;
grant select, insert, update on table public.notification_prefs to authenticated;

create policy "Riders see their own notification settings"
  on public.notification_prefs for select to authenticated
  using (rider_id = (select auth.uid()));
create policy "Riders save their own notification settings"
  on public.notification_prefs for insert to authenticated
  with check (rider_id = (select auth.uid()));
create policy "Riders change their own notification settings"
  on public.notification_prefs for update to authenticated
  using (rider_id = (select auth.uid()))
  with check (rider_id = (select auth.uid()));

-- ---------- this phone, on and off ----------
-- The push services of the browsers RoadKin runs in. The function sends requests to these
-- addresses, so it must never be sent anywhere else.
create function private.is_push_service(endpoint text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[^\s]+$',
    false
  )
$$;

-- Saves this phone's subscription for the signed-in rider. A phone belongs to whoever is signed in
-- on it: signed in as someone else, it stops getting the last rider's notifications. At most ten
-- phones per rider; the oldest goes.
create function public.save_push_subscription(
  endpoint text,
  p256dh text,
  auth text,
  language text default 'en'
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
begin
  if not private.is_push_service(save_push_subscription.endpoint) then
    raise exception 'push.endpoint' using errcode = '22023';
  end if;

  insert into public.push_subscriptions as s (rider_id, endpoint, p256dh, auth, language)
  values (
    me,
    save_push_subscription.endpoint,
    save_push_subscription.p256dh,
    save_push_subscription.auth,
    save_push_subscription.language
  )
  on conflict on constraint push_subscriptions_endpoint_key do update
    set rider_id = excluded.rider_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        language = excluded.language,
        created_at = case when s.rider_id = excluded.rider_id then s.created_at else now() end;

  delete from public.push_subscriptions s
  where s.rider_id = me
    and s.id not in (
      select k.id from public.push_subscriptions k
      where k.rider_id = me
      order by (k.endpoint = save_push_subscription.endpoint) desc, k.created_at desc
      limit 10
    );
end;
$$;

-- Forgets this phone (turned off), or without an address every phone of the rider: "Sign out on all
-- devices" must also stop the notifications on a phone that was lost. Only the rider's own.
create function public.remove_push_subscription(endpoint text default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions s
  where s.rider_id = private.current_rider()
    and (
      remove_push_subscription.endpoint is null
      or s.endpoint = remove_push_subscription.endpoint
    );
  return found;
end;
$$;

-- ---------- handing an entry to the sender ----------
create function private.wants_push(rider uuid, kind text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (
      select case when wants_push.kind like 'friend\_%' then p.friends else p.ride_outs end
      from public.notification_prefs p
      where p.rider_id = wants_push.rider
    ),
    true
  )
$$;

-- After the change is saved, pg_net sends the request. Never fails the change.
create function private.notifications_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  address text;
  secret text;
begin
  if not private.wants_push(new.rider_id, new.kind)
     or not exists (select 1 from public.push_subscriptions s where s.rider_id = new.rider_id) then
    return null;
  end if;

  select v.decrypted_secret into address from vault.decrypted_secrets v where v.name = 'notify_url';
  select v.decrypted_secret into secret from vault.decrypted_secrets v where v.name = 'notify_secret';
  if address is null or secret is null then
    return null;
  end if;

  perform net.http_post(
    url := address,
    body := jsonb_build_object('notification', new.id),
    headers := jsonb_build_object('content-type', 'application/json', 'x-notify-secret', secret),
    timeout_milliseconds := 10000
  );
  return null;
exception
  when others then
    raise warning 'private.notifications_push: not sent (%)', sqlstate;
    return null;
end;
$$;

create trigger notifications_push
  after insert on public.notifications
  for each row execute function private.notifications_push();

-- What the function needs for one entry, a row per phone. Nothing once the entry no longer stands
-- (a request withdrawn a second later), was read, or the rider turned that kind off.
create function public.push_job(notification uuid)
returns table (
  endpoint text,
  p256dh text,
  auth text,
  language text,
  kind text,
  display_name text,
  rider_id uuid,
  ride_out_id uuid,
  destination_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth, s.language,
    n.kind, p.display_name, n.actor_id,
    case when n.kind <> 'ride_removed' then n.ride_out_id end,
    n.destination_name
  from public.notifications n
  join public.push_subscriptions s on s.rider_id = n.rider_id
  left join public.profiles p on p.id = n.actor_id
  where n.id = push_job.notification
    and n.read_at is null
    and private.wants_push(n.rider_id, n.kind)
    and private.notification_stands(n)
$$;

-- What became of it: the phone got it, or the browser is gone and so is its row.
create function public.push_result(endpoint text, gone boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if push_result.gone then
    delete from public.push_subscriptions s where s.endpoint = push_result.endpoint;
  else
    update public.push_subscriptions s set last_ok_at = now()
    where s.endpoint = push_result.endpoint;
  end if;
end;
$$;

-- ---------- who may call what ----------
revoke all on function private.is_push_service(text) from public, anon, authenticated;
revoke all on function private.wants_push(uuid, text) from public, anon, authenticated;
revoke all on function private.notifications_push() from public, anon, authenticated;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.remove_push_subscription(text) from public, anon;
revoke all on function public.push_job(uuid) from public, anon, authenticated;
revoke all on function public.push_result(text, boolean) from public, anon, authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;
grant execute on function public.push_job(uuid) to service_role;
grant execute on function public.push_result(text, boolean) to service_role;
