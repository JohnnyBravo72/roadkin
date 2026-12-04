-- M1 task 6: contract step for profile photos (docs/PROJECT_PLAN.md; RK-024, RK-025).
--
-- 20261203180905_profile_photos.sql replaced profiles.avatar_url with avatar_path and kept the
-- old column until the app that uses avatar_path was live. It is live, and nothing uses
-- avatar_url any more: no row has a value, and no function, policy or view refers to it.
--
-- The column's check constraint and its column privileges go with it. public.my_profile()
-- returns the table's row type, which follows the change. No CASCADE: if anything else came to
-- depend on the column, this fails instead of dropping that too.
alter table public.profiles drop column avatar_url;
