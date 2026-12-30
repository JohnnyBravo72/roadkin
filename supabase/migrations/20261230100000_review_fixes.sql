-- What the security review of 30 Dec 2026 found, closed (M13; docs/PROJECT_PLAN.md §10). Every step
-- takes a right away; no row changes.
--
--   1. Staff never learn who reported (F12). moderation_queue() never said it, but the read rule on
--      reports let a moderator ask the API for reporter_id. The column is no longer readable.
--   2. The audit log wrote reporter_id when a reporter deleted their account (the column is set to
--      null, which counted as a change). It now writes a report's decision only.
--   3. A rider could read which moderator reviewed their check-in, and which admin corrected their
--      points. Neither column is readable any more.
--   4. hide_road_report() asked is_moderator(), so a suspended moderator could still use it. It asks
--      may_moderate(), as every other moderation function does.

-- ---------- 1 ----------
revoke select on table public.reports from authenticated;
grant select (id, target_rider_id, context, context_id, reason, note, evidence, status, action,
  handled_by, handled_at, created_at) on table public.reports to authenticated;

-- ---------- 2 ----------
drop trigger reports_audit on public.reports;
create trigger reports_audit
  after update of status, action, handled_by, handled_at on public.reports
  for each row execute function private.audit('id');

-- ---------- 3 ----------
revoke select on table public.checkins from authenticated;
grant select (id, run_id, checkpoint_id, rider_id, created_at, distance_m, accuracy_m, status,
  photo_path, photo_due_by, flags, reviewed_at) on table public.checkins to authenticated;

revoke select on table public.points_ledger from authenticated;
grant select (id, rider_id, amount, kind, source_id, reverses, note, created_at)
  on table public.points_ledger to authenticated;

-- ---------- 4 ----------
create or replace function public.hide_road_report(report uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.may_moderate() then
    raise exception 'moderation.forbidden' using errcode = '42501';
  end if;
  update public.road_reports r set status = 'hidden', expires_at = now()
  where r.id = hide_road_report.report and r.status = 'active';
  if not found then
    return false;
  end if;
  insert into public.admin_audit_log (actor_id, action, table_name, row_id, after)
  values ((select auth.uid()), 'update', 'road_reports', hide_road_report.report::text,
          jsonb_build_object('status', 'hidden'));
  return true;
end;
$$;
