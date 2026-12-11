-- =============================================================================
-- 192-diseno-foundation.sql — Diseño 2027, release 1, part 1: migration
-- 20261211100000_diseno_foundation.sql.
--
--   0. catalog: the two tables, row security, rules, grants and effective
--      privileges; for each of the fifteen functions, who may execute it (anon,
--      authenticated, service_role, PUBLIC) and its fixed search path; the two
--      guard functions are VOLATILE and SECURITY DEFINER
--   1. settings: the nine seeded rows and values, all valid; none of the five
--      operational keys exists; the design year is 2027; get and set as the
--      service role and an FNE admin; every refused value (unknown key, wrong
--      JSON type, outside the list, counts below 3, above 50, fractional,
--      JSON null) refused by the setter and, written by the table owner, by
--      the CHECK; nobody but an admin reads or changes a setting
--   2. helpers answer only about the caller: in school A (on) Ana, Marta,
--      Sofía and Nora are tied, Hugo and Mario are not; in school B (off)
--      nobody is, Hugo and Mario included; the internal forms answer for any
--      person and no browser role may call them; a deactivated role or a
--      finished consultor assignment counts at once
--   3. person names never empty
--   4. job log and sweep: service role only
--   5. deleting a person who changed a setting succeeds and empties
--      updated_by
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(89);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.uid(name text) RETURNS uuid AS $$
  SELECT id FROM ids WHERE p = name;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.reset_auth() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p text) RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.authenticate_as('d27a_' || p);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.set_anon() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.as_service() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  PERFORM set_config('role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.effective_privileges(r name, t text) RETURNS text[] AS $$
  SELECT coalesce(array_agg(op ORDER BY op), '{}'::text[])
    FROM unnest(ARRAY['DELETE', 'INSERT', 'SELECT', 'TRUNCATE', 'UPDATE']) op
   WHERE has_table_privilege(r, t, op);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.policies(t text) RETURNS text[] AS $$
  SELECT array_agg(format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text) ORDER BY polname)
    FROM pg_policy WHERE polrelid = t::regclass;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.direct_grants(t text) RETURNS text[] AS $$
  SELECT coalesce(array_agg(x ORDER BY x), '{}'::text[]) FROM (
    SELECT format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, a.privilege_type) AS x
      FROM pg_class c, aclexplode(c.relacl) a
     WHERE c.oid = t::regclass
       AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)) g;
$$ LANGUAGE sql;
-- The three caller-form answers of the signed-in person for one school.
CREATE OR REPLACE FUNCTION pg_temp.answers(s integer) RETURNS boolean[] AS $$
  SELECT ARRAY[public.diseno_school_is_on(s), public.diseno_has_school_tie(s), public.diseno_is_overseer(s)];
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (919201) is switched on, school B (919202)
-- is switched off. The switch rows are written before any role exists, so no
-- switch-on notice is due to anybody here.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27a_' || p, 'd27a-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'sofia', 'mario', 'hugo', 'nora', 'blank', 'parts']) p;
INSERT INTO public.profiles (id, name, first_name, last_name)
SELECT pg_temp.uid(p), n, f, l FROM (VALUES
  ('ana',   'Ana Fuentes', NULL, NULL),
  ('pablo', 'Pablo Rey',   NULL, NULL),
  ('marta', 'Marta Ríos',  NULL, NULL),
  ('sofia', 'Sofía Bravo', NULL, NULL),
  ('mario', 'Mario Gil',   NULL, NULL),
  ('hugo',  'Hugo Sáez',   NULL, NULL),
  ('nora',  'Nora Vidal',  NULL, NULL),
  ('blank', '  ',          NULL, NULL),
  ('parts', NULL,          'Irene', 'Soto')) v(p, n, f, l)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name;
INSERT INTO public.schools (id, name) VALUES
  (919201, 'D27A Colegio Los Aromos (pgTAP 192)'),
  (919202, 'D27A Escuela El Maitén (pgTAP 192)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919201, true), (919202, false);
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, true FROM (VALUES
  ('ana',   'equipo_directivo', 919201),
  ('pablo', 'equipo_directivo', 919201),
  ('marta', 'docente',          919201),
  ('sofia', 'consultor',        NULL::integer),
  ('mario', 'consultor',        NULL::integer),
  ('hugo',  'docente',          919202),
  ('nora',  'admin',            NULL::integer)) v(p, r, s);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 919201, true, 'monitoring'),
  (pg_temp.uid('mario'), 919202, true, 'monitoring');

-- ---------------------------------------------------------------------------
-- 0. Catalog (27)
-- ---------------------------------------------------------------------------
SELECT has_table('public', 'diseno_setting', 'the table diseno_setting exists');
SELECT has_table('public', 'diseno_job_run', 'the table diseno_job_run exists');
SELECT tests.rls_enabled('public', 'diseno_setting');
SELECT tests.rls_enabled('public', 'diseno_job_run');
SELECT is(pg_temp.policies('public.diseno_setting'),
  ARRAY['diseno_setting_read:r:t:{authenticated}', 'forced_password_change_guard:*:f:{authenticated}'],
  'diseno_setting: one SELECT rule for authenticated and the restrictive forced-password-change guard');
SELECT is(pg_temp.policies('public.diseno_job_run'),
  ARRAY['forced_password_change_guard:*:f:{authenticated}'],
  'diseno_job_run: no rule but the forced-password-change guard');
SELECT is(pg_temp.direct_grants('public.diseno_setting'), ARRAY['authenticated:SELECT'],
  'diseno_setting grants: SELECT to authenticated only');
SELECT is(pg_temp.direct_grants('public.diseno_job_run'), '{}'::text[],
  'diseno_job_run grants: nothing to PUBLIC, anon, authenticated or service_role');
SELECT is(pg_temp.effective_privileges('anon', 'public.diseno_setting'), '{}'::text[],
  'diseno_setting: anon holds no privilege');
SELECT is(pg_temp.effective_privileges('service_role', 'public.diseno_setting'), '{}'::text[],
  'diseno_setting: service_role holds no privilege (it reads through diseno_setting_get)');
SELECT is(pg_temp.effective_privileges('authenticated', 'public.diseno_job_run')
          || pg_temp.effective_privileges('service_role', 'public.diseno_job_run')
          || pg_temp.effective_privileges('anon', 'public.diseno_job_run'), '{}'::text[],
  'diseno_job_run: no API role holds any privilege');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, anon_x boolean, auth_x boolean, svc_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_setting_valid(text, jsonb)',                      false, false, false),
  ('public.diseno_design_year()',                                   false, true,  true),
  ('public.diseno_job_log(text, timestamptz, jsonb, text)',         false, false, true),
  ('public.diseno_sweep(integer)',                                  false, false, true),
  ('public.diseno_guard_history()',                                 false, false, false),
  ('public.diseno_guard_identity()',                                false, false, false),
  ('public.diseno_person_name(uuid)',                               false, false, false),
  ('public.diseno_switch_enabled(integer)',                         false, false, true),
  ('public.diseno_has_school_tie_for(uuid, integer)',               false, false, false),
  ('public.diseno_is_overseer_for(uuid, integer)',                  false, false, false),
  ('public.diseno_school_is_on(integer)',                           false, true,  false),
  ('public.diseno_has_school_tie(integer)',                         false, true,  false),
  ('public.diseno_is_overseer(integer)',                            false, true,  false),
  ('public.diseno_setting_get(text)',                               false, false, true),
  ('public.diseno_setting_set(text, jsonb)',                        false, true,  false);

-- One line per function (15): EXECUTE for anon, authenticated and
-- service_role exactly as named, nothing for PUBLIC, search path pinned.
SELECT ok(
  has_function_privilege('anon', f.sig, 'EXECUTE') = f.anon_x
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND has_function_privilege('service_role', f.sig, 'EXECUTE') = f.svc_x
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a
                   WHERE a.grantee = 0)
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: EXECUTE anon=%s authenticated=%s service_role=%s, none for PUBLIC, search path pinned',
         f.sig, f.anon_x, f.auth_x, f.svc_x))
FROM fn f ORDER BY f.sig;

SELECT ok((SELECT bool_and(p.prosecdef AND p.provolatile = 'v') FROM pg_proc p
            WHERE p.oid IN ('public.diseno_guard_history()'::regprocedure, 'public.diseno_guard_identity()'::regprocedure)),
  'the two guard functions are SECURITY DEFINER and declared VOLATILE');

-- ---------------------------------------------------------------------------
-- 1. Settings (36)
-- ---------------------------------------------------------------------------
SELECT is((SELECT array_agg(key ORDER BY key) FROM public.diseno_setting),
  ARRAY['allow_sustain_consolidado', 'audience_reconocimientos', 'cargo_change_passes_promesas',
        'collaborator_scope', 'combined_min_people', 'combined_min_registros',
        'leaver_reads_before_delivery', 'ruta_level_readers', 'single_directivo_contraparte'],
  'exactly the nine settings are seeded');
SELECT is((SELECT jsonb_object_agg(key, value) FROM public.diseno_setting),
  '{"allow_sustain_consolidado": false, "audience_reconocimientos": true, "cargo_change_passes_promesas": true,
    "collaborator_scope": "school", "combined_min_people": 3, "combined_min_registros": 3,
    "leaver_reads_before_delivery": true, "ruta_level_readers": "legado_readers",
    "single_directivo_contraparte": "fne_named"}'::jsonb,
  'each seeded value is the built default');
SELECT ok((SELECT bool_and(public.diseno_setting_valid(key, value)) FROM public.diseno_setting),
  'every seeded row passes diseno_setting_valid');
SELECT is((SELECT count(*)::int FROM public.diseno_setting
            WHERE key IN ('design_year', 'notice_max_defer_days', 'email_ambiguous_window_hours',
                          'notice_lease_seconds', 'upload_orphan_hours')),
  0, 'none of the five operational keys exists');
SELECT is(public.diseno_design_year(), 2027::smallint, 'the design year is 2027');
SELECT is(
  ARRAY[public.diseno_setting_valid('combined_min_people', '3'), public.diseno_setting_valid('combined_min_people', '50'),
        public.diseno_setting_valid('collaborator_scope', '"community"'), public.diseno_setting_valid('ruta_level_readers', '"a_cargo_only"'),
        public.diseno_setting_valid('allow_sustain_consolidado', 'true')],
  ARRAY[true, true, true, true, true],
  'diseno_setting_valid accepts the ends of the ranges and every listed value');
SELECT is(
  ARRAY[public.diseno_setting_valid('combined_min_people', '2'), public.diseno_setting_valid('combined_min_people', '51'),
        public.diseno_setting_valid('combined_min_people', '3.5'), public.diseno_setting_valid('combined_min_people', '"3"'),
        public.diseno_setting_valid('collaborator_scope', '"everyone"'), public.diseno_setting_valid('allow_sustain_consolidado', '"true"'),
        public.diseno_setting_valid('design_year', '2027'), public.diseno_setting_valid('ruta_level_readers', 'null'),
        public.diseno_setting_valid('combined_min_registros', NULL)],
  ARRAY[false, false, false, false, false, false, false, false, false],
  'diseno_setting_valid refuses a count out of range or fractional, a wrong JSON type, a value off the list, an unknown key, JSON null and SQL null');

-- The table owner writing directly is refused by the CHECK.
SELECT throws_ok($$UPDATE public.diseno_setting SET value = '"5"' WHERE key = 'combined_min_people'$$,
  '23514', NULL, 'owner: a count written as a string is refused by the CHECK');
SELECT throws_ok($$UPDATE public.diseno_setting SET value = '2' WHERE key = 'combined_min_registros'$$,
  '23514', NULL, 'owner: a count below 3 is refused by the CHECK');
SELECT throws_ok($$UPDATE public.diseno_setting SET value = '51' WHERE key = 'combined_min_registros'$$,
  '23514', NULL, 'owner: a count above 50 is refused by the CHECK');
SELECT throws_ok($$UPDATE public.diseno_setting SET value = '"everyone"' WHERE key = 'ruta_level_readers'$$,
  '23514', NULL, 'owner: a value outside the list is refused by the CHECK');
SELECT throws_ok($$INSERT INTO public.diseno_setting (key, value) VALUES ('design_year', '2027')$$,
  '23514', NULL, 'owner: an unknown key cannot be added (the CHECK)');

-- The service role reads through the function only.
SELECT pg_temp.as_service();
SELECT is(public.diseno_setting_get('combined_min_people'), '3'::jsonb, 'service_role: diseno_setting_get reads a value');
SELECT throws_ok($$SELECT public.diseno_setting_get('design_year')$$, '22023', 'unknown_setting',
  'service_role: diseno_setting_get refuses an unknown key');
SELECT throws_ok('SELECT count(*) FROM public.diseno_setting', '42501', NULL,
  'service_role: reading the table directly is refused (no grant)');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_people', '4')$$, '42501', NULL,
  'service_role: cannot call diseno_setting_set');
SELECT pg_temp.reset_auth();

-- An FNE admin.
SELECT pg_temp.as_user('nora');
SELECT is((SELECT count(*)::int FROM public.diseno_setting), 9, 'admin: reads the nine settings');
SELECT lives_ok($$SELECT public.diseno_setting_set('combined_min_people', '5')$$, 'admin: sets a count to 5');
SELECT throws_ok($$SELECT public.diseno_setting_set('design_year', '2028')$$, '22023', 'unknown_setting',
  'admin: an unknown key is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_people', '"5"')$$, '22023', 'invalid_setting_value',
  'admin: a value of the wrong JSON type is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('ruta_level_readers', '"everyone"')$$, '22023', 'invalid_setting_value',
  'admin: a value outside the list is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_registros', '2')$$, '22023', 'invalid_setting_value',
  'admin: a count below 3 is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_registros', '51')$$, '22023', 'invalid_setting_value',
  'admin: a count above 50 is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_registros', '3.5')$$, '22023', 'invalid_setting_value',
  'admin: a fractional count is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('collaborator_scope', 'null')$$, '22023', 'invalid_setting_value',
  'admin: JSON null is refused');
SELECT throws_ok($$UPDATE public.diseno_setting SET value = '4' WHERE key = 'combined_min_people'$$, '42501', NULL,
  'admin: cannot write the table directly (no grant)');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT value = '5'::jsonb AND updated_by = pg_temp.uid('nora') FROM public.diseno_setting
            WHERE key = 'combined_min_people'),
  'the admin''s change is stored with who made it');
SELECT ok((SELECT bool_and(public.diseno_setting_valid(key, value)) AND count(*) = 9 FROM public.diseno_setting),
  'after every refused write the nine rows are still all valid');

-- An equipo directivo, a docente, anon.
SELECT pg_temp.as_user('ana');
SELECT is((SELECT count(*)::int FROM public.diseno_setting), 0, 'equipo directivo: reads no setting');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_people', '4')$$, 'P0002', 'not_found',
  'equipo directivo: diseno_setting_set answers not found');
SELECT throws_ok($$INSERT INTO public.diseno_setting (key, value) VALUES ('combined_min_people', '4')$$, '42501', NULL,
  'equipo directivo: cannot write the table directly');
SELECT pg_temp.as_user('marta');
SELECT is((SELECT count(*)::int FROM public.diseno_setting), 0, 'docente: reads no setting');
SELECT throws_ok($$SELECT public.diseno_setting_get('combined_min_people')$$, '42501', NULL,
  'docente: cannot call diseno_setting_get');
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT count(*) FROM public.diseno_setting', '42501', NULL, 'anon: reading settings is refused');
SELECT throws_ok($$SELECT public.diseno_setting_set('combined_min_people', '4')$$, '42501', NULL,
  'anon: cannot call diseno_setting_set');
SELECT pg_temp.reset_auth();
SELECT is((SELECT value FROM public.diseno_setting WHERE key = 'combined_min_people'), '5'::jsonb,
  'the refused writers changed nothing');

-- ---------------------------------------------------------------------------
-- 2. Helpers answer only about the caller (16)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT is(pg_temp.answers(919201), ARRAY[true, true, true], 'Ana (equipo directivo of A): A is on, tied, overseer');
SELECT pg_temp.as_user('marta');
SELECT is(pg_temp.answers(919201), ARRAY[true, true, false], 'Marta (docente of A): A is on, tied, not an overseer');
SELECT pg_temp.as_user('sofia');
SELECT is(pg_temp.answers(919201), ARRAY[true, true, true], 'Sofía (consultor assigned to A): A is on, tied, overseer');
SELECT pg_temp.as_user('nora');
SELECT is(pg_temp.answers(919201), ARRAY[true, true, true], 'Nora (FNE admin): A is on, tied, overseer');
SELECT pg_temp.as_user('hugo');
SELECT is(pg_temp.answers(919201), ARRAY[false, false, false], 'Hugo (docente of B): nothing about A');
SELECT is(pg_temp.answers(919202), ARRAY[false, false, false], 'Hugo: his own school B is off, so false there too');
SELECT pg_temp.as_user('mario');
SELECT is(pg_temp.answers(919201), ARRAY[false, false, false], 'Mario (consultor assigned to B): nothing about A');
SELECT is(pg_temp.answers(919202), ARRAY[false, false, false], 'Mario: school B is off, so false there too');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_switch_enabled(%s)', 919201), '42501', NULL,
  'authenticated: cannot call diseno_switch_enabled');
SELECT throws_ok(format('SELECT public.diseno_has_school_tie_for(%L, 919201)', pg_temp.uid('hugo')), '42501', NULL,
  'authenticated: cannot ask diseno_has_school_tie_for about another person');
SELECT throws_ok(format('SELECT public.diseno_is_overseer_for(%L, 919201)', pg_temp.uid('ana')), '42501', NULL,
  'authenticated: cannot ask diseno_is_overseer_for about another person');
SELECT throws_ok(format('SELECT public.diseno_person_name(%L)', pg_temp.uid('ana')), '42501', NULL,
  'authenticated: cannot call diseno_person_name');
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT public.diseno_school_is_on(919201)', '42501', NULL, 'anon: cannot call diseno_school_is_on');
SELECT pg_temp.reset_auth();
SELECT is(
  ARRAY[public.diseno_switch_enabled(919201), public.diseno_switch_enabled(919202), public.diseno_switch_enabled(919299),
        public.diseno_has_school_tie_for(pg_temp.uid('hugo'), 919202), public.diseno_is_overseer_for(pg_temp.uid('mario'), 919202),
        public.diseno_has_school_tie_for(pg_temp.uid('mario'), 919201), public.diseno_is_overseer_for(pg_temp.uid('marta'), 919201),
        public.diseno_has_school_tie_for(NULL, 919201)],
  ARRAY[true, false, false, true, true, false, false, false],
  'internal forms: the switch of A on, of B off, of a school without a row off; tie and overseer answered for any person, without the switch');

-- A role deactivated, a consultor assignment ended: false at the next query.
UPDATE public.user_roles SET is_active = false
 WHERE user_id = pg_temp.uid('ana') AND role_type = 'equipo_directivo' AND school_id = 919201;
UPDATE public.consultant_assignments SET is_active = false
 WHERE consultant_id = pg_temp.uid('sofia') AND school_id = 919201;
SELECT pg_temp.as_user('ana');
SELECT is(pg_temp.answers(919201), ARRAY[false, false, false], 'Ana after her role was deactivated: nothing about A');
SELECT pg_temp.as_user('sofia');
SELECT is(pg_temp.answers(919201), ARRAY[false, false, false], 'Sofía after her assignment ended: nothing about A');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 3. Names (1)
-- ---------------------------------------------------------------------------
SELECT is(
  ARRAY[public.diseno_person_name(pg_temp.uid('ana')), public.diseno_person_name(pg_temp.uid('parts')),
        public.diseno_person_name(pg_temp.uid('blank')), public.diseno_person_name(gen_random_uuid()),
        public.diseno_person_name(NULL)],
  ARRAY['Ana Fuentes', 'Irene Soto', 'Unknown', 'Unknown', 'Unknown'],
  'diseno_person_name: the stored name, else first and last name, else Unknown; never empty');

-- ---------------------------------------------------------------------------
-- 4. Job log and sweep (7)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_service();
SELECT is(public.diseno_sweep(200), 0, 'service_role: the sweep has no work in release 1 and returns 0');
SELECT lives_ok($$SELECT public.diseno_job_log('hourly', now(), '{"sweep": 0, "dispatched": 0}', 'ok')$$,
  'service_role: logs a run');
SELECT throws_ok($$SELECT public.diseno_job_log('hourly', now(), '{}', 'fine')$$, '22023', 'bad_job_log',
  'service_role: an unknown outcome is refused');
SELECT throws_ok('SELECT count(*) FROM public.diseno_job_run', '42501', NULL,
  'service_role: cannot read the job log directly');
SELECT pg_temp.as_user('nora');
SELECT throws_ok('SELECT public.diseno_sweep(200)', '42501', NULL, 'authenticated (even an admin): cannot call the sweep');
SELECT throws_ok($$SELECT public.diseno_job_log('hourly', now(), '{}', 'ok')$$, '42501', NULL,
  'authenticated: cannot call diseno_job_log');
SELECT pg_temp.reset_auth();
SELECT is((SELECT count(*)::int FROM public.diseno_job_run WHERE job = 'hourly' AND outcome = 'ok' AND counts = '{"sweep": 0, "dispatched": 0}'),
  1, 'exactly the one logged run is stored');

-- ---------------------------------------------------------------------------
-- 5. A person who changed a setting can still be deleted (2)
-- ---------------------------------------------------------------------------
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('nora')),
  'deleting the profile of the admin who changed a setting succeeds');
SELECT ok((SELECT updated_by IS NULL AND value = '5'::jsonb FROM public.diseno_setting WHERE key = 'combined_min_people'),
  'the setting keeps its value and forgets who changed it');

SELECT * FROM finish();
ROLLBACK;
