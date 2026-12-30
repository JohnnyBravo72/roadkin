-- What the project owner named as test content on 30 Dec 2026: three quests, two badges and one
-- partner are now only for testers. By id; on an empty database this changes nothing. Nothing is
-- deleted, and Admin turns each one back on.
update public.quests set testers_only = true where id in (
  '429d1db2-77bc-431a-9605-7852ffc159d7',
  '7c8ed084-acad-4990-9e66-c5c851d89465',
  'd6ed376b-badd-4a8b-9190-32ff36a37bc4'
);
update public.badges set testers_only = true where id in (
  'd64e2b0d-467b-4732-a8db-4cabc0694139',
  '50f585f0-fe73-400b-9d0a-9ae6fd54baed'
);
update public.partners set testers_only = true where id = '50de7dae-de98-4b75-a7c0-be903f12c159';
