-- =============================================================================
-- Correos release 10 — the record of test emails and the ceiling of 20 tests
-- per admin per sixty minutes (pgTAP).
--
-- Covers the database half of:
--   M1  one new table (who, when, which campaign if any, own account or typed
--       address, the outcome; no address, no content) and two functions
--   M2  every rule on text written as column::text = ANY (ARRAY[...])
--   M3  row security on; anon and authenticated hold no right on the table
--       and cannot execute either function; only service_role can; the 20th
--       claim within the hour is granted, the 21st refused (with the wait),
--       another admin's is granted, a claim older than an hour no longer
--       counts, one younger still does; a refused claim writes nothing
--   M4  no function deletes a row; no unique index besides the primary key
--   P9  an outcome is written once; a finished entry is never changed
--
-- WHAT THIS FILE CANNOT SHOW: two claims of one admin at the same instant in
-- two sessions (the claim takes a per-admin transaction advisory lock before
-- it counts; shown here by the lock being present in the function and by
-- claims one after the other).
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(95);

\set admin_a '''00000000-0000-0000-0000-0000000190a1'''
\set admin_b '''00000000-0000-0000-0000-0000000190b2'''
\set admin_c '''00000000-0000-0000-0000-0000000190c3'''
\set admin_d '''00000000-0000-0000-0000-0000000190d4'''
\set docente '''00000000-0000-0000-0000-0000000190dd'''
\set campaign '''19000000-0000-4000-8000-0000000000e1'''

CREATE OR REPLACE FUNCTION pg_temp.r10_functions() RETURNS text[] AS $$
  SELECT ARRAY[
    'public.email_test_send_claim(uuid, uuid, text)',
    'public.email_test_send_outcome(uuid, text)'
  ];
$$ LANGUAGE sql IMMUTABLE;

-- =============================================================================
-- Structure
-- =============================================================================
SELECT has_table('public', 'email_test_sends', 'the table of test emails exists');
SELECT is(
  (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_attribute a
    WHERE a.attrelid = 'public.email_test_sends'::regclass AND a.attnum > 0 AND NOT a.attisdropped),
  'id,admin_id,campaign_id,destination,outcome,claimed_at,finished_at',
  'exactly these columns: no address, no digest, no content');
SELECT is(
  (SELECT count(*)::int FROM pg_constraint c
    WHERE c.conrelid = 'public.email_test_sends'::regclass AND c.contype = 'f'),
  1, 'one foreign key only (the admin); the campaign has none on purpose');
SELECT is(
  (SELECT pg_get_constraintdef(c.oid) ~ '^FOREIGN KEY \(admin_id\) REFERENCES (public\.)?profiles\(id\) ON DELETE SET NULL$'
     FROM pg_constraint c
    WHERE c.conrelid = 'public.email_test_sends'::regclass AND c.contype = 'f'),
  true,
  'the admin references the person as the other Correos tables do, ON DELETE SET NULL');
SELECT ok(
  (SELECT bool_and(pg_get_constraintdef(c.oid) LIKE '%= ANY (ARRAY[%' AND pg_get_constraintdef(c.oid) NOT LIKE '% IN (%')
     FROM pg_constraint c
    WHERE c.conrelid = 'public.email_test_sends'::regclass
      AND c.conname IN ('email_test_sends_destination_check', 'email_test_sends_outcome_check')),
  'the rules on text are written as = ANY (ARRAY[...]), never IN (...)');
SELECT is(
  (SELECT string_agg(i.relname, ',' ORDER BY i.relname) FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid
    WHERE x.indrelid = 'public.email_test_sends'::regclass AND x.indisunique),
  'email_test_sends_pkey', 'no unique index besides the primary key');
SELECT is(
  (SELECT pg_get_indexdef(i.oid) LIKE 'CREATE INDEX email_test_sends_admin_claimed_idx ON %email_test_sends USING btree (admin_id, claimed_at)'
     FROM pg_class i WHERE i.relname = 'email_test_sends_admin_claimed_idx'),
  true,
  'the index that serves the count');

-- =============================================================================
-- Row security and grants
-- =============================================================================
SELECT ok((SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.email_test_sends'::regclass),
  'row security is on');
SELECT is(
  (SELECT string_agg(p.polname || ':' || CASE WHEN p.polpermissive THEN 'permissive' ELSE 'restrictive' END, ',')
     FROM pg_policy p WHERE p.polrelid = 'public.email_test_sends'::regclass),
  'forced_password_change_guard:restrictive',
  'no permissive policy (only the platform''s restrictive guard): nobody but the server role reads a row');
SELECT ok(
  NOT has_table_privilege(r, 'public.email_test_sends', p),
  r || ' has no ' || p || ' on the table')
  FROM unnest(ARRAY['anon', 'authenticated']) AS r,
       unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p;
SELECT ok(has_table_privilege('service_role', 'public.email_test_sends', 'SELECT'), 'service_role reads the table');
SELECT ok(
  NOT has_table_privilege('service_role', 'public.email_test_sends', p),
  'service_role has no ' || p || ' of its own (writes only through the functions)')
  FROM unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS p;

-- =============================================================================
-- Functions: definer, search_path, grants, no default, no delete, the lock
-- =============================================================================
SELECT ok(
  (SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p WHERE p.oid = f::regprocedure),
  f || ': SECURITY DEFINER, search_path = public, pg_temp'
) FROM unnest(pg_temp.r10_functions()) AS f;
SELECT ok(
  NOT has_function_privilege('anon', f, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    AND has_function_privilege('service_role', f, 'EXECUTE'),
  f || ': EXECUTE for service_role only'
) FROM unnest(pg_temp.r10_functions()) AS f;
SELECT is((SELECT p.pronargdefaults::int FROM pg_proc p WHERE p.oid = f::regprocedure), 0,
  f || ': no parameter has a default') FROM unnest(pg_temp.r10_functions()) AS f;
SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.oid = ANY (ARRAY(SELECT f::regprocedure::oid FROM unnest(pg_temp.r10_functions()) AS f))
      AND p.prosrc ~* '\mDELETE\M'),
  0, 'no function of the record deletes a row');
SELECT ok(
  (SELECT p.prosrc ~ 'pg_advisory_xact_lock' FROM pg_proc p WHERE p.oid = 'public.email_test_send_claim(uuid, uuid, text)'::regprocedure),
  'the claim takes a transaction advisory lock before it counts');

-- =============================================================================
-- Fixtures (as postgres)
-- =============================================================================
INSERT INTO auth.users (id, email, instance_id, aud, role) VALUES
  (:admin_a::uuid, 'admin190a@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (:admin_b::uuid, 'admin190b@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (:admin_c::uuid, 'admin190c@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (:admin_d::uuid, 'admin190d@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (:docente::uuid, 'docente190@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;
INSERT INTO profiles (id, email, name, approval_status) VALUES
  (:admin_a::uuid, 'admin190a@correos-prueba.invalid', 'Admin Prueba 190 A', 'approved'),
  (:admin_b::uuid, 'admin190b@correos-prueba.invalid', 'Admin Prueba 190 B', 'approved'),
  (:admin_c::uuid, 'admin190c@correos-prueba.invalid', 'Admin Prueba 190 C', 'approved'),
  (:admin_d::uuid, 'admin190d@correos-prueba.invalid', 'Admin Prueba 190 D', 'approved'),
  (:docente::uuid, 'docente190@correos-prueba.invalid', 'Docente Prueba 190', 'approved')
ON CONFLICT (id) DO NOTHING;
INSERT INTO user_roles (user_id, role_type, school_id, is_active) VALUES
  (:admin_a::uuid, 'admin', NULL, true),
  (:admin_b::uuid, 'admin', NULL, true),
  (:docente::uuid, 'docente', NULL, true)
ON CONFLICT DO NOTHING;

-- =============================================================================
-- The ceiling (as postgres, standing in for the server role)
-- =============================================================================
-- Admin A: nineteen claims, then the 20th (a campaign's, to a typed address): all granted.
SELECT ok((public.email_test_send_claim(:admin_a::uuid, NULL, 'own_account') ->> 'ok')::boolean,
  'admin A: claim ' || n || ' of 19 granted') FROM generate_series(1, 19) AS n;
SELECT is(public.email_test_send_claim(:admin_a::uuid, :campaign::uuid, 'typed_address') ->> 'ok', 'true',
  'admin A: the 20th claim within the hour is granted');
SELECT is((SELECT count(*)::int FROM public.email_test_sends WHERE admin_id = :admin_a::uuid), 20,
  'admin A: twenty entries');
SELECT is(
  (SELECT string_agg(DISTINCT outcome || '|' || (finished_at IS NULL)::text, ',') FROM public.email_test_sends WHERE admin_id = :admin_a::uuid),
  'claimed|true', 'a new entry is claimed, not yet finished');
SELECT is(
  (SELECT count(*)::int FROM public.email_test_sends WHERE admin_id = :admin_a::uuid AND campaign_id = :campaign::uuid AND destination = 'typed_address'),
  1, 'the entry keeps the campaign and the kind of destination');

-- The 21st: refused, with the wait, nothing written.
CREATE TEMP TABLE r10_refused ON COMMIT DROP AS
  SELECT public.email_test_send_claim(:admin_a::uuid, NULL, 'typed_address') AS answer;
SELECT is((SELECT answer ->> 'ok' FROM r10_refused), 'false', 'admin A: the 21st claim is refused');
SELECT is((SELECT answer ->> 'code' FROM r10_refused), 'over_ceiling', 'refused with code over_ceiling');
SELECT is((SELECT (answer ->> 'limit')::int FROM r10_refused), 20, 'the answer names the limit of 20');
SELECT is((SELECT (answer ->> 'retry_after_seconds')::int FROM r10_refused), 3600,
  'the wait: all twenty were claimed now, so the next is free in sixty minutes');
SELECT is((SELECT (answer ->> 'retry_at')::timestamptz FROM r10_refused), now() + interval '60 minutes',
  'retry_at is when the 20th newest entry leaves the window');
SELECT is((SELECT count(*)::int FROM public.email_test_sends WHERE admin_id = :admin_a::uuid), 20,
  'the refused claim wrote nothing');
SELECT is(public.email_test_send_claim(:admin_a::uuid, NULL, 'own_account') ->> 'code', 'over_ceiling',
  'tests to the own address count against the same ceiling');

-- Another admin is not affected.
SELECT is(public.email_test_send_claim(:admin_b::uuid, NULL, 'own_account') ->> 'ok', 'true',
  'admin B: granted while admin A is at the ceiling');

-- Admin C: twenty entries older than an hour no longer count.
INSERT INTO public.email_test_sends (admin_id, destination, outcome, claimed_at, finished_at)
SELECT :admin_c::uuid, 'typed_address', 'sent', now() - interval '61 minutes', now() - interval '61 minutes'
  FROM generate_series(1, 20);
SELECT is(public.email_test_send_claim(:admin_c::uuid, NULL, 'typed_address') ->> 'ok', 'true',
  'admin C: twenty claims older than an hour no longer count');
INSERT INTO public.email_test_sends (admin_id, destination, outcome, claimed_at, finished_at)
SELECT :admin_c::uuid, 'typed_address', 'sent', now() - interval '60 minutes', now() - interval '60 minutes'
  FROM generate_series(1, 20);
SELECT is(public.email_test_send_claim(:admin_c::uuid, NULL, 'typed_address') ->> 'ok', 'true',
  'admin C: a claim exactly sixty minutes old has left the window');

-- Admin D: twenty entries 59 minutes old still count; the wait is one minute.
INSERT INTO public.email_test_sends (admin_id, destination, outcome, claimed_at, finished_at)
SELECT :admin_d::uuid, 'own_account', CASE WHEN n % 2 = 0 THEN 'failed' ELSE 'refused' END,
       now() - interval '59 minutes', now() - interval '59 minutes'
  FROM generate_series(1, 20) AS n;
CREATE TEMP TABLE r10_refused_d ON COMMIT DROP AS
  SELECT public.email_test_send_claim(:admin_d::uuid, NULL, 'own_account') AS answer;
SELECT is((SELECT answer ->> 'code' FROM r10_refused_d), 'over_ceiling',
  'admin D: twenty entries of 59 minutes still count, refused and failed ones too');
SELECT is((SELECT (answer ->> 'retry_after_seconds')::int FROM r10_refused_d), 60,
  'admin D: the wait is the minute until the oldest counted entry leaves the window');

-- Arguments.
SELECT throws_ok($$ SELECT public.email_test_send_claim(NULL, NULL, 'own_account') $$, '22023',
  'email_test_send_claim: arguments_required', 'a claim without an admin is refused');
SELECT throws_ok(format($q$ SELECT public.email_test_send_claim(%L::uuid, NULL, 'lista') $q$, :admin_b),
  '22023', 'email_test_send_claim: destination_invalid', 'a destination other than the two kinds is refused');
SELECT throws_ok(format($q$ SELECT public.email_test_send_claim(%L::uuid, NULL, NULL) $q$, :admin_b),
  '22023', 'email_test_send_claim: arguments_required', 'a claim without a destination is refused');
SELECT throws_ok($$ SELECT public.email_test_send_claim('00000000-0000-0000-0000-0000000190ff'::uuid, NULL, 'own_account') $$,
  '23503', NULL, 'a claim for someone who is not a person of the platform fails (no entry)');

-- =============================================================================
-- The outcome: written once
-- =============================================================================
CREATE TEMP TABLE r10_entry ON COMMIT DROP AS
  SELECT (public.email_test_send_claim(:admin_b::uuid, :campaign::uuid, 'typed_address') ->> 'id')::uuid AS id;
SELECT is(public.email_test_send_outcome((SELECT id FROM r10_entry), 'sent'), true, 'the outcome is written');
SELECT is((SELECT outcome || '|' || (finished_at IS NOT NULL)::text FROM public.email_test_sends WHERE id = (SELECT id FROM r10_entry)),
  'sent|true', 'the entry reads sent, with its time');
SELECT is(public.email_test_send_outcome((SELECT id FROM r10_entry), 'failed'), false, 'a finished entry is not written again');
SELECT is((SELECT outcome FROM public.email_test_sends WHERE id = (SELECT id FROM r10_entry)), 'sent', 'and keeps its outcome');
SELECT is(public.email_test_send_outcome('00000000-0000-0000-0000-0000000190ee'::uuid, 'sent'), false, 'an unknown entry writes nothing');
SELECT throws_ok(format($q$ SELECT public.email_test_send_outcome(%L::uuid, 'claimed') $q$, (SELECT id FROM r10_entry)),
  '22023', 'email_test_send_outcome: outcome_invalid', 'claimed is not an outcome');
SELECT throws_ok($$ SELECT public.email_test_send_outcome(NULL, 'sent') $$,
  '22023', 'email_test_send_outcome: arguments_required', 'an outcome without an entry is refused');
SELECT throws_ok(format($q$ INSERT INTO public.email_test_sends (admin_id, destination, outcome, finished_at) VALUES (%L::uuid, 'own_account', 'nada', now()) $q$, :admin_b),
  '23514', NULL, 'the table refuses an outcome outside the list');
SELECT throws_ok(format($q$ INSERT INTO public.email_test_sends (admin_id, destination, outcome) VALUES (%L::uuid, 'own_account', 'sent') $q$, :admin_b),
  '23514', NULL, 'a finished outcome carries its time, a claimed one none');

-- =============================================================================
-- Callers who are not the server
-- =============================================================================
CREATE OR REPLACE FUNCTION pg_temp.as_user(uid uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION pg_temp.as_anon() RETURNS void AS $$
BEGIN
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION pg_temp.as_user(uuid), pg_temp.as_anon() TO anon, authenticated;

-- A signed-in admin.
SELECT pg_temp.as_user(:admin_a::uuid);
SELECT throws_ok($$ SELECT * FROM public.email_test_sends $$, '42501', NULL, 'admin (signed in): cannot read the record');
SELECT throws_ok(format($q$ INSERT INTO public.email_test_sends (admin_id, destination) VALUES (%L::uuid, 'own_account') $q$, :admin_a),
  '42501', NULL, 'admin (signed in): cannot write an entry');
SELECT throws_ok(format($q$ SELECT public.email_test_send_claim(%L::uuid, NULL, 'own_account') $q$, :admin_a),
  '42501', NULL, 'admin (signed in): cannot claim');
SELECT throws_ok($$ SELECT public.email_test_send_outcome(gen_random_uuid(), 'sent') $$,
  '42501', NULL, 'admin (signed in): cannot write an outcome');
RESET ROLE;

-- A signed-in non-admin.
SELECT pg_temp.as_user(:docente::uuid);
SELECT throws_ok($$ SELECT * FROM public.email_test_sends $$, '42501', NULL, 'docente: cannot read the record');
SELECT throws_ok($$ UPDATE public.email_test_sends SET outcome = 'sent' $$, '42501', NULL, 'docente: cannot change an entry');
SELECT throws_ok(format($q$ SELECT public.email_test_send_claim(%L::uuid, NULL, 'own_account') $q$, :docente),
  '42501', NULL, 'docente: cannot claim');
RESET ROLE;

-- A visitor.
SELECT pg_temp.as_anon();
SELECT throws_ok($$ SELECT * FROM public.email_test_sends $$, '42501', NULL, 'anon: cannot read the record');
SELECT throws_ok($$ DELETE FROM public.email_test_sends $$, '42501', NULL, 'anon: cannot delete an entry');
SELECT throws_ok(format($q$ SELECT public.email_test_send_claim(%L::uuid, NULL, 'own_account') $q$, :admin_b),
  '42501', NULL, 'anon: cannot claim');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM public.email_test_sends WHERE admin_id = :admin_a::uuid), 20,
  'the refused callers wrote nothing');

SELECT * FROM finish();
ROLLBACK;
