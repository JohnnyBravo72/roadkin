-- Pick back for SOS (D82, M6 task 6, part 3). Riders who may alert me (where the "A picked you to
-- get their SOS" entry and push lead) offers "Also pick A to get my SOS". Picking back is
-- add_sos_friend(A), unchanged: A is told and can say no, and it refuses a rider who isn't a friend
-- or is across a block, either way. Never automatic. This only lets the screen know, for each rider
-- who picked me, whether I picked them: 'none', 'picked', or 'said_no' (they said no to mine).

drop function public.my_sos_riders();
create function public.my_sos_riders()
returns table (
  rider_id uuid,
  display_name text,
  avatar_path text,
  picked_at timestamptz,
  opted_out boolean,
  my_pick text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.rider_id, p.display_name, p.avatar_path, s.created_at, s.opted_out_at is not null,
    case
      when mine.rider_id is null then 'none'
      when mine.opted_out_at is null then 'picked'
      else 'said_no'
    end
  from public.sos_friends s
  join public.profiles p on p.id = s.rider_id
  left join public.sos_friends mine
    on mine.rider_id = s.friend_id and mine.friend_id = s.rider_id
  where s.friend_id = (select auth.uid())
    and not private.blocks_between(s.rider_id, s.friend_id)
  order by s.created_at desc
$$;

revoke all on function public.my_sos_riders() from public, anon;
grant execute on function public.my_sos_riders() to authenticated;
