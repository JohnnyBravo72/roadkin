-- M3.4, contract step: accept_kin_invite goes. docs/ARCHITECTURE.md §5 (Kin requests and Block).
--
-- It made two riders Kin at once from an invite code. Since M3.3a (live on 7 Dec 2026) the app
-- opens an invite with open_kin_invite instead, which turns it into a request from the inviter
-- that the rider answers like any other (decision T). Nothing calls accept_kin_invite any more.
drop function public.accept_kin_invite(text);
