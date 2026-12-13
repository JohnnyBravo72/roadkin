-- Invite codes without look-alikes (RK-155; D70 follow-up, 11 Dec 2026).
--
-- Codes have never used 0, 1, I, L or O. They did use 5 and S, 8 and B, 2 and Z, which a rider
-- can misread, especially in a messaging app's font, where a shared code is usually read. From
-- now on new codes leave out S, B and Z as well: 28 characters, 23456789ACDEFGHJKMNPQRTUVWXY.
--   - Codes already given out keep working until they expire (7 days): the shape check still
--     takes the old 31 characters, and a code is first looked up as typed.
--   - A new code typed with S, B or Z where it has 5, 8 or 2 still opens: when the code as typed
--     isn't found, it is looked up once more with S → 5, B → 8, Z → 2. A code that matches
--     neither way counts as one failed try, as before.
--   - Rider-link tokens and generated @handles come from the same generator, so they leave out
--     S, B and Z too; their checks (the 31 characters) still hold.
-- 8 characters from 28 give 3.8 × 10^11 codes; with 10 failed tries an hour, 5 open invites per
-- rider and 7 days to live, guessing one stays out of reach.

-- The characters new codes, link tokens and generated handles use.
create function private.kin_new_code_alphabet()
returns text
language sql
immutable
set search_path = ''
as $$ select '23456789ACDEFGHJKMNPQRTUVWXY' $$;

comment on function private.kin_code_alphabet() is
  'The characters a code may contain (codes given out before 11 Dec 2026 included). New codes use private.kin_new_code_alphabet().';

-- A new random code from the 28 characters. Random bytes from gen_random_uuid() (a strong random
-- source); bytes of 252 and over are skipped so every character is equally likely (252 = 9 × 28).
create or replace function private.new_kin_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := private.kin_new_code_alphabet();
  code text := '';
  random_bytes bytea;
  b integer;
  i integer;
begin
  while char_length(code) < 8 loop
    random_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    -- Bytes 6 and 8 of a v4 UUID carry the version and variant: skip them.
    for i in 0 .. 15 loop
      continue when i in (6, 8);
      b := get_byte(random_bytes, i);
      continue when b >= 252;
      code := code || substr(alphabet, (b % 28) + 1, 1);
      exit when char_length(code) = 8;
    end loop;
  end loop;
  return code;
end;
$$;

-- As in 20261205100000_kin_requests.sql, and a second lookup with the look-alikes read as the
-- characters new codes use.
create or replace function private.check_kin_code(
  rider uuid,
  raw_code text,
  out result text,
  out invite_id uuid,
  out inviter_id uuid
)
language plpgsql
volatile
set search_path = ''
as $$
declare
  code text := private.normalize_kin_code(raw_code);
  read_as_new text := translate(private.normalize_kin_code(raw_code), 'SBZ', '582');
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kin-code:' || rider::text, 0));

  if not private.kin_tries_left(rider) then
    result := 'too_many_tries';
    return;
  end if;

  if code ~ ('^[' || private.kin_code_alphabet() || ']{8}$') then
    select i.id, i.inviter_id into invite_id, inviter_id
    from public.kin_invites i
    where i.code_hash = private.kin_code_hash(code) and i.expires_at > now();

    if invite_id is null and read_as_new <> code then
      select i.id, i.inviter_id into invite_id, inviter_id
      from public.kin_invites i
      where i.code_hash = private.kin_code_hash(read_as_new) and i.expires_at > now();
    end if;
  end if;

  if invite_id is null then
    perform private.record_kin_failure(rider);
    result := 'invalid';
    return;
  end if;

  if inviter_id = rider then
    result := 'own';
    return;
  end if;

  result := case
    -- A block looks like any code that doesn't work.
    when private.blocks_between(rider, check_kin_code.inviter_id) then 'invalid'
    when private.are_kin(rider, check_kin_code.inviter_id) then 'already_kin'
    else 'ok'
  end;
end;
$$;

revoke all on function private.kin_new_code_alphabet() from public, anon, authenticated;
revoke all on function private.new_kin_code() from public, anon, authenticated;
revoke all on function private.check_kin_code(uuid, text) from public, anon, authenticated;
