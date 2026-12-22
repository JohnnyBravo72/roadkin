-- Staff type the code from their authenticator app again after 12 hours (the project owner's
-- proposal of 22 Dec 2026, D80). docs/ARCHITECTURE.md §3.
--
-- Until now a session that had entered the code kept it until it signed out, for days if the phone
-- stayed signed in. Now the code counts for 12 hours from when it was typed. The sign-in token says
-- when: its `amr` list has a `totp` entry (or `mfa/totp`) with the time, renewed each time the
-- code is typed again. The database checks it, so a screen that forgot to ask opens nothing
-- either. Every staff function and read rule goes through this one function, through is_admin(),
-- is_moderator() and may_moderate().

create or replace function private.has_second_factor()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    and coalesce((
      select max((e ->> 'timestamp')::bigint)
      from jsonb_array_elements(
        case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
          then (select auth.jwt()) -> 'amr' else '[]'::jsonb end
      ) e
      where e ->> 'method' in ('totp', 'mfa/totp') and e ->> 'timestamp' ~ '^[0-9]{1,12}$'
    ), 0) > extract(epoch from now() - interval '12 hours')
$$;

comment on function private.has_second_factor() is
  'The session typed the code from the authenticator app (aal2) within the last 12 hours (D80).';
