-- M7 task 2, the last step: profiles.role goes (RK-190, D24, D77).
--
-- Staff roles live in private.staff since *_staff.sql. Checked on the hosted project before this ran,
-- 18 Dec 2026: no function, read rule, view or column privilege used profiles.role, every row held
-- 'rider', and no version of the app reads it. Expand and contract: the app stopped first, this
-- drops it (CLAUDE.md). The live data was dumped first (npm run dump:live), as D75 asks.

alter table public.profiles drop column role;

comment on table public.profiles is
  'public: signed-in riders see name, photo and verified badge. private (default): only the owner, and accepted Kin. Staff roles are in private.staff.';
