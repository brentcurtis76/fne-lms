-- =============================================================================
-- 160-quote-totals.sql — GENERA fixes F23a (GES-3.16, GES-3.17).
-- Proves the stored totals of a quote (migration 20261126100000_quote_totals.sql):
--   * a new group quote's grand_total holds every group's flights (a) and the
--     early-payment discount of its programmes (d);
--   * daily viáticos count (nights + 1) days per person: from the quote's dates
--     in single mode (b), from each group's dates in group mode (c);
--   * a single-mode quote without viáticos keeps the total it had before;
--   * totals_rule: 2 on every new row whatever the insert says, and once 2 it stays 2 (f);
--   * a quote sent before this change (totals_rule NULL) keeps every total column
--     when the school opens it and when one of its groups changes; setting
--     totals_rule = 2 recomputes it with the corrected sum (e);
--   * save_quote_with_groups writes totals_rule from p_fields (recomputed) and
--     keeps an old quote's totals when p_fields has none; it still refuses an
--     empty list of groups (g).
-- Synthetic fixtures (uuids 16000000-…); everything rolls back.
-- =============================================================================

BEGIN;

SELECT plan(60);

-- -----------------------------------------------------------------------------
-- (1) Structure
-- -----------------------------------------------------------------------------
SELECT has_column('public', 'pasantias_quotes', 'totals_rule', 'pasantias_quotes has the column totals_rule');
SELECT col_type_is('public', 'pasantias_quotes', 'totals_rule', 'smallint', 'totals_rule is a smallint');
SELECT ok(
  EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS cfg
           WHERE p.oid = 'public.calculate_viaticos_totals()'::regprocedure
             AND cfg = 'search_path=public, pg_temp'),
  'calculate_viaticos_totals pins search_path = public, pg_temp');

-- -----------------------------------------------------------------------------
-- Fixtures (postgres): one owner, an active programme of 1000000 and an
-- inactive one of 700000.
-- -----------------------------------------------------------------------------
SELECT tests.create_supabase_user('f23a160_owner');
INSERT INTO public.profiles (id, email, name, approval_status, must_change_password)
VALUES (tests.get_supabase_uid('f23a160_owner'), 'f23a160_owner@test.local', 'f23a160_owner', 'approved', false);
SELECT set_config('f23a160.owner', tests.get_supabase_uid('f23a160_owner')::text, true);

INSERT INTO public.pasantias_programs (id, name, price, is_active)
VALUES
  ('16000000-0000-4000-8000-0000000000c1', 'Programa F23a-160 activo', 1000000, true),
  ('16000000-0000-4000-8000-0000000000c2', 'Programa F23a-160 inactivo', 700000, false);

-- -----------------------------------------------------------------------------
-- (a) A NEW group quote (draft): G1 2 people double, 4 nights, room 100000,
--     flight 500000; G2 3 people single, 2 nights, room 80000, flight 0; no
--     programmes. The quote's own flight_price (10000) is a placeholder that
--     group mode never uses.
--     accommodation 4 × 100000 × 1 + 2 × 80000 × 3 = 880000; flights 500000 × 2
--     = 1000000; grand_total 1880000; per person 1880000 / 5 = 376000.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-00000000000a', 'Cliente F23a-160 A', '2027-03-01', '2027-03-05', 10000, true, 'draft',
   tests.get_supabase_uid('f23a160_owner'));
INSERT INTO public.pasantias_quote_groups
  (id, quote_id, group_name, num_participants, arrival_date, departure_date, flight_price, room_type, room_price_per_night)
VALUES
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-00000000000a', 'G1', 2,
   '2027-03-01', '2027-03-05', 500000, 'double', 100000),
  ('16000000-0000-4000-8000-0000000000a2', '16000000-0000-4000-8000-00000000000a', 'G2', 3,
   '2027-03-01', '2027-03-03', 0, 'single', 80000);

SELECT is((SELECT num_pasantes FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000a'),
  5, '(a) the group quote counts 2 + 3 participants');
SELECT is((SELECT accommodation_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000a'),
  880000.00::numeric, '(a) accommodation 880000 (from its groups)');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000a'),
  1880000.00::numeric, '(a) grand_total 1880000 = accommodation 880000 + the groups'' flights 1000000');
SELECT is((SELECT total_per_person FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000a'),
  376000.00::numeric, '(a) total_per_person 376000 = 1880000 / 5');

-- -----------------------------------------------------------------------------
-- (b) A NEW single-mode quote: 4 people double, 2027-01-11 → 2027-01-16 (5 nights),
--     double room 60000, flight 200000, daily viáticos 50000.
--     viáticos 50000 × 6 days × 4 = 1200000, shown with 15 % = 1380000;
--     accommodation 5 × 60000 × 2 rooms = 600000; flights 200000 × 4 = 800000;
--     grand_total 600000 + 800000 + 1380000 = 2780000; per person 695000.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, double_room_price, num_pasantes,
   viaticos_type, viaticos_amount, use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-00000000000b', 'Cliente F23a-160 B', '2027-01-11', '2027-01-16', 200000, 'double', 60000, 4,
   'daily', 50000, false, 'draft', tests.get_supabase_uid('f23a160_owner'));

SELECT is((SELECT viaticos_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000b'),
  1200000.00::numeric, '(b) daily viáticos count 6 days: 50000 × 6 × 4 = 1200000');
SELECT is((SELECT viaticos_display_amount FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000b'),
  1380000.00::numeric, '(b) viaticos_display_amount 1380000 (1200000 + 15 %)');
SELECT is((SELECT accommodation_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000b'),
  600000.00::numeric, '(b) accommodation 5 nights × 60000 × 2 rooms = 600000');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000b'),
  2780000.00::numeric, '(b) grand_total 2780000 = 600000 + flights 800000 + viáticos 1380000');
SELECT is((SELECT total_per_person FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000b'),
  695000.00::numeric, '(b) total_per_person 695000 = 2780000 / 4');

-- -----------------------------------------------------------------------------
-- (c) A NEW group quote with daily viáticos 10000: groups of (2 people, 4 nights)
--     and (3 people, 2 nights), no room or flight prices. The quote's own dates
--     (0 nights) are a placeholder that group mode never uses.
--     viáticos 10000 × (5 × 2 + 3 × 3) = 190000; shown 218500; grand_total 218500.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, viaticos_type, viaticos_amount, use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-00000000000c', 'Cliente F23a-160 C', '2027-05-10', '2027-05-10', 0, 'daily', 10000, true, 'draft',
   tests.get_supabase_uid('f23a160_owner'));
INSERT INTO public.pasantias_quote_groups
  (id, quote_id, group_name, num_participants, arrival_date, departure_date, flight_price, room_type, room_price_per_night)
VALUES
  ('16000000-0000-4000-8000-0000000000c3', '16000000-0000-4000-8000-00000000000c', 'C1', 2,
   '2027-05-10', '2027-05-14', 0, 'double', 0),
  ('16000000-0000-4000-8000-0000000000c4', '16000000-0000-4000-8000-00000000000c', 'C2', 3,
   '2027-05-10', '2027-05-12', 0, 'single', 0);

SELECT is((SELECT num_pasantes FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000c'),
  5, '(c) the group quote counts 2 + 3 participants');
SELECT is((SELECT viaticos_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000c'),
  190000.00::numeric, '(c) daily viáticos per group: 10000 × (5 days × 2 + 3 days × 3) = 190000');
SELECT is((SELECT viaticos_display_amount FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000c'),
  218500.00::numeric, '(c) viaticos_display_amount 218500 (190000 + 15 %)');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000c'),
  218500.00::numeric, '(c) grand_total 218500 (viáticos only)');

-- -----------------------------------------------------------------------------
-- (d) A NEW group quote, the active programme of 1000000 and the inactive one
--     selected, early payment on; one group of 2 people double, 3 nights,
--     room 90000, flight 300000.
--     original_program_total 1000000 × 2 = 2000000; discount 500000 × 2 = 1000000;
--     program_total (1000000 − 500000) × 2 = 1000000; accommodation 3 × 90000 × 1
--     = 270000; flights 600000; grand_total 1870000; per person 935000.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, selected_programs, apply_early_bird_discount,
   use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-00000000000d', 'Cliente F23a-160 D', '2027-06-01', '2027-06-01', 0,
   ARRAY['16000000-0000-4000-8000-0000000000c1', '16000000-0000-4000-8000-0000000000c2']::uuid[], true,
   true, 'draft', tests.get_supabase_uid('f23a160_owner'));
INSERT INTO public.pasantias_quote_groups
  (id, quote_id, group_name, num_participants, arrival_date, departure_date, flight_price, room_type, room_price_per_night)
VALUES
  ('16000000-0000-4000-8000-0000000000d1', '16000000-0000-4000-8000-00000000000d', 'D1', 2,
   '2027-06-01', '2027-06-04', 300000, 'double', 90000);

SELECT is((SELECT original_program_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000d'),
  2000000.00::numeric, '(d) original_program_total 1000000 × 2 (the inactive programme is not counted)');
SELECT is((SELECT discount_amount FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000d'),
  1000000.00::numeric, '(d) discount_amount 500000 × 2');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000d'),
  1000000.00::numeric, '(d) program_total (1000000 − 500000) × 2');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000d'),
  1870000.00::numeric, '(d) grand_total 1870000 = flights 600000 + accommodation 270000 + programmes 1000000');
SELECT is((SELECT total_per_person FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000d'),
  935000.00::numeric, '(d) total_per_person 935000 = 1870000 / 2');

-- -----------------------------------------------------------------------------
-- Must still work: a single-mode quote without viáticos keeps the same total as
-- before: 3 people single, 2 nights, room 50000, flight 100000 →
-- accommodation 300000 + flights 300000 = 600000; per person 200000.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
   use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-0000000000e5', 'Cliente F23a-160 S', '2027-07-01', '2027-07-03', 100000, 'single', 50000, 3,
   false, 'draft', tests.get_supabase_uid('f23a160_owner'));
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e5'),
  600000.00::numeric, 'single mode without viáticos: grand_total 600000, as before');
SELECT is((SELECT total_per_person FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e5'),
  200000.00::numeric, 'single mode without viáticos: total_per_person 200000, as before');

-- A NEW group quote created as sent (createV2 can do this): its later updates
-- (the groups' trigger) recompute it, because it is new. 1 person, 1 night,
-- room 50000, flight 100000 → 150000.
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-0000000000e6', 'Cliente F23a-160 N', '2027-08-01', '2027-08-01', 0, true, 'sent',
   tests.get_supabase_uid('f23a160_owner'));
INSERT INTO public.pasantias_quote_groups
  (id, quote_id, group_name, num_participants, arrival_date, departure_date, flight_price, room_type, room_price_per_night)
VALUES
  ('16000000-0000-4000-8000-0000000000e7', '16000000-0000-4000-8000-0000000000e6', 'N1', 1,
   '2027-08-01', '2027-08-02', 100000, 'single', 50000);
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e6'),
  150000.00::numeric, 'a new group quote created as sent: grand_total 150000 (flight + room)');

-- -----------------------------------------------------------------------------
-- (f) totals_rule on new rows; once 2 it stays 2
-- -----------------------------------------------------------------------------
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000a'),
  2::smallint, '(f) a new group quote gets totals_rule 2');
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-00000000000b'),
  2::smallint, '(f) a new single-mode quote gets totals_rule 2');
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e6'),
  2::smallint, '(f) a new quote created as sent gets totals_rule 2');
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, num_pasantes, totals_rule, use_groups, status, created_by)
VALUES
  ('16000000-0000-4000-8000-0000000000f1', 'Cliente F23a-160 F1', '2027-09-01', '2027-09-02', 1, NULL, false, 'draft',
   tests.get_supabase_uid('f23a160_owner')),
  ('16000000-0000-4000-8000-0000000000f2', 'Cliente F23a-160 F2', '2027-09-01', '2027-09-02', 1, 7, false, 'draft',
   tests.get_supabase_uid('f23a160_owner'));
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000f1'),
  2::smallint, '(f) an insert that says totals_rule NULL still gets 2');
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000f2'),
  2::smallint, '(f) an insert that says totals_rule 7 still gets 2');
UPDATE public.pasantias_quotes SET totals_rule = NULL WHERE id = '16000000-0000-4000-8000-0000000000f1';
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000f1'),
  2::smallint, '(f) an UPDATE setting totals_rule to NULL leaves 2');

-- -----------------------------------------------------------------------------
-- (e) OLD sent quotes, made before this change: inserted with no trigger
--     running, status 'sent', group mode, totals_rule NULL, one group each
--     (2 people double, 4 nights, room 100000, flight 500000) and the totals the
--     old rule stored. E1 serves (e) and the first half of (g); E2 the
--     re-send of (e); E3 the second half of (g).
-- -----------------------------------------------------------------------------
SET LOCAL session_replication_role = replica;
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, num_pasantes, use_groups, status, totals_rule,
   accommodation_total, program_total, original_program_total, discount_amount,
   viaticos_type, viaticos_amount, viaticos_total, viaticos_display_amount, grand_total, total_per_person,
   valid_until, created_by, updated_at)
SELECT q.id, q.name, '2027-03-01', '2027-03-01', 0, 2, true, 'sent', NULL,
       400000.00, 0, 0, 0,
       NULL, 0, 0, 0, 3300000.00, 1650000.00,
       '2027-02-01', tests.get_supabase_uid('f23a160_owner'), '2026-01-01T00:00:00Z'
  FROM (VALUES ('16000000-0000-4000-8000-0000000000e1'::uuid, 'Cliente F23a-160 E1'),
               ('16000000-0000-4000-8000-0000000000e2'::uuid, 'Cliente F23a-160 E2'),
               ('16000000-0000-4000-8000-0000000000e3'::uuid, 'Cliente F23a-160 E3')) AS q(id, name);
INSERT INTO public.pasantias_quote_groups
  (id, quote_id, group_name, num_participants, arrival_date, departure_date, flight_price, room_type,
   room_price_per_night, accommodation_total, flight_total)
VALUES
  ('16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000e1', 'E1G', 2,
   '2027-03-01', '2027-03-05', 500000, 'double', 100000, 400000, 1000000),
  ('16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000e2', 'E2G', 2,
   '2027-03-01', '2027-03-05', 500000, 'double', 100000, 400000, 1000000),
  ('16000000-0000-4000-8000-0000000000b3', '16000000-0000-4000-8000-0000000000e3', 'E3G', 2,
   '2027-03-01', '2027-03-05', 500000, 'double', 100000, 400000, 1000000);
SET LOCAL session_replication_role = origin;

-- Every total column of a quote, to the cent.
CREATE FUNCTION pg_temp.totals160(p_id uuid) RETURNS text LANGUAGE sql AS $$
  SELECT row(q.num_pasantes, q.accommodation_total, q.program_total, q.original_program_total, q.discount_amount,
             q.viaticos_total, q.viaticos_display_amount, q.grand_total, q.total_per_person)::text
    FROM public.pasantias_quotes q WHERE q.id = p_id
$$;
CREATE TEMP TABLE snap160 (k text PRIMARY KEY, v text) ON COMMIT DROP;
INSERT INTO snap160 VALUES
  ('e1', pg_temp.totals160('16000000-0000-4000-8000-0000000000e1')),
  ('e3', pg_temp.totals160('16000000-0000-4000-8000-0000000000e3'));

SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  NULL::smallint, '(e) the old quote has totals_rule NULL');
SELECT is(pg_temp.totals160('16000000-0000-4000-8000-0000000000e1'),
  '(2,400000.00,0.00,0.00,0.00,0.00,0.00,3300000.00,1650000.00)',
  '(e) the old quote stores its old totals (grand_total 3300000, per person 1650000)');

-- (e) 1. A change to its group (room price 100000 → 120000): the group's trigger
--        touches the quote; the quote's totals stay as stored.
UPDATE public.pasantias_quote_groups SET room_price_per_night = 120000
 WHERE id = '16000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT accommodation_total FROM public.pasantias_quote_groups WHERE id = '16000000-0000-4000-8000-0000000000b1'),
  480000.00::numeric, '(e) the group''s own total moved to 480000 (its trigger ran)');
SELECT ok((SELECT updated_at > '2026-06-01' FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  '(e) the group''s trigger touched the old quote (updated_at moved)');
SELECT is(pg_temp.totals160('16000000-0000-4000-8000-0000000000e1'), (SELECT v FROM snap160 WHERE k = 'e1'),
  '(e) after the group change the old quote keeps every total column to the cent');
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  NULL::smallint, '(e) after the group change totals_rule is still NULL');

-- (e) 2. The school's first opening: status 'viewed' and viewed_at.
UPDATE public.pasantias_quotes SET status = 'viewed', viewed_at = now()
 WHERE id = '16000000-0000-4000-8000-0000000000e1';
SELECT is((SELECT status FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  'viewed', '(e) the opening marked the old quote viewed');
SELECT is(pg_temp.totals160('16000000-0000-4000-8000-0000000000e1'), (SELECT v FROM snap160 WHERE k = 'e1'),
  '(e) after the opening the old quote keeps every total column to the cent');
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  NULL::smallint, '(e) after the opening totals_rule is still NULL');

-- (e) 3. Re-sent (an UPDATE that sets totals_rule = 2) on E2, whose group has
--        room 100000: accommodation 400000 + flights 1000000 = 1400000; per person 700000.
UPDATE public.pasantias_quotes SET totals_rule = 2 WHERE id = '16000000-0000-4000-8000-0000000000e2';
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e2'),
  2::smallint, '(e) re-sent: totals_rule 2');
SELECT is((SELECT accommodation_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e2'),
  400000.00::numeric, '(e) re-sent: accommodation 400000 (from its group)');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e2'),
  1400000.00::numeric, '(e) re-sent: grand_total recomputed with the flights, 400000 + 1000000 = 1400000');
SELECT is((SELECT total_per_person FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e2'),
  700000.00::numeric, '(e) re-sent: total_per_person 700000 = 1400000 / 2');
SELECT is((SELECT num_pasantes FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e2'),
  2, '(e) re-sent: 2 participants (from its group)');

-- -----------------------------------------------------------------------------
-- (g) save_quote_with_groups (service role)
-- -----------------------------------------------------------------------------
SELECT has_function('public', 'save_quote_with_groups', ARRAY['uuid', 'jsonb', 'jsonb']::name[],
  '(g) save_quote_with_groups(uuid, jsonb, jsonb) still exists');
SELECT ok(
  lower(pg_get_functiondef('public.save_quote_with_groups(uuid, jsonb, jsonb)'::regprocedure)) ~ '''totals_rule''',
  '(g) totals_rule is in its allow-list');
SELECT function_privs_are('public', 'save_quote_with_groups', ARRAY['uuid', 'jsonb', 'jsonb']::name[],
  'authenticated', ARRAY[]::name[], '(g) authenticated still cannot execute it');

-- (g) 1. p_fields with totals_rule 2 on E1 (viewed; its group's room is now 120000):
--        accommodation 480000 + flights 1000000 = 1480000; per person 740000.
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$SELECT public.save_quote_with_groups('16000000-0000-4000-8000-0000000000e1',
      jsonb_build_object('totals_rule', 2, 'updated_by', current_setting('f23a160.owner')),
      '[{"id": "16000000-0000-4000-8000-0000000000b1"}]')$$,
  '(g) a save with totals_rule 2 in p_fields succeeds');
RESET ROLE;
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  2::smallint, '(g) the save wrote totals_rule 2');
SELECT is((SELECT accommodation_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  480000.00::numeric, '(g) recomputed: accommodation 480000 (from its group)');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  1480000.00::numeric, '(g) recomputed: grand_total 480000 + flights 1000000 = 1480000');
SELECT is((SELECT total_per_person FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  740000.00::numeric, '(g) recomputed: total_per_person 740000 = 1480000 / 2');
SELECT is((SELECT status FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e1'),
  'viewed', '(g) the status is not in p_fields and stays viewed');

-- (g) 2. p_fields without totals_rule on E3, its group changed to 3 people:
--        the save is written, the quote's totals are kept.
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $$SELECT public.save_quote_with_groups('16000000-0000-4000-8000-0000000000e3',
      '{"client_name": "Cliente F23a-160 E3b"}',
      '[{"id": "16000000-0000-4000-8000-0000000000b3", "num_participants": 3}]')$$,
  '(g) a save without totals_rule succeeds');
RESET ROLE;
SELECT is((SELECT client_name FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e3'),
  'Cliente F23a-160 E3b', '(g) the save wrote the quote''s name');
SELECT is((SELECT num_participants FROM public.pasantias_quote_groups WHERE id = '16000000-0000-4000-8000-0000000000b3'),
  3, '(g) the save wrote the group''s participants');
SELECT is(pg_temp.totals160('16000000-0000-4000-8000-0000000000e3'), (SELECT v FROM snap160 WHERE k = 'e3'),
  '(g) without totals_rule the old quote keeps every total column to the cent');
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e3'),
  NULL::smallint, '(g) without totals_rule in p_fields totals_rule stays NULL');

-- (g) 3. It still refuses an empty list of groups.
SET LOCAL ROLE service_role;
SELECT throws_ok($$SELECT public.save_quote_with_groups('16000000-0000-4000-8000-0000000000e3', '{"totals_rule": 2}', '[]')$$,
  '22023', 'groups_empty', '(g) an empty list is still refused (groups_empty)');
RESET ROLE;
SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16000000-0000-4000-8000-0000000000e3'),
  NULL::smallint, '(g) the refused save wrote nothing (totals_rule still NULL)');

SELECT * FROM finish();
ROLLBACK;
