-- F7 (M5 task 10, small UI fixes batch 1): a bike photo's width and height in pixels, so Home's
-- card has the photo's shape from its first frame instead of jumping from 16:10 once the photo
-- has loaded. docs/ARCHITECTURE.md §4 (Garage), PROJECT_PLAN.md M5 task 10.
--
-- The app sets both when it uploads a photo (it made the photo, so it knows its size). Photos
-- uploaded before get theirs the first time the owner's app shows them; until then both are
-- null and the app measures the photo as before. Both or neither. The app makes photos at most
-- 1600 px on the long side; 4096 leaves room without allowing nonsense.
--
-- Nullable columns: the app that is live while this is applied doesn't read them, so this goes
-- on the hosted project before the app that uses them (expand first).

alter table public.bike_photos
  add column width smallint check (width between 1 and 4096),
  add column height smallint check (height between 1 and 4096),
  add constraint bike_photos_size_both check ((width is null) = (height is null));

comment on column public.bike_photos.width is
  'The photo''s width in pixels, set by the app at upload or the first time the owner''s app shows it; null until then.';
comment on column public.bike_photos.height is
  'The photo''s height in pixels; null exactly when width is.';

-- The owner sets them with the photo, or later on a photo of their own (the existing policies:
-- insert only to their own bikes, update only their own photos).
grant insert (width, height) on table public.bike_photos to authenticated;
grant update (width, height) on table public.bike_photos to authenticated;
