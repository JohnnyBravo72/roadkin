-- The rest of the test content the project owner named on 30 Dec 2026: two quests, one partner, two
-- badges, one official challenge and two quest themes are now only for testers. By id; on an empty
-- database this changes nothing. Nothing is deleted, and Admin turns each one back on.
update public.quests set testers_only = true where id in (
  '80891cfa-c978-4f78-825d-faab274f5636',
  '9457e808-4420-45e1-b6de-a33363d5aa18'
);
update public.partners set testers_only = true where id = 'b8a369d8-6e9d-4a73-96a7-9871b026d1c8';
update public.badges set testers_only = true where id in (
  'c94bb5ed-56ce-4c15-b605-4b1dfbae38a7',
  'f11676ff-c7ba-41d5-8503-dfd3dfe3ea84'
);
update public.official_challenges set testers_only = true where id = '9a066f30-8670-4377-aa18-701ebc9b7be0';
update public.quest_themes set testers_only = true where id in (
  'e240f1d3-000c-4ceb-bb80-237a7fc89d4b',
  'cac02979-57af-4211-9286-975b4010f19c'
);
