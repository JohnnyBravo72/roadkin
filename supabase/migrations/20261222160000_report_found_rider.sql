-- Report a rider whose card the reporter can open (RK-106, RK-223; the project owner's OK of 22 Dec
-- 2026). docs/ARCHITECTURE.md §5.
--
-- A rider's screen offers Report on every card it shows, but until now the database took a report
-- only about a rider the reporter could see (a public profile or a friend), had blocked, had a
-- friend request with, or rode with. A private rider found by their @handle or link showed a card
-- and a Report button that then failed. Now the rule is the screen's: a report is taken about any
-- rider whose card the reporter can open (public.rider_profile), with the @handle or link token
-- they found them with, as well as in the cases before. Never about oneself; the answer for anyone
-- else stays 'not_found', the same as for a rider who doesn't exist.

drop function public.report_rider(uuid, text, text);

-- Answers 'sent', 'daily_limit' or 'not_found'. Errors: report.reason, report.note (22023).
create function public.report_rider(rider uuid, reason text, note text default null, found_with text default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := private.current_rider();
  who public.profiles%rowtype;
begin
  select * into who from public.profiles p where p.id = report_rider.rider;
  if not found or who.id = me or not (
    exists (select 1 from public.rider_profile(who.id, report_rider.found_with))
    or private.can_see_profile(who.id)
    or exists (select 1 from public.rider_blocks b where b.blocker_id = me and b.blocked_id = who.id)
    or exists (
      select 1 from public.kin_requests q
      where (q.sender_id = me and q.recipient_id = who.id)
         or (q.sender_id = who.id and q.recipient_id = me)
    )
    or private.rode_together(me, who.id)
  ) then
    return 'not_found';
  end if;
  return private.file_report(
    who.id, 'profile', null, report_rider.reason, report_rider.note,
    jsonb_build_object('display_name', who.display_name, 'handle', who.handle)
  );
end;
$$;

revoke all on function public.report_rider(uuid, text, text, text) from public, anon;
grant execute on function public.report_rider(uuid, text, text, text) to authenticated;
