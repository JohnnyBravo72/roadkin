-- A phone's address that the push service calls gone (RK-206, docs/ARCHITECTURE.md §6). A browser can
-- go on holding such an address. The app then saved it again at every start and looked registered,
-- until the next push failed again, and the rider heard nothing of it. Now the database remembers
-- the address and refuses it with push.gone, so the app registers anew at once.
--
-- Only a fingerprint and the day: not whose phone it was, nor the address itself.
create table private.gone_push_addresses (
  fingerprint text primary key,
  gone_on date not null default current_date
);
comment on table private.gone_push_addresses is
  'SHA-256 of push addresses the push service called gone, kept a year. Written by push_result(), read when a phone is saved.';
alter table private.gone_push_addresses enable row level security;
revoke all on table private.gone_push_addresses from public, anon, authenticated;

create function private.push_fingerprint(address text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(address, 'UTF8')), 'hex')
$$;

-- Also when a push finds it gone while the app saves it at that moment: whichever is second.
create function private.refuse_gone_push_address()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from private.gone_push_addresses g
    where g.fingerprint = private.push_fingerprint(new.endpoint)
  ) then
    raise exception 'push.gone' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger push_subscriptions_gone
  before insert on public.push_subscriptions
  for each row execute function private.refuse_gone_push_address();

create or replace function public.push_result(endpoint text, gone boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if push_result.gone then
    insert into private.gone_push_addresses (fingerprint)
    values (private.push_fingerprint(push_result.endpoint))
    on conflict (fingerprint) do update set gone_on = current_date;
    delete from private.gone_push_addresses g where g.gone_on < current_date - 365;
    delete from public.push_subscriptions s where s.endpoint = push_result.endpoint;
  else
    update public.push_subscriptions s set last_ok_at = now()
    where s.endpoint = push_result.endpoint;
  end if;
end;
$$;

revoke all on function private.push_fingerprint(text) from public, anon, authenticated;
revoke all on function private.refuse_gone_push_address() from public, anon, authenticated;
