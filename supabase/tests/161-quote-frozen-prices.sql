-- =============================================================================
-- 161-quote-frozen-prices.sql — GENERA fixes F23b (GES-3.18).
-- Proves that a quote keeps the programme prices it was sent with
-- (migration 20261211200100_quote_frozen_prices.sql):
--   * the frozen table: row level security on, no policy, closed to anon and
--     authenticated (permission denied), open to service_role; the freeze and the
--     totals run with their owner's rights, with search_path pinned, and nobody
--     signed in can call them directly;
--   * a quote inserted as sent keeps its programme price when the catalogue price
--     changes (a) and when the programme is switched off (b);
--   * a draft follows today's price (c); a draft moved to sent freezes at the
--     price of that moment (d);
--   * a programme added to a sent quote later is frozen at that moment's price (e);
--     taken off and added back, it returns at its first frozen price (f);
--   * a signed-in admin writes a sent quote and inserts a new sent quote: both
--     succeed, the totals keep the frozen price, the new quote is frozen (g);
--   * deleting a quote removes its frozen rows (h);
--   * the backfill's statement (a copy of the migration's) freezes an old sent
--     quote at today's active catalogue and skips a draft (i);
--   * send-back 1 (migration 20261211200200_quote_frozen_prices_fix.sql): a sent
--     quote set back to draft counts today's catalogue and, sent again, its
--     first frozen price (j); the totals lock the catalogue rows they count and
--     a signed-in admin still sends a draft (k);
--   * send-back 2: the lock holds every programme the quote names, switched on
--     or off; a switched-off one is still neither counted nor frozen (l).
-- Synthetic fixtures (uuids 16100000-…); everything rolls back.
-- =============================================================================

BEGIN;

SELECT plan(83);

-- -----------------------------------------------------------------------------
-- (1) Structure, rights and the trigger
-- -----------------------------------------------------------------------------
SELECT has_table('public', 'pasantias_quote_prices', 'the table pasantias_quote_prices exists');
SELECT col_is_pk('public', 'pasantias_quote_prices', ARRAY['quote_id', 'program_id'],
  'its primary key is (quote_id, program_id)');
SELECT col_type_is('public', 'pasantias_quote_prices', 'price', 'numeric(10,2)', 'price is numeric(10,2)');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.pasantias_quote_prices'::regclass),
  'row level security is on');
SELECT is((SELECT array_agg(policyname::text || ':' || permissive ORDER BY policyname) FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'pasantias_quote_prices'),
  ARRAY['forced_password_change_guard:RESTRICTIVE'],
  'the table has no policy that opens it: only the restrictive forced-password guard');
SELECT has_trigger('public', 'pasantias_quotes', 'freeze_quote_prices_trigger',
  'pasantias_quotes has freeze_quote_prices_trigger');
SELECT ok(pg_get_triggerdef((SELECT oid FROM pg_trigger WHERE tgname = 'freeze_quote_prices_trigger'
                                AND tgrelid = 'public.pasantias_quotes'::regclass))
          ~ 'AFTER INSERT OR UPDATE ON public.pasantias_quotes FOR EACH ROW EXECUTE FUNCTION freeze_quote_prices\(\)',
  'the freeze runs AFTER INSERT OR UPDATE, for each row');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.freeze_quote_prices()'::regprocedure),
  'freeze_quote_prices is SECURITY DEFINER');
SELECT ok(
  EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS cfg
           WHERE p.oid = 'public.freeze_quote_prices()'::regprocedure AND cfg = 'search_path=public, pg_temp'),
  'freeze_quote_prices pins search_path = public, pg_temp');
SELECT ok((SELECT prosecdef FROM pg_proc WHERE oid = 'public.calculate_viaticos_totals()'::regprocedure),
  'calculate_viaticos_totals is SECURITY DEFINER');
SELECT ok(
  EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proconfig) AS cfg
           WHERE p.oid = 'public.calculate_viaticos_totals()'::regprocedure AND cfg = 'search_path=public, pg_temp'),
  'calculate_viaticos_totals pins search_path = public, pg_temp');
SELECT ok(NOT has_function_privilege('anon', 'public.freeze_quote_prices()', 'EXECUTE'),
  'anon cannot execute freeze_quote_prices');
SELECT ok(NOT has_function_privilege('authenticated', 'public.freeze_quote_prices()', 'EXECUTE'),
  'authenticated cannot execute freeze_quote_prices');
SELECT ok(NOT has_function_privilege('anon', 'public.calculate_viaticos_totals()', 'EXECUTE'),
  'anon cannot execute calculate_viaticos_totals');
SELECT ok(NOT has_function_privilege('authenticated', 'public.calculate_viaticos_totals()', 'EXECUTE'),
  'authenticated cannot execute calculate_viaticos_totals');

-- -----------------------------------------------------------------------------
-- Fixtures (postgres): an owner, an active admin, three active programmes:
-- P1 1000000, P2 400000, P3 200000.
-- -----------------------------------------------------------------------------
SELECT tests.create_supabase_user('f23b161_owner');
SELECT tests.create_supabase_user('f23b161_admin');
INSERT INTO public.profiles (id, email, name, approval_status, must_change_password)
VALUES
  (tests.get_supabase_uid('f23b161_owner'), 'f23b161_owner@test.local', 'f23b161_owner', 'approved', false),
  (tests.get_supabase_uid('f23b161_admin'), 'f23b161_admin@test.local', 'f23b161_admin', 'approved', false)
ON CONFLICT (id) DO UPDATE SET must_change_password = EXCLUDED.must_change_password,
                               approval_status = EXCLUDED.approval_status;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
VALUES (tests.get_supabase_uid('f23b161_admin'), 'admin', NULL, true);
REFRESH MATERIALIZED VIEW public.user_roles_cache;
SELECT set_config('f23b161.admin', tests.get_supabase_uid('f23b161_admin')::text, true);

INSERT INTO public.pasantias_programs (id, name, description, price, display_order, is_active)
VALUES
  ('16100000-0000-4000-8000-0000000000c1', 'Programa F23b-161 uno', 'Descripción uno', 1000000, 1, true),
  ('16100000-0000-4000-8000-0000000000c2', 'Programa F23b-161 dos', 'Descripción dos', 400000, 2, true),
  ('16100000-0000-4000-8000-0000000000c3', 'Programa F23b-161 tres', NULL, 200000, 3, true);

-- The frozen price of one programme of one quote (NULL: no frozen row).
CREATE FUNCTION pg_temp.frozen161(p_quote uuid, p_program uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT f.price FROM public.pasantias_quote_prices f WHERE f.quote_id = p_quote AND f.program_id = p_program
$$;

-- -----------------------------------------------------------------------------
-- (a) Quote A, single mode, 3 people, no rooms or flights, P1 selected,
--     inserted as sent: program_total 1000000 × 3 = 3000000. Then P1 costs
--     1300000, and an update the totals recompute (rule 2) keeps 3000000.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
   selected_programs, use_groups, status, created_by)
VALUES
  ('16100000-0000-4000-8000-00000000000a', 'Cliente F23b-161 A', '2027-03-01', '2027-03-03', 0, 'single', 0, 3,
   ARRAY['16100000-0000-4000-8000-0000000000c1']::uuid[], false, 'sent', tests.get_supabase_uid('f23b161_owner'));

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  3000000.00::numeric, '(a) sent with P1 at 1000000: program_total 1000000 × 3');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c1'),
  1000000.00::numeric, '(a) P1 is frozen with quote A at 1000000');
SELECT is((SELECT name FROM public.pasantias_quote_prices
            WHERE quote_id = '16100000-0000-4000-8000-00000000000a' AND program_id = '16100000-0000-4000-8000-0000000000c1'),
  'Programa F23b-161 uno', '(a) the frozen row carries the programme''s name');

UPDATE public.pasantias_programs SET price = 1300000 WHERE id = '16100000-0000-4000-8000-0000000000c1';
UPDATE public.pasantias_quotes SET client_name = 'Cliente F23b-161 A2' WHERE id = '16100000-0000-4000-8000-00000000000a';

SELECT is((SELECT totals_rule FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  2::smallint, '(a) quote A is recomputed by the totals (rule 2)');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  3000000.00::numeric, '(a) after P1 rose to 1300000, program_total stays 1000000 × 3');
SELECT is((SELECT original_program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  3000000.00::numeric, '(a) original_program_total stays 3000000');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  3000000.00::numeric, '(a) grand_total stays 3000000');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c1'),
  1000000.00::numeric, '(a) the frozen row still says 1000000');

-- -----------------------------------------------------------------------------
-- (b) P1 switched off: quote A still counts it. With early payment on:
--     discount 500000 × 3 = 1500000, program_total (1000000 − 500000) × 3.
-- -----------------------------------------------------------------------------
UPDATE public.pasantias_programs SET is_active = false WHERE id = '16100000-0000-4000-8000-0000000000c1';
UPDATE public.pasantias_quotes SET apply_early_bird_discount = true WHERE id = '16100000-0000-4000-8000-00000000000a';

SELECT is((SELECT original_program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  3000000.00::numeric, '(b) P1 switched off is still counted at its frozen price: 1000000 × 3');
SELECT is((SELECT discount_amount FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  1500000.00::numeric, '(b) the switched-off programme still counts for the discount: 500000 × 3');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  1500000.00::numeric, '(b) program_total (1000000 − 500000) × 3');

UPDATE public.pasantias_programs SET is_active = true WHERE id = '16100000-0000-4000-8000-0000000000c1';
UPDATE public.pasantias_quotes SET apply_early_bird_discount = false WHERE id = '16100000-0000-4000-8000-00000000000a';

-- -----------------------------------------------------------------------------
-- (c) Draft D, 2 people, P1 (now 1300000): follows today's price and has no
--     frozen row; P1 at 1500000 → the draft follows.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
   selected_programs, use_groups, status, created_by)
VALUES
  ('16100000-0000-4000-8000-00000000000d', 'Cliente F23b-161 D', '2027-04-01', '2027-04-02', 0, 'single', 0, 2,
   ARRAY['16100000-0000-4000-8000-0000000000c1']::uuid[], false, 'draft', tests.get_supabase_uid('f23b161_owner'));

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000d'),
  2600000.00::numeric, '(c) a draft with P1 follows today''s 1300000: 1300000 × 2');
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-00000000000d'),
  0, '(c) a draft has no frozen row');

UPDATE public.pasantias_programs SET price = 1500000 WHERE id = '16100000-0000-4000-8000-0000000000c1';
UPDATE public.pasantias_quotes SET client_name = 'Cliente F23b-161 D2' WHERE id = '16100000-0000-4000-8000-00000000000d';

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000d'),
  3000000.00::numeric, '(c) the draft follows P1 to 1500000: 1500000 × 2');
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-00000000000d'),
  0, '(c) the draft still has no frozen row');

-- -----------------------------------------------------------------------------
-- (d) Draft D moved to sent: frozen at that moment's 1500000; P1 at 1700000
--     later does not move it.
-- -----------------------------------------------------------------------------
UPDATE public.pasantias_quotes SET status = 'sent' WHERE id = '16100000-0000-4000-8000-00000000000d';

SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000d', '16100000-0000-4000-8000-0000000000c1'),
  1500000.00::numeric, '(d) sending the draft froze P1 at 1500000');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000d'),
  3000000.00::numeric, '(d) sent: program_total 1500000 × 2');

UPDATE public.pasantias_programs SET price = 1700000 WHERE id = '16100000-0000-4000-8000-0000000000c1';
UPDATE public.pasantias_quotes SET client_name = 'Cliente F23b-161 D3' WHERE id = '16100000-0000-4000-8000-00000000000d';

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000d'),
  3000000.00::numeric, '(d) after P1 rose to 1700000 the sent quote stays 1500000 × 2');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000d', '16100000-0000-4000-8000-0000000000c1'),
  1500000.00::numeric, '(d) the frozen row still says 1500000');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c1'),
  1000000.00::numeric, '(d) quote A''s frozen P1 is still 1000000');

-- -----------------------------------------------------------------------------
-- (e) P2 (400000) added to sent quote A: frozen at 400000;
--     program_total (1000000 + 400000) × 3 = 4200000. P2 at 900000 later does
--     not move it.
-- -----------------------------------------------------------------------------
UPDATE public.pasantias_quotes
   SET selected_programs = ARRAY['16100000-0000-4000-8000-0000000000c1', '16100000-0000-4000-8000-0000000000c2']::uuid[]
 WHERE id = '16100000-0000-4000-8000-00000000000a';

SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c2'),
  400000.00::numeric, '(e) P2 added to the sent quote is frozen at 400000');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  4200000.00::numeric, '(e) program_total (1000000 frozen + 400000) × 3');

UPDATE public.pasantias_programs SET price = 900000 WHERE id = '16100000-0000-4000-8000-0000000000c2';
UPDATE public.pasantias_quotes SET client_name = 'Cliente F23b-161 A3' WHERE id = '16100000-0000-4000-8000-00000000000a';

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  4200000.00::numeric, '(e) after P2 rose to 900000 program_total stays 4200000');

-- -----------------------------------------------------------------------------
-- (f) P2 taken off quote A, then added back after P2 costs 950000: its frozen
--     row is kept and it returns at 400000.
-- -----------------------------------------------------------------------------
SELECT set_config('f23b161.p2_frozen_at',
  (SELECT frozen_at::text FROM public.pasantias_quote_prices
    WHERE quote_id = '16100000-0000-4000-8000-00000000000a' AND program_id = '16100000-0000-4000-8000-0000000000c2'),
  true);
UPDATE public.pasantias_quotes
   SET selected_programs = ARRAY['16100000-0000-4000-8000-0000000000c1']::uuid[]
 WHERE id = '16100000-0000-4000-8000-00000000000a';

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  3000000.00::numeric, '(f) P2 taken off: program_total back to 1000000 × 3');
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-00000000000a'),
  2, '(f) P2''s frozen row is kept after it was taken off');

UPDATE public.pasantias_programs SET price = 950000 WHERE id = '16100000-0000-4000-8000-0000000000c2';
UPDATE public.pasantias_quotes
   SET selected_programs = ARRAY['16100000-0000-4000-8000-0000000000c1', '16100000-0000-4000-8000-0000000000c2']::uuid[]
 WHERE id = '16100000-0000-4000-8000-00000000000a';

SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c2'),
  400000.00::numeric, '(f) P2 added back keeps its first frozen price 400000');
SELECT is((SELECT frozen_at::text FROM public.pasantias_quote_prices
            WHERE quote_id = '16100000-0000-4000-8000-00000000000a' AND program_id = '16100000-0000-4000-8000-0000000000c2'),
  current_setting('f23b161.p2_frozen_at'), '(f) P2''s frozen row was not rewritten (same frozen_at)');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  4200000.00::numeric, '(f) P2 back at 400000: program_total (1000000 + 400000) × 3');

-- -----------------------------------------------------------------------------
-- (g) A signed-in admin (role authenticated, with the claims) writes sent
--     quote A and inserts a new sent quote G with P3 (200000), 1 person.
-- -----------------------------------------------------------------------------
SELECT tests.authenticate_as('f23b161_admin');
SELECT lives_ok(
  $$UPDATE public.pasantias_quotes SET notes = 'Nota F23b-161 admin' WHERE id = '16100000-0000-4000-8000-00000000000a'$$,
  '(g) a signed-in admin updates a sent quote (the totals read the closed table with their owner''s rights)');
SELECT lives_ok(
  format($$INSERT INTO public.pasantias_quotes
             (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
              selected_programs, use_groups, status, created_by)
           VALUES ('16100000-0000-4000-8000-00000000000e', 'Cliente F23b-161 G', '2027-05-01', '2027-05-02', 0, 'single', 0, 1,
                   ARRAY['16100000-0000-4000-8000-0000000000c3']::uuid[], false, 'sent', %L)$$,
         current_setting('f23b161.admin')),
  '(g) a signed-in admin inserts a new sent quote (the freeze runs with its owner''s rights)');
SELECT throws_ok($$SELECT count(*) FROM public.pasantias_quote_prices$$, '42501', NULL,
  '(g) the signed-in admin still cannot read the frozen table');
RESET ROLE;
SELECT set_config('request.jwt.claims', NULL, true);

SELECT is((SELECT notes FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  'Nota F23b-161 admin', '(g) the admin''s update was written');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a'),
  4200000.00::numeric, '(g) after the admin''s update quote A keeps its frozen total 4200000');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000e', '16100000-0000-4000-8000-0000000000c3'),
  200000.00::numeric, '(g) the admin''s new sent quote froze P3 at 200000');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000e'),
  200000.00::numeric, '(g) the admin''s new sent quote: program_total 200000 × 1');

-- -----------------------------------------------------------------------------
-- (2) The frozen table is closed to anon and authenticated, open to service_role.
-- -----------------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('role', 'anon', true);
SELECT throws_ok($$SELECT * FROM public.pasantias_quote_prices$$, '42501', NULL, 'anon: SELECT denied');
SELECT throws_ok($$INSERT INTO public.pasantias_quote_prices (quote_id, program_id, name, price)
                   VALUES ('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c3', 'x', 1)$$,
  '42501', NULL, 'anon: INSERT denied');
SELECT throws_ok($$UPDATE public.pasantias_quote_prices SET price = 1$$, '42501', NULL, 'anon: UPDATE denied');
SELECT throws_ok($$DELETE FROM public.pasantias_quote_prices$$, '42501', NULL, 'anon: DELETE denied');
RESET ROLE;
SELECT set_config('request.jwt.claims', NULL, true);

SELECT tests.authenticate_as('f23b161_owner');
SELECT throws_ok($$SELECT * FROM public.pasantias_quote_prices$$, '42501', NULL, 'authenticated: SELECT denied');
SELECT throws_ok($$INSERT INTO public.pasantias_quote_prices (quote_id, program_id, name, price)
                   VALUES ('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c3', 'x', 1)$$,
  '42501', NULL, 'authenticated: INSERT denied');
SELECT throws_ok($$UPDATE public.pasantias_quote_prices SET price = 1$$, '42501', NULL, 'authenticated: UPDATE denied');
SELECT throws_ok($$DELETE FROM public.pasantias_quote_prices$$, '42501', NULL, 'authenticated: DELETE denied');
RESET ROLE;
SELECT set_config('request.jwt.claims', NULL, true);

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT set_config('role', 'service_role', true);
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-00000000000a'),
  2, 'service_role: reads the frozen rows');
RESET ROLE;
SELECT set_config('request.jwt.claims', NULL, true);
SELECT ok(has_table_privilege('service_role', 'public.pasantias_quote_prices', 'INSERT'), 'service_role holds INSERT');
SELECT ok(has_table_privilege('service_role', 'public.pasantias_quote_prices', 'UPDATE'), 'service_role holds UPDATE');
SELECT ok(has_table_privilege('service_role', 'public.pasantias_quote_prices', 'DELETE'), 'service_role holds DELETE');
SELECT ok(NOT has_table_privilege('authenticated', 'public.pasantias_quote_prices', 'TRUNCATE'), 'authenticated holds no TRUNCATE');
SELECT ok(NOT has_table_privilege('anon', 'public.pasantias_quote_prices', 'TRUNCATE'), 'anon holds no TRUNCATE');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000a', '16100000-0000-4000-8000-0000000000c1'),
  1000000.00::numeric, 'the denied writes changed nothing (P1 of quote A still 1000000)');

-- -----------------------------------------------------------------------------
-- (h) Deleting a quote removes its frozen rows; another quote's stay.
-- -----------------------------------------------------------------------------
DELETE FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-00000000000a';
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-00000000000a'),
  0, '(h) deleting quote A removed its frozen rows');
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-00000000000d'),
  1, '(h) quote D''s frozen row stays');

-- -----------------------------------------------------------------------------
-- (i) The backfill's statement (a copy of the migration's section 4): an old
--     sent quote OS (inserted with no trigger running, so no frozen row) gets
--     today's active prices; P2 switched off is not frozen; an old draft OD gets
--     nothing; the old quote's totals are not touched.
-- -----------------------------------------------------------------------------
UPDATE public.pasantias_programs SET is_active = false WHERE id = '16100000-0000-4000-8000-0000000000c2';
SET LOCAL session_replication_role = replica;
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, num_pasantes, selected_programs, use_groups, status, totals_rule,
   program_total, grand_total, created_by)
VALUES
  ('16100000-0000-4000-8000-0000000000f1', 'Cliente F23b-161 OS', '2027-06-01', '2027-06-02', 1,
   ARRAY['16100000-0000-4000-8000-0000000000c1', '16100000-0000-4000-8000-0000000000c2']::uuid[], false, 'sent', NULL,
   111.00, 111.00, tests.get_supabase_uid('f23b161_owner')),
  ('16100000-0000-4000-8000-0000000000f2', 'Cliente F23b-161 OD', '2027-06-01', '2027-06-02', 1,
   ARRAY['16100000-0000-4000-8000-0000000000c1']::uuid[], false, 'draft', NULL,
   222.00, 222.00, tests.get_supabase_uid('f23b161_owner'));
SET LOCAL session_replication_role = origin;
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices
            WHERE quote_id IN ('16100000-0000-4000-8000-0000000000f1', '16100000-0000-4000-8000-0000000000f2')),
  0, '(i) the old quotes have no frozen row before the backfill');

INSERT INTO public.pasantias_quote_prices
  (quote_id, program_id, name, description, pdf_url, price, display_order)
SELECT q.id, p.id, p.name, p.description, p.pdf_url, p.price, p.display_order
  FROM public.pasantias_quotes q
  JOIN public.pasantias_programs p
    ON p.id = ANY (q.selected_programs)
   AND p.is_active = true
 WHERE q.status IS DISTINCT FROM 'draft'
ON CONFLICT DO NOTHING;

SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-0000000000f1', '16100000-0000-4000-8000-0000000000c1'),
  1700000.00::numeric, '(i) the old sent quote is frozen at today''s active P1 (1700000)');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-0000000000f1', '16100000-0000-4000-8000-0000000000c2'),
  NULL::numeric, '(i) the switched-off P2 is not frozen');
SELECT is((SELECT count(*)::int FROM public.pasantias_quote_prices WHERE quote_id = '16100000-0000-4000-8000-0000000000f2'),
  0, '(i) the old draft gets no frozen row');
SELECT is((SELECT grand_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-0000000000f1'),
  111.00::numeric, '(i) the old sent quote''s stored total is not touched');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-00000000000d', '16100000-0000-4000-8000-0000000000c1'),
  1500000.00::numeric, '(i) an existing frozen row is not rewritten by the backfill (quote D still 1500000)');

-- -----------------------------------------------------------------------------
-- (j) Send-back 1, point 2 (migration 20261211200200): a sent quote set back to
--     draft (a direct write; the PUT refuses it) counts today's catalogue; its
--     frozen row is kept, and sent again it counts the first frozen price.
--     Quote J, 2 people, P4 sent at 500000; P4 then costs 800000.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_programs (id, name, price, display_order, is_active)
VALUES ('16100000-0000-4000-8000-0000000000c4', 'Programa F23b-161 cuatro', 500000, 4, true);
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
   selected_programs, use_groups, status, created_by)
VALUES
  ('16100000-0000-4000-8000-0000000000a7', 'Cliente F23b-161 J', '2027-07-01', '2027-07-02', 0, 'single', 0, 2,
   ARRAY['16100000-0000-4000-8000-0000000000c4']::uuid[], false, 'sent', tests.get_supabase_uid('f23b161_owner'));
UPDATE public.pasantias_programs SET price = 800000 WHERE id = '16100000-0000-4000-8000-0000000000c4';
UPDATE public.pasantias_quotes SET status = 'draft' WHERE id = '16100000-0000-4000-8000-0000000000a7';

SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-0000000000a7'),
  1600000.00::numeric, '(j) set back to draft after the rise: program_total at today''s 800000 × 2');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-0000000000a7', '16100000-0000-4000-8000-0000000000c4'),
  500000.00::numeric, '(j) the draft keeps its frozen row (500000)');

UPDATE public.pasantias_quotes SET status = 'sent' WHERE id = '16100000-0000-4000-8000-0000000000a7';
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-0000000000a7'),
  1000000.00::numeric, '(j) sent again: program_total back at the first frozen 500000 × 2');

-- -----------------------------------------------------------------------------
-- (k) Send-back 1, point 3 (and send-back 2): the totals lock every catalogue
--     row the quote names, switched on or off (FOR SHARE), before counting; a signed-in admin still sends a draft
--     (the function runs with its owner's rights, so the lock needs no new right).
--     Quote K, 1 person, P4 (800000), a draft of the admin.
-- -----------------------------------------------------------------------------
SELECT ok(lower(pg_get_functiondef('public.calculate_viaticos_totals()'::regprocedure))
          ~ 'perform 1\s+from public\.pasantias_programs p\s+where p\.id = any \(new\.selected_programs\)\s+order by p\.id\s+for share',
  '(k) calculate_viaticos_totals locks every catalogue row the quote names (FOR SHARE, no is_active filter)');
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
   selected_programs, use_groups, status, created_by)
VALUES
  ('16100000-0000-4000-8000-0000000000a8', 'Cliente F23b-161 K', '2027-08-01', '2027-08-02', 0, 'single', 0, 1,
   ARRAY['16100000-0000-4000-8000-0000000000c4']::uuid[], false, 'draft', current_setting('f23b161.admin')::uuid);
SELECT tests.authenticate_as('f23b161_admin');
SELECT lives_ok(
  $$UPDATE public.pasantias_quotes SET status = 'sent' WHERE id = '16100000-0000-4000-8000-0000000000a8'$$,
  '(k) a signed-in admin sends a draft (the lock runs with the function owner''s rights)');
RESET ROLE;
SELECT set_config('request.jwt.claims', NULL, true);
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-0000000000a8', '16100000-0000-4000-8000-0000000000c4'),
  800000.00::numeric, '(k) the admin''s send froze P4 at 800000');
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-0000000000a8'),
  800000.00::numeric, '(k) the price counted is the price frozen: program_total 800000 × 1');

-- -----------------------------------------------------------------------------
-- (l) Send-back 2: the lock also holds a programme that is switched off. A draft
--     of the admin names P4 (800000, on) and P5 (600000, off); the signed-in
--     admin sends it: the send succeeds, the total counts P4 only, and P5 gets
--     no frozen row. Quote L, 1 person.
-- -----------------------------------------------------------------------------
INSERT INTO public.pasantias_programs (id, name, price, display_order, is_active)
VALUES ('16100000-0000-4000-8000-0000000000c5', 'Programa F23b-161 cinco', 600000, 5, false);
INSERT INTO public.pasantias_quotes
  (id, client_name, arrival_date, departure_date, flight_price, room_type, single_room_price, num_pasantes,
   selected_programs, use_groups, status, created_by)
VALUES
  ('16100000-0000-4000-8000-0000000000a9', 'Cliente F23b-161 L', '2027-09-01', '2027-09-02', 0, 'single', 0, 1,
   ARRAY['16100000-0000-4000-8000-0000000000c4', '16100000-0000-4000-8000-0000000000c5']::uuid[], false, 'draft',
   current_setting('f23b161.admin')::uuid);
SELECT tests.authenticate_as('f23b161_admin');
SELECT lives_ok(
  $$UPDATE public.pasantias_quotes SET status = 'sent' WHERE id = '16100000-0000-4000-8000-0000000000a9'$$,
  '(l) a signed-in admin sends a draft that names a switched-off programme (the lock holds it too)');
RESET ROLE;
SELECT set_config('request.jwt.claims', NULL, true);
SELECT is((SELECT program_total FROM public.pasantias_quotes WHERE id = '16100000-0000-4000-8000-0000000000a9'),
  800000.00::numeric, '(l) the switched-off P5 is not counted: program_total 800000 × 1 (P4 only)');
SELECT is(pg_temp.frozen161('16100000-0000-4000-8000-0000000000a9', '16100000-0000-4000-8000-0000000000c5'),
  NULL::numeric, '(l) the switched-off P5 has no frozen row');

SELECT * FROM finish();
ROLLBACK;
