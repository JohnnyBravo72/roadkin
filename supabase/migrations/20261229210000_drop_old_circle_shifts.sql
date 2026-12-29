-- M8 (RK-207): the hidden circle's first version goes (project owner, 29 Dec 2026).
--
-- 20261229200000 replaced its one shift per rider with private.ride_circle_keys; since then nothing
-- reads or writes this table: random numbers only, no positions. Without cascade: if anything still
-- depended on either, this stops and changes nothing.

drop table private.ride_circle_shifts restrict;
drop function private.secret_fraction() restrict;
