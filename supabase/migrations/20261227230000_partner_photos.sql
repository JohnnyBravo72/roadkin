-- Partner pages: a cover, up to six photos, and "Sponsored" (project owner, 27 Dec 2026, D87, D88;
-- RK-189, RK-193). Three new columns; nothing existing changes. The files go where logos do, under
-- the storage rule for partners/<partner id>/… (*_partners.sql). "Sponsored" is only a label riders
-- see: it moves nobody up a list, and no payment goes through the app.
-- docs/ARCHITECTURE.md §3, Partners.

-- Up to six files of partners, none missing. The check runs with the rights of whoever writes.
create function private.partner_photos_ok(paths text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(partner_photos_ok.paths) <= 6
    and not exists (
      select 1 from unnest(partner_photos_ok.paths) p (path)
      where p.path is null or p.path !~ '^partners/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
    )
$$;
revoke all on function private.partner_photos_ok(text[]) from public, anon;
grant execute on function private.partner_photos_ok(text[]) to authenticated;

alter table public.partners
  add column cover_path text check (
    cover_path is null or cover_path ~ '^partners/[0-9a-f-]{36}/[0-9]{13}\.(webp|jpg|png)$'
  ),
  -- In the order they show.
  add column photo_paths text[] not null default '{}' check (private.partner_photos_ok(photo_paths)),
  add column sponsored boolean not null default false;

comment on column public.partners.sponsored is
  'Riders see "Sponsored" on this partner, in lists and on its page (D88). It changes no order.';
