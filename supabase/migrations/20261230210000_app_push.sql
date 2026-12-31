-- Notifications in the Android app (N6, docs/NATIVE_APP_PLAN.md): a phone's app is one more row in
-- push_subscriptions, so every rule about who gets what, when and how it is held stays the same.
--
-- Its address is 'fcm-app:' and the token Google gave the app; its keys are the app's own, so Google
-- carries the message and can't read it, as with a browser. The function `notify` knows the two apart.
--
-- As save_push_subscription() (*_push.sql): the phone belongs to whoever is signed in on it, at most
-- ten a rider. Errors: push.endpoint (22023: not such a token).
create function public.save_app_push(
  token text,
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
  address text := 'fcm-app:' || save_app_push.token;
begin
  -- The length apart: a pattern in Postgres counts to 255 at most.
  if save_app_push.token is null
    or length(save_app_push.token) not between 20 and 900
    or save_app_push.token !~ '^[A-Za-z0-9_:-]+$' then
    raise exception 'push.endpoint' using errcode = '22023';
  end if;

  insert into public.push_subscriptions as s (rider_id, endpoint, p256dh, auth, language)
  values (me, address, save_app_push.p256dh, save_app_push.auth, save_app_push.language)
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
      order by (k.endpoint = address) desc, k.created_at desc
      limit 10
    );
end;
$$;

revoke all on function public.save_app_push(text, text, text, text) from public, anon;
grant execute on function public.save_app_push(text, text, text, text) to authenticated;
