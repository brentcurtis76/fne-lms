-- =============================================================================
-- 194-diseno-year-tables.sql — Diseño 2027, release 1, part 3: migration
-- 20261211100200_diseno_year_tables.sql.
--
--   0. catalog: the four tables, row security, rules, grants, triggers, the
--      one-active unique keys, every reference and its deletion rule; who may
--      execute each of the twelve functions; fixed search paths
--   1. S1: Ana prepares 2027 for school A: the 2026 courses copied with their
--      keys, the stage proposed one higher and unconfirmed, nobody assigned;
--      preparing again returns the same row and writes nothing
--   2. S2b: only the equipo directivo of A and an FNE admin write; Sofía
--      (consultor of A) reads; Marta, Hugo and Mario neither read nor write;
--      school B is off for everybody, admins included
--   3. stage and new courses: grade codes only from the platform's list, the
--      grade id and the name derived (5 BASICO B), level_full after J; the
--      table refuses an unlinked course with a free-text grade or no grade id,
--      and the identity guard refuses a change of grade, name, key or live link
--      and any deletion while the school exists
--   4. S1b, S2 and the races: closing and reopening, bad dispositions,
--      assigning, replacing, the same person again, eligibility, the vía
--      responsible, one active person per course and per vía; then the calls
--      that would have raced, in that order (a) to (e), and the source checks
--      of the locking order (f). After the main steps the year's grade_levels
--      and courses_per_level equal the expressions over its course rows; at
--      the milestones S1b and S2 (after the races) the rows of today's tables
--      (contexto, courses, docente assignments, vía responsibles, registros
--      and their assignees) and the count of course_docente_changes are
--      compared with the md5 fingerprint taken before the first act
--   5. deletions that work today keep working, with rows present: a person
--      (assignee, actor), a dependency-free 2026 course through
--      save_transversal_context, a school; keys and names survive; the owner
--      cannot change or delete a log row
--   6. S20b: school A switched off: nobody reads or writes it, Nora included;
--      everything prepared stays
--
-- About the races (a) to (e): they are the calls that would have raced, made
-- one after the other in one transaction. They show that each function
-- decides on what it reads after taking its locks; (f) reads the functions'
-- source to show the one locking order. No two sessions run at once here, so
-- no concurrent interleaving is executed by this file.
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(151);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE TEMP TABLE k (name text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON k TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.uid(name text) RETURNS uuid AS $$
  SELECT id FROM ids WHERE p = name;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.k(n text) RETURNS uuid AS $$
  SELECT id FROM k WHERE name = n;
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
  PERFORM tests.authenticate_as('d27c_' || p);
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
-- Rows of school s the signed-in person sees in the four tables.
CREATE OR REPLACE FUNCTION pg_temp.seen(s integer) RETURNS int[] AS $$
  SELECT ARRAY[(SELECT count(*)::int FROM public.diseno_school_year WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_course_year WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_assignment WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_ground_log WHERE school_id = s)];
$$ LANGUAGE sql;
-- Runs one statement; returns the name of the unique key it broke, or
-- 'accepted' when it went through.
CREATE OR REPLACE FUNCTION pg_temp.unique_hit(q text) RETURNS text AS $$
DECLARE
  v text;
BEGIN
  EXECUTE q;
  RETURN 'accepted';
EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS v = CONSTRAINT_NAME;
  RETURN v;
END;
$$ LANGUAGE plpgsql;
-- The year's metadata invariant: the stored columns equal the expressions
-- over the course rows that do not close.
CREATE OR REPLACE FUNCTION pg_temp.meta_ok(y uuid) RETURNS boolean AS $$
  SELECT sy.courses_per_level = COALESCE(
           (SELECT jsonb_object_agg(t.g, t.n)
              FROM (SELECT c.grade_level AS g, count(*)::int AS n FROM public.diseno_course_year c
                     WHERE c.school_year_id = y AND c.disposition <> 'closes' GROUP BY c.grade_level) t), '{}'::jsonb)
     AND sy.grade_levels = COALESCE(
           (SELECT array_agg(t.g ORDER BY public.transversal_grade_sort_order(t.g) NULLS LAST, t.g)
              FROM (SELECT DISTINCT c.grade_level AS g FROM public.diseno_course_year c
                     WHERE c.school_year_id = y AND c.disposition <> 'closes') t), ARRAY[]::text[])
    FROM public.diseno_school_year sy WHERE sy.id = y;
$$ LANGUAGE sql;
-- A fingerprint of today's rows of a school in the tables the old readers,
-- the one-active-docente rule and registro delivery use.
CREATE OR REPLACE FUNCTION pg_temp.today(s integer) RETURNS text AS $$
  SELECT md5(concat_ws('|',
    COALESCE((SELECT string_agg(row_to_json(t)::text, ',' ORDER BY t.id) FROM public.school_transversal_context t WHERE t.school_id = s), '-'),
    COALESCE((SELECT string_agg(row_to_json(t)::text, ',' ORDER BY t.id) FROM public.school_course_structure t WHERE t.school_id = s), '-'),
    COALESCE((SELECT string_agg(row_to_json(a)::text, ',' ORDER BY a.id)
                FROM public.school_course_docente_assignments a
                JOIN public.school_course_structure c ON c.id = a.course_structure_id WHERE c.school_id = s), '-'),
    COALESCE((SELECT string_agg(row_to_json(t)::text, ',' ORDER BY t.id) FROM public.school_via_responsibles t WHERE t.school_id = s), '-'),
    COALESCE((SELECT string_agg(row_to_json(t)::text, ',' ORDER BY t.id) FROM public.assessment_instances t WHERE t.school_id = s), '-'),
    COALESCE((SELECT string_agg(row_to_json(x)::text, ',' ORDER BY x.id)
                FROM public.assessment_instance_assignees x
                JOIN public.assessment_instances i ON i.id = x.instance_id WHERE i.school_id = s), '-'),
    (SELECT count(*)::text FROM public.course_docente_changes d WHERE d.school_id = s)));
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (919401) on, school B (919402) off,
-- school C (919403) on; the switch rows are written before any role exists.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27c_' || p, 'd27c-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'tomas', 'elena', 'diego', 'sofia', 'nora',
                  'hugo', 'bdir', 'mario', 'cdir', 'carl']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('tomas', 'Tomás Vera'),
  ('elena', 'Elena Paz'), ('diego', 'Diego Lara'), ('sofia', 'Sofía Bravo'), ('nora', 'Nora Vidal'),
  ('hugo', 'Hugo Sáez'), ('bdir', 'Beatriz Ortiz'), ('mario', 'Mario Gil'), ('cdir', 'Celia Rojas'),
  ('carl', 'Carlos Peña')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (919401, 'D27C Colegio Los Aromos (pgTAP 194)'),
  (919402, 'D27C Escuela El Maitén (pgTAP 194)'),
  (919403, 'D27C Liceo Las Brisas (pgTAP 194)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919401, true), (919402, false), (919403, true);
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, true FROM (VALUES
  ('ana',   'equipo_directivo', 919401), ('pablo', 'equipo_directivo', 919401),
  ('marta', 'docente',          919401), ('tomas', 'docente',          919401),
  ('elena', 'docente',          919401), ('diego', 'docente',          919401),
  ('sofia', 'consultor',        NULL::integer), ('nora', 'admin',       NULL::integer),
  ('hugo',  'docente',          919402), ('bdir',  'equipo_directivo', 919402),
  ('mario', 'consultor',        NULL::integer),
  ('cdir',  'equipo_directivo', 919403), ('carl',  'docente',          919403)) v(p, r, s);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 919401, true, 'monitoring'),
  (pg_temp.uid('mario'), 919402, true, 'monitoring');

-- Grades of the platform's list used here (a seeded row with the same
-- sort order is kept as it is; the tests look grades up by sort order).
INSERT INTO public.ab_grades (id, name, sort_order) VALUES
  (919405, '1° Básico (pgTAP 194)', 5), (919406, '2° Básico (pgTAP 194)', 6),
  (919409, '5° Básico (pgTAP 194)', 9), (919410, '6° Básico (pgTAP 194)', 10),
  (919411, '7° Básico (pgTAP 194)', 11)
ON CONFLICT DO NOTHING;
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (919490, 'Grade 194', 919490);

-- 2026 of school A: context, four courses (7 BASICO A has no dependency),
-- Tomás a cargo of 5 BASICO A with a registro, Elena a cargo of 6 BASICO B,
-- Ana responsible of Liderazgo.
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19400000-0000-4000-8000-0000000000a0', 919401, 300, ARRAY['5_basico', '6_basico', '7_basico'],
   '{"5_basico": 1, "6_basico": 2, "7_basico": 1}', '{"5_basico": 8}', 2, 'semestral'),
  ('19400000-0000-4000-8000-0000000000c0', 919403, 40, ARRAY['1_basico'], '{"1_basico": 1}', NULL, 1, 'trimestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19400000-0000-4000-8000-0000000005a0', 919401, '19400000-0000-4000-8000-0000000000a0', '5_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 9), '5 BASICO A'),
  ('19400000-0000-4000-8000-0000000006a0', 919401, '19400000-0000-4000-8000-0000000000a0', '6_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), '6 BASICO A'),
  ('19400000-0000-4000-8000-0000000006b0', 919401, '19400000-0000-4000-8000-0000000000a0', '6_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), '6 BASICO B'),
  ('19400000-0000-4000-8000-0000000007a0', 919401, '19400000-0000-4000-8000-0000000000a0', '7_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 11), '7 BASICO A'),
  ('19400000-0000-4000-8000-0000000001c0', 919403, '19400000-0000-4000-8000-0000000000c0', '1_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 5), '1 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active) VALUES
  ('19400000-0000-4000-8000-0000000005d0', '19400000-0000-4000-8000-0000000005a0', pg_temp.uid('tomas'), true),
  ('19400000-0000-4000-8000-0000000006d0', '19400000-0000-4000-8000-0000000006b0', pg_temp.uid('elena'), true);
INSERT INTO public.school_via_responsibles (school_id, area, user_id, assigned_by)
VALUES (919401, 'liderazgo', pg_temp.uid('ana'), pg_temp.uid('nora'));
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  ('19400000-0000-4000-8000-0000000000e1', 'personalizacion', '1.0', 'D27C Plantilla (pgTAP 194)', 'published', 919490);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data) VALUES
  ('19400000-0000-4000-8000-0000000000f1', '19400000-0000-4000-8000-0000000000e1', '1.0', '{"modules": []}');
INSERT INTO public.assessment_instances (id, template_snapshot_id, school_id, course_structure_id, transformation_year, status) VALUES
  ('19400000-0000-4000-8000-000000000101', '19400000-0000-4000-8000-0000000000f1', 919401,
   '19400000-0000-4000-8000-0000000005a0', 2, 'pending');
INSERT INTO public.assessment_instance_assignees (id, instance_id, user_id, can_edit, can_submit) VALUES
  ('19400000-0000-4000-8000-000000000201', '19400000-0000-4000-8000-000000000101', pg_temp.uid('tomas'), true, true);

CREATE TEMP TABLE snap AS SELECT pg_temp.today(919401) AS h;

-- ---------------------------------------------------------------------------
-- 0. Catalog (36)
-- ---------------------------------------------------------------------------
SELECT has_table('public', t, format('the table %s exists', t))
  FROM unnest(ARRAY['diseno_assignment', 'diseno_course_year', 'diseno_ground_log', 'diseno_school_year']) t ORDER BY t;
SELECT tests.rls_enabled('public', t)
  FROM unnest(ARRAY['diseno_assignment', 'diseno_course_year', 'diseno_ground_log', 'diseno_school_year']) t ORDER BY t;
SELECT is(
  (SELECT array_agg(format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text) ORDER BY polname)
     FROM pg_policy WHERE polrelid = ('public.' || t)::regclass
      -- the rules release 2 adds beside these (20261212100100), each on its
      -- own table only, are proven by 197
      AND (t, polname::text) NOT IN (('diseno_course_year', 'diseno_course_year_legado_read'),
                                     ('diseno_assignment', 'diseno_assignment_legado_read'),
                                     ('diseno_assignment', 'diseno_assignment_own_read'))),
  ARRAY[t || '_read:r:t:{authenticated}', 'forced_password_change_guard:*:f:{authenticated}'],
  format('%s: one SELECT rule for authenticated and the forced-password-change guard', t))
  FROM unnest(ARRAY['diseno_assignment', 'diseno_course_year', 'diseno_ground_log', 'diseno_school_year']) t ORDER BY t;
SELECT is(
  (SELECT coalesce(array_agg(format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                    a.privilege_type)), '{}'::text[])
     FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = ('public.' || t)::regclass
      AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
  ARRAY['authenticated:SELECT'], format('%s grants: SELECT to authenticated only', t))
  FROM unnest(ARRAY['diseno_assignment', 'diseno_course_year', 'diseno_ground_log', 'diseno_school_year']) t ORDER BY t;
SELECT ok(NOT EXISTS (
  SELECT 1 FROM unnest(ARRAY['diseno_assignment', 'diseno_course_year', 'diseno_ground_log', 'diseno_school_year']) t,
                unnest(ARRAY['anon', 'service_role']) r,
                unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege(r, 'public.' || t, op))
  AND NOT EXISTS (
  SELECT 1 FROM unnest(ARRAY['diseno_assignment', 'diseno_course_year', 'diseno_ground_log', 'diseno_school_year']) t,
                unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege('authenticated', 'public.' || t, op)),
  'no role writes the four tables directly; anon and service_role hold nothing');
SELECT has_trigger('public', 'diseno_course_year', 'diseno_course_year_identity', 'the identity guard is on diseno_course_year');
SELECT has_trigger('public', 'diseno_assignment', 'diseno_assignment_identity', 'the identity guard is on diseno_assignment');
SELECT has_trigger('public', 'diseno_ground_log', 'diseno_ground_log_append_only', 'the history guard is on diseno_ground_log');
SELECT has_trigger('public', 'diseno_school_year', 'diseno_school_year_updated_at', 'updated_at is kept on diseno_school_year');
SELECT is(
  ARRAY(SELECT format('%s:%s:%s', c.conname, CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                      (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                         FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum))
          FROM pg_constraint c
         WHERE c.conrelid = 'public.diseno_assignment'::regclass AND c.contype = 'u'
         ORDER BY 1),
  ARRAY['diseno_assignment_one_active_area:immediate:school_year_id,area,active_mark',
        'diseno_assignment_one_active_course:immediate:course_year_id,active_mark'],
  'one active person per course and year, and per vía and year (the table''s two named unique keys, checked at once)');
SELECT ok((SELECT attgenerated = 's' AND atttypid = 'boolean'::regtype AND NOT attnotnull
             FROM pg_attribute
            WHERE attrelid = 'public.diseno_assignment'::regclass AND attname = 'active_mark' AND NOT attisdropped),
  'active_mark is a stored generated boolean column that may be empty');
SELECT is(
  ARRAY(SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
         WHERE c.contype = 'f'
           AND c.conrelid IN ('public.diseno_school_year'::regclass, 'public.diseno_course_year'::regclass,
                              'public.diseno_assignment'::regclass, 'public.diseno_ground_log'::regclass)
         ORDER BY 1),
  ARRAY(SELECT x FROM unnest(ARRAY[
          'diseno_school_year.school_id>schools:c', 'diseno_school_year.prepared_by>profiles:n',
          'diseno_school_year.confirmed_by>profiles:n',
          'diseno_course_year.school_year_id>diseno_school_year:c', 'diseno_course_year.school_id>schools:c',
          'diseno_course_year.legacy_course_id>school_course_structure:n',
          'diseno_course_year.previous_course_year_id>diseno_course_year:c', 'diseno_course_year.created_by>profiles:n',
          'diseno_assignment.school_year_id>diseno_school_year:c', 'diseno_assignment.school_id>schools:c',
          'diseno_assignment.course_year_id>diseno_course_year:c', 'diseno_assignment.area>ab_via_assignment_rules:a',
          'diseno_assignment.person_id>profiles:n', 'diseno_assignment.assigned_by>profiles:n',
          'diseno_assignment.ended_by>profiles:n',
          'diseno_ground_log.school_id>schools:c', 'diseno_ground_log.actor_id>profiles:n']) x ORDER BY 1),
  'every reference: schools and the component''s own rows CASCADE, people and 2026 courses SET NULL, the vía rule plain');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_require_ground_writer(integer)',                         false),
  ('public.diseno_lock_ground(uuid, uuid, text)',                          false),
  ('public.diseno_year_recount(uuid)',                                     false),
  ('public.diseno_on_ground_change(integer, smallint, uuid, text, text)',  false),
  ('public.diseno_prepare_year(integer, smallint)',                        true),
  ('public.diseno_confirm_stage(uuid, smallint)',                          true),
  ('public.diseno_course_open(uuid, text)',                                true),
  ('public.diseno_course_set_disposition(uuid, text)',                     true),
  ('public.diseno_assign(uuid, uuid, text, uuid)',                         true),
  ('public.diseno_confirm_year(uuid)',                                     true),
  ('public.diseno_guard_identity()',                                       false),
  ('public.diseno_guard_history()',                                        false);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND NOT has_function_privilege('service_role', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure)
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER, search path pinned, EXECUTE authenticated=%s and nobody else', f.sig, f.auth_x))
FROM fn f ORDER BY f.sig;

-- ---------------------------------------------------------------------------
-- 1. S1: «Preparar 2027» (9)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_prepare_year(919401, 2027::smallint) IS NOT NULL, 'Ana prepares 2027 for school A');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'yA', id FROM public.diseno_school_year WHERE school_id = 919401 AND year = 2027;
INSERT INTO k SELECT replace(course_name, ' BASICO ', ''), id FROM public.diseno_course_year WHERE school_year_id = pg_temp.k('yA');
SELECT ok((SELECT status = 'preparing' AND NOT stage_confirmed AND programme_stage = 3 AND total_students = 300
                  AND period_system = 'semestral' AND subjects_per_level = '{"5_basico": 8}'::jsonb
                  AND copied_from ->> 'id' = '19400000-0000-4000-8000-0000000000a0'
                  AND (copied_from ->> 'implementation_year_2026')::int = 2
                  AND prepared_by = pg_temp.uid('ana') AND prepared_by_name = 'Ana Fuentes' AND confirmed_at IS NULL
             FROM public.diseno_school_year WHERE id = pg_temp.k('yA')),
  'the year copies the 2026 context, proposes stage 3 (one higher), unconfirmed, prepared by Ana');
SELECT results_eq(
  $$SELECT course_name, grade_level, grade_id, disposition, legacy_course_key, legacy_course_id, legacy_label
      FROM public.diseno_course_year WHERE school_year_id = pg_temp.k('yA') ORDER BY course_name$$,
  $$SELECT c.course_name, c.grade_level, c.grade_id, 'continues'::text, c.id, c.id, c.course_name
      FROM public.school_course_structure c WHERE c.school_id = 919401 ORDER BY c.course_name$$,
  'every 2026 course is copied as continuing, with its key, live link, label, grade and name');
SELECT is((SELECT count(*)::int FROM public.diseno_assignment WHERE school_id = 919401), 0,
  'nobody is assigned: «Sigue a cargo» is only offered, never written by the copy');
SELECT ok((SELECT grade_levels = ARRAY['5_basico', '6_basico', '7_basico']
                  AND courses_per_level = '{"5_basico": 1, "6_basico": 2, "7_basico": 1}'::jsonb
             FROM public.diseno_school_year WHERE id = pg_temp.k('yA')) AND pg_temp.meta_ok(pg_temp.k('yA')),
  'grade_levels and courses_per_level are derived from the copied courses');
SELECT pg_temp.as_user('pablo');
SELECT is(public.diseno_prepare_year(919401, 2027::smallint), pg_temp.k('yA'), 'preparing again returns the same year');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 FROM public.diseno_school_year WHERE school_id = 919401)
          AND (SELECT count(*) = 4 FROM public.diseno_course_year WHERE school_id = 919401)
          AND (SELECT count(*) = 1 FROM public.diseno_ground_log WHERE school_id = 919401 AND act = 'prepare'),
  '... and writes nothing');
SELECT ok((SELECT actor_id = pg_temp.uid('ana') AND actor_name = 'Ana Fuentes' AND year = 2027 AND detail = '{"courses": 4}'::jsonb
             FROM public.diseno_ground_log WHERE school_id = 919401 AND act = 'prepare'),
  'the preparation is logged with its actor');
SELECT is(pg_temp.today(919401), (SELECT h FROM snap), 'S1: today''s rows of school A are byte for byte unchanged');

-- ---------------------------------------------------------------------------
-- 2. S2b: who reads and who writes (21)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('sofia');
SELECT ok((pg_temp.seen(919401))[1:2] = ARRAY[1, 4], 'Sofía (consultor of A) reads the 2027 year and its courses');
SELECT throws_ok(format('SELECT public.diseno_confirm_stage(%L, 3::smallint)', pg_temp.k('yA')), 'P0002', 'not_found',
  'Sofía cannot confirm the stage');
SELECT throws_ok('SELECT public.diseno_prepare_year(919401, 2027::smallint)', 'P0002', 'not_found',
  'Sofía cannot prepare the year');
SELECT pg_temp.as_user('nora');
SELECT ok((pg_temp.seen(919401))[1:2] = ARRAY[1, 4], 'Nora (FNE admin) reads it');
SELECT pg_temp.as_user('pablo');
SELECT ok((pg_temp.seen(919401))[1:2] = ARRAY[1, 4], 'Pablo (equipo directivo of A) reads it');
SELECT pg_temp.as_user('marta');
SELECT is(pg_temp.seen(919401), ARRAY[0, 0, 0, 0], 'Marta (docente of A) reads nothing of it');
SELECT throws_ok(format('SELECT public.diseno_course_open(%L, %L)', pg_temp.k('yA'), '1_basico'), 'P0002', 'not_found',
  'Marta cannot open a course');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('marta')),
  'P0002', 'not_found', 'Marta cannot assign herself');
SELECT throws_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('7A'), 'closes'), 'P0002', 'not_found',
  'Marta cannot close a course');
SELECT pg_temp.as_user('hugo');
SELECT is(pg_temp.seen(919401), ARRAY[0, 0, 0, 0], 'Hugo (docente of B) reads nothing of school A');
SELECT throws_ok(format('SELECT public.diseno_confirm_year(%L)', pg_temp.k('yA')), 'P0002', 'not_found',
  'Hugo cannot confirm school A''s year');
SELECT pg_temp.as_user('mario');
SELECT is(pg_temp.seen(919401), ARRAY[0, 0, 0, 0], 'Mario (consultor of B) reads nothing of school A');
SELECT throws_ok('SELECT public.diseno_prepare_year(919401, 2027::smallint)', 'P0002', 'not_found',
  'Mario cannot prepare school A');
SELECT pg_temp.as_user('ana');
SELECT throws_ok($$INSERT INTO public.diseno_school_year (school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage, copied_from)
                   VALUES (919401, 2028, 1, '{}', '{}', 'semestral', 1, '{}')$$, '42501', NULL,
  'Ana cannot write the table directly (no grant)');
SELECT throws_ok(format($q$UPDATE public.diseno_course_year SET disposition = 'closes' WHERE id = %L$q$, pg_temp.k('7A')), '42501', NULL,
  'Ana cannot change a course row directly (no grant)');
SELECT pg_temp.as_user('bdir');
SELECT throws_ok('SELECT public.diseno_prepare_year(919402, 2027::smallint)', 'P0002', 'not_found',
  'the equipo directivo of school B (off) cannot prepare it');
SELECT pg_temp.as_user('nora');
SELECT throws_ok('SELECT public.diseno_prepare_year(919402, 2027::smallint)', 'P0002', 'not_found',
  'nor can an FNE admin while school B is off');
SELECT pg_temp.as_user('ana');
SELECT throws_ok('SELECT public.diseno_prepare_year(919401, 2026::smallint)', '22023', 'bad_year', '2026 is never a row');
SELECT throws_ok('SELECT public.diseno_prepare_year(919401, 2029::smallint)', '22023', 'year_not_open',
  'a later year opens only after the year before is confirmed');
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT count(*) FROM public.diseno_school_year', '42501', NULL, 'anon reads nothing (no grant)');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 0 FROM public.diseno_school_year WHERE school_id = 919402 OR year <> 2027 AND school_id = 919401),
  'every refused call wrote nothing');

-- ---------------------------------------------------------------------------
-- 3. Stage and new courses (22)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT throws_ok(format('SELECT public.diseno_confirm_year(%L)', pg_temp.k('yA')), '55000', 'stage_unconfirmed',
  'the year cannot be confirmed before its stage');
SELECT throws_ok(format('SELECT public.diseno_confirm_stage(%L, 6::smallint)', pg_temp.k('yA')), '22023', 'bad_stage',
  'a stage outside 1 to 5 is refused');
SELECT lives_ok(format('SELECT public.diseno_confirm_stage(%L, 3::smallint)', pg_temp.k('yA')), 'Ana confirms stage 3');
SELECT throws_ok(format('SELECT public.diseno_course_open(%L, %L)', pg_temp.k('yA'), '5to'), '22023', 'unknown_grade',
  'a grade code outside the platform''s list (5to) is refused');
SELECT throws_ok(format('SELECT public.diseno_course_open(%L, %L)', pg_temp.k('yA'), '99_basico'), '22023', 'unknown_grade',
  'a grade code outside the platform''s list (99_basico) is refused');
SELECT throws_ok(format('SELECT public.diseno_course_open(%L, %L)', pg_temp.k('yA'), ''), '22023', 'unknown_grade',
  'an empty grade code is refused');
SELECT ok(public.diseno_course_open(pg_temp.k('yA'), '1_basico') IS NOT NULL, 'Ana opens the 1° C of 2027 (a 1_basico course)');
SELECT pg_temp.as_user('pablo');
SELECT ok(public.diseno_course_open(pg_temp.k('yA'), '5_basico') IS NOT NULL, 'Pablo opens a second 5_basico course');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT replace(course_name, ' BASICO ', ''), id FROM public.diseno_course_year
 WHERE school_year_id = pg_temp.k('yA') AND course_name IN ('1 BASICO A', '5 BASICO B');
SELECT ok((SELECT stage_confirmed AND programme_stage = 3 AND status = 'preparing' FROM public.diseno_school_year WHERE id = pg_temp.k('yA')),
  'the stage is confirmed and the year still preparing');
SELECT ok((SELECT grade_level = '1_basico' AND course_name = '1 BASICO A' AND disposition = 'opens'
                  AND grade_id = (SELECT id FROM public.ab_grades WHERE sort_order = 5)
                  AND legacy_course_key IS NULL AND legacy_course_id IS NULL AND previous_course_year_id IS NULL
                  AND created_by = pg_temp.uid('ana')
             FROM public.diseno_course_year WHERE id = pg_temp.k('1A')),
  'the new course takes its grade id from the platform''s list and today''s name (1 BASICO A)');
SELECT ok((SELECT course_name = '5 BASICO B' AND grade_id = (SELECT id FROM public.ab_grades WHERE sort_order = 9)
             FROM public.diseno_course_year WHERE id = pg_temp.k('5B')),
  'with 5 BASICO A taken, the new 5_basico course is 5 BASICO B with the grade of sort order 9');
SELECT ok((SELECT grade_levels = ARRAY['1_basico', '5_basico', '6_basico', '7_basico']
                  AND courses_per_level = '{"1_basico": 1, "5_basico": 2, "6_basico": 2, "7_basico": 1}'::jsonb
             FROM public.diseno_school_year WHERE id = pg_temp.k('yA')) AND pg_temp.meta_ok(pg_temp.k('yA')),
  'after the two openings the metadata counts them, in the platform''s grade order');
SELECT pg_temp.as_user('ana');
SELECT lives_ok(format('SELECT public.diseno_course_open(%L, %L) FROM generate_series(1, 10)', pg_temp.k('yA'), '2_basico'),
  'ten 2_basico courses open, one call after the other (A to J)');
SELECT throws_ok(format('SELECT public.diseno_course_open(%L, %L)', pg_temp.k('yA'), '2_basico'), '22023', 'level_full',
  'the eleventh course of a level is refused');
SELECT pg_temp.reset_auth();
SELECT is((SELECT array_agg(right(course_name, 1) ORDER BY course_name) FROM public.diseno_course_year
            WHERE school_year_id = pg_temp.k('yA') AND grade_level = '2_basico'),
  ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], 'the ten courses are 2 BASICO A to J');
SELECT ok(pg_temp.meta_ok(pg_temp.k('yA')) AND (SELECT courses_per_level -> '2_basico' = '10' FROM public.diseno_school_year WHERE id = pg_temp.k('yA')),
  'the metadata counts ten 2_basico courses');
-- The table owner (a definer function's mistake) cannot store a new course
-- that is not of the platform's list, nor change an identity.
SELECT throws_ok(format($q$INSERT INTO public.diseno_course_year (school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
                           VALUES (%L, 919401, 2027, 'quinto', 'QUINTO C', 919409, 'opens')$q$, pg_temp.k('yA')),
  '23514', NULL, 'owner: an unlinked course with a free-text grade is refused by the table');
SELECT throws_ok(format($q$INSERT INTO public.diseno_course_year (school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
                           VALUES (%L, 919401, 2027, '5_basico', '5 BASICO C', NULL, 'opens')$q$, pg_temp.k('yA')),
  '23514', NULL, 'owner: an unlinked course with no grade id is refused by the table');
SELECT throws_ok(format($q$UPDATE public.diseno_course_year SET grade_level = '6_basico' WHERE id = %L$q$, pg_temp.k('1A')),
  '55000', 'identity_frozen', 'owner: the grade of a course never changes');
SELECT throws_ok(format($q$UPDATE public.diseno_course_year SET course_name = '1 BASICO Z' WHERE id = %L$q$, pg_temp.k('1A')),
  '55000', 'identity_frozen', 'owner: the name of a course never changes');
SELECT throws_ok(format($q$UPDATE public.diseno_course_year SET legacy_course_id = NULL WHERE id = %L$q$, pg_temp.k('5A')),
  '55000', 'identity_link', 'owner: the live link cannot be emptied while the 2026 course exists');
SELECT throws_ok(format('DELETE FROM public.diseno_course_year WHERE id = %L', pg_temp.k('1A')),
  '55000', 'identity_delete', 'owner: a course row cannot be deleted while its school exists');

-- ---------------------------------------------------------------------------
-- 4. S1b, S2 and the races (47)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
-- S1b: a course closes and is taken back; bad dispositions.
SELECT lives_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('7A'), 'closes'), 'Ana marks 7 BASICO A as closing');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT grade_levels = ARRAY['1_basico', '2_basico', '5_basico', '6_basico'] AND NOT courses_per_level ? '7_basico'
             FROM public.diseno_school_year WHERE id = pg_temp.k('yA')) AND pg_temp.meta_ok(pg_temp.k('yA')),
  'a closing course leaves the metadata; its level goes when no course of it remains');
SELECT pg_temp.as_user('ana');
SELECT lives_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('7A'), 'continues'), 'Ana takes the closing back');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT courses_per_level -> '7_basico' = '1' AND '7_basico' = ANY (grade_levels) FROM public.diseno_school_year WHERE id = pg_temp.k('yA'))
          AND pg_temp.meta_ok(pg_temp.k('yA')),
  'reopened: the course counts again');
SELECT pg_temp.as_user('ana');
SELECT lives_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('7A'), 'continues'),
  'the same disposition again is accepted');
SELECT throws_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('6A'), 'opens'), '22023', 'bad_disposition',
  'a copied course cannot become a new one');
SELECT throws_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('1A'), 'continues'), '22023', 'bad_disposition',
  'a new course cannot become a continuing one');
SELECT pg_temp.reset_auth();
SELECT is((SELECT count(*)::int FROM public.diseno_ground_log WHERE school_id = 919401 AND act = 'course_disposition'), 2,
  'the no-op and the refusals logged nothing (two dispositions logged)');
SELECT is(pg_temp.today(919401), (SELECT h FROM snap), 'S1b: today''s rows of school A are unchanged');

-- S2: Ana assigns 5° A to Marta, 6° B to Elena, 1° C to Diego, Liderazgo to herself.
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_assign(pg_temp.k('yA'), pg_temp.k('5A'), NULL, pg_temp.uid('marta')) IS NOT NULL, 'Ana assigns 5 BASICO A to Marta');
SELECT is(public.diseno_assign(pg_temp.k('yA'), pg_temp.k('5A'), NULL, pg_temp.uid('marta')),
  (SELECT id FROM public.diseno_assignment WHERE course_year_id = pg_temp.k('5A') AND is_active),
  'assigning the same person again returns the active row');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('6B'), pg_temp.uid('elena')),
  'Ana assigns 6 BASICO B to Elena (she keeps her course)');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, NULL, %L, %L)', pg_temp.k('yA'), 'liderazgo', pg_temp.uid('ana')),
  'Ana names herself responsible of Liderazgo');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('hugo')),
  '22023', 'person_not_eligible', 'a docente of another school cannot be a cargo');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('sofia')),
  '22023', 'person_not_eligible', 'a consultor without a role at the school itself cannot be a cargo');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, NULL, %L, %L)', pg_temp.k('yA'), 'liderazgo', pg_temp.uid('marta')),
  '22023', 'person_not_eligible', 'a docente cannot be responsible of a school vía');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, NULL, %L, %L)', pg_temp.k('yA'), 'personalizacion', pg_temp.uid('ana')),
  '22023', 'bad_area', 'a course vía has no school responsible');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, %L, %L, %L)', pg_temp.k('yA'), pg_temp.k('5A'), 'liderazgo', pg_temp.uid('ana')),
  '22023', 'bad_subject', 'a course and a vía at once are refused');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT person_id = pg_temp.uid('marta') AND person_key = pg_temp.uid('marta') AND person_name = 'Marta Ríos'
                  AND is_active AND assigned_by = pg_temp.uid('ana') AND year = 2027 AND school_id = 919401
             FROM public.diseno_assignment WHERE course_year_id = pg_temp.k('5A')),
  'Marta''s 2027 assignment carries her key and name, active');
SELECT pg_temp.as_user('pablo');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('tomas')),
  'Pablo replaces Marta by Tomás on 5 BASICO A');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('marta')),
  '... and then Marta again');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, NULL, %L, %L)', pg_temp.k('yA'), 'liderazgo', pg_temp.uid('pablo')),
  'Pablo takes Liderazgo over from Ana');
SELECT pg_temp.reset_auth();
SELECT is((SELECT array_agg(h ORDER BY h)
             FROM (SELECT format('%s:%s:%s', person_name, is_active, coalesce(end_reason, '-')) AS h
                     FROM public.diseno_assignment WHERE course_year_id = pg_temp.k('5A')) t),
  (SELECT array_agg(x ORDER BY x) FROM unnest(ARRAY['Marta Ríos:f:replaced', 'Tomás Vera:f:replaced', 'Marta Ríos:t:-']) x),
  'the history of 5 BASICO A in 2027: Marta, Tomás, Marta again; one active');
SELECT is((SELECT count(*)::int FROM public.diseno_assignment WHERE area = 'liderazgo' AND school_year_id = pg_temp.k('yA') AND is_active), 1,
  'one active responsible of Liderazgo');
SELECT throws_ok(format($q$INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, person_id, person_key, person_name)
                           VALUES (%L, 919401, 2027, %L, %L, %L, 'Elena Paz')$q$,
                        pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('elena'), pg_temp.uid('elena')),
  '23505', NULL, 'owner: a second active person on a course is refused by the table');
SELECT throws_ok(format($q$INSERT INTO public.diseno_assignment (school_year_id, school_id, year, area, person_id, person_key, person_name)
                           VALUES (%L, 919401, 2027, 'liderazgo', %L, %L, 'Ana Fuentes')$q$,
                        pg_temp.k('yA'), pg_temp.uid('ana'), pg_temp.uid('ana')),
  '23505', NULL, 'owner: a second active responsible of a vía is refused by the table');
SELECT is(
  ARRAY[pg_temp.unique_hit(format($q$INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, person_id, person_key, person_name)
                                     VALUES (%L, 919401, 2027, %L, %L, %L, 'Elena Paz')$q$,
                                  pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('elena'), pg_temp.uid('elena'))),
        pg_temp.unique_hit(format($q$INSERT INTO public.diseno_assignment (school_year_id, school_id, year, area, person_id, person_key, person_name)
                                     VALUES (%L, 919401, 2027, 'liderazgo', %L, %L, 'Ana Fuentes')$q$,
                                  pg_temp.k('yA'), pg_temp.uid('ana'), pg_temp.uid('ana')))],
  ARRAY['diseno_assignment_one_active_course', 'diseno_assignment_one_active_area'],
  'owner: each of the two refusals names its own one-active key');
SELECT lives_ok(format($q$INSERT INTO public.diseno_assignment (school_year_id, school_id, year, area, person_id, person_key, person_name,
                                                               is_active, ended_at, end_reason)
                          VALUES (%L, 919401, 2027, 'liderazgo', %L, %L, 'Ana Fuentes', false, now(), 'replaced')$q$,
                       pg_temp.k('yA'), pg_temp.uid('ana'), pg_temp.uid('ana')),
  'owner: a second ended row of Liderazgo in the same year is accepted beside Ana''s ended row and Pablo''s active one');
SELECT ok((SELECT bool_and(active_mark IS NOT DISTINCT FROM (CASE WHEN is_active THEN true END))
                  AND bool_or(is_active) AND bool_or(NOT is_active)
                  AND count(*) FILTER (WHERE course_year_id = pg_temp.k('5A') AND NOT is_active) = 2
                  AND count(*) FILTER (WHERE area = 'liderazgo' AND school_year_id = pg_temp.k('yA') AND NOT is_active) = 2
                  AND count(*) FILTER (WHERE area = 'liderazgo' AND school_year_id = pg_temp.k('yA') AND is_active) = 1
             FROM public.diseno_assignment WHERE school_id = 919401),
  'active_mark is true on each active row and empty on each ended one; 5 BASICO A and Liderazgo each hold two ended rows beside one active');
SELECT throws_ok(format($q$INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, person_id, person_key, person_name,
                                                                is_active, active_mark, ended_at, end_reason)
                           VALUES (%L, 919401, 2027, %L, %L, %L, 'Elena Paz', false, NULL, now(), 'replaced')$q$,
                        pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('elena'), pg_temp.uid('elena')),
  '428C9', NULL, 'owner: active_mark is never written, not even empty');
SELECT is((SELECT docente_id FROM public.school_course_docente_assignments
            WHERE course_structure_id = '19400000-0000-4000-8000-0000000005a0' AND is_active),
  pg_temp.uid('tomas'), 'S2: today''s docente a cargo of 5 BASICO A still names Tomás');

-- The calls that would have raced, made one after the other (see the header).
-- (d) assigning, then closing: the assignment ends with the course.
SELECT pg_temp.as_user('ana');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('6A'), pg_temp.uid('diego')),
  '(d) Ana assigns 6 BASICO A to Diego');
SELECT lives_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('6A'), 'closes'),
  '(d) ... then 6 BASICO A closes');
-- (c) closing, then assigning on that course: refused.
SELECT throws_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('6A'), pg_temp.uid('elena')),
  '55000', 'course_closed', '(c) assigning on the closed course is refused');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 AND bool_and(NOT is_active AND end_reason = 'course_closed' AND ended_by = pg_temp.uid('ana')
                                            AND person_key = pg_temp.uid('diego'))
             FROM public.diseno_assignment WHERE course_year_id = pg_temp.k('6A')),
  '(d)(c) Diego''s assignment ended course_closed and nothing was added');
-- (b) closing (6 BASICO A above), then confirming.
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_assign(pg_temp.k('yA'), pg_temp.k('1A'), NULL, pg_temp.uid('diego')) IS NOT NULL, 'Ana assigns the 1° C to Diego');
SELECT lives_ok(format('SELECT public.diseno_confirm_year(%L)', pg_temp.k('yA')), '(b) Ana confirms the year («Confirmar asignación 2027»)');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'confirmed' AND confirmed_at IS NOT NULL AND confirmed_by = pg_temp.uid('ana') AND confirmed_by_name = 'Ana Fuentes'
                  AND courses_per_level -> '6_basico' = '1'
             FROM public.diseno_school_year WHERE id = pg_temp.k('yA')) AND pg_temp.meta_ok(pg_temp.k('yA')),
  '(b) confirmed; the closed 6 BASICO A is outside courses_per_level');
-- (a) confirming, then closing: refused, nothing written.
SELECT pg_temp.as_user('ana');
SELECT throws_ok(format('SELECT public.diseno_course_set_disposition(%L, %L)', pg_temp.k('5A'), 'closes'), '55000', 'year_confirmed',
  '(a) after the confirmation no course closes');
SELECT throws_ok(format('SELECT public.diseno_confirm_stage(%L, 4::smallint)', pg_temp.k('yA')), '55000', 'year_confirmed',
  'after the confirmation the stage is fixed');
SELECT lives_ok(format('SELECT public.diseno_confirm_year(%L)', pg_temp.k('yA')), 'confirming again is accepted');
-- (e) confirming, then assigning: written and effective.
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('1A'), pg_temp.uid('elena')),
  '(e) after the confirmation Ana assigns the 1° C to Elena instead');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT disposition = 'continues' FROM public.diseno_course_year WHERE id = pg_temp.k('5A'))
          AND (SELECT count(*) = 1 FROM public.diseno_ground_log WHERE school_id = 919401 AND act = 'confirm_year')
          AND (SELECT person_key = pg_temp.uid('elena') AND is_active FROM public.diseno_assignment
                WHERE course_year_id = pg_temp.k('1A') AND is_active)
          AND (SELECT status = 'confirmed' FROM public.diseno_school_year WHERE id = pg_temp.k('yA')),
  '(a)(e) nothing closed, one confirmation logged, Elena active on a confirmed (effective) year');
-- (f) the order itself, read from the source.
SELECT ok((SELECT count(*) = 5 AND bool_and(position('diseno_lock_ground' IN pg_get_functiondef(p.oid)) > 0
                                            AND pg_get_functiondef(p.oid) !~* 'for\s+(no\s+key\s+)?(update|share)')
             FROM pg_proc p
            WHERE p.oid IN ('public.diseno_confirm_stage(uuid, smallint)'::regprocedure,
                            'public.diseno_course_open(uuid, text)'::regprocedure,
                            'public.diseno_course_set_disposition(uuid, text)'::regprocedure,
                            'public.diseno_assign(uuid, uuid, text, uuid)'::regprocedure,
                            'public.diseno_confirm_year(uuid)'::regprocedure)),
  '(f) every ground writer but the preparation calls diseno_lock_ground and takes no row lock of its own');
SELECT ok((WITH d AS (SELECT pg_get_functiondef('public.diseno_lock_ground(uuid, uuid, text)'::regprocedure) AS s)
           SELECT position('FROM public.diseno_school_year' IN s) > 0
              AND position('FROM public.diseno_school_year' IN s) < position('FROM public.diseno_course_year' IN s)
              AND position('FROM public.diseno_course_year' IN s) < position('FROM public.diseno_assignment' IN s)
              AND (SELECT count(*) FROM regexp_matches(s, 'FOR UPDATE', 'g')) = 3
             FROM d),
  '(f) diseno_lock_ground locks the school year, then the course, then the assignment');
SELECT ok(position('hashtext(''school_transversal_context'')' IN
                   pg_get_functiondef('public.diseno_prepare_year(integer, smallint)'::regprocedure)) > 0,
  '(f) the preparation takes the same advisory lock as today''s save of the contexto transversal');
SELECT is(pg_temp.today(919401), (SELECT h FROM snap),
  'S2: after the races, today''s rows (contexto, courses, docente a cargo, vía responsibles, registros, assignees) still match the fingerprint taken before the first act and no docente change was logged');

-- ---------------------------------------------------------------------------
-- 5. Deletions that work today keep working (11)
-- ---------------------------------------------------------------------------
-- A person: Marta (active assignee) and Pablo (an actor and a vía responsible).
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')), 'deleting Marta''s profile succeeds');
SELECT ok((SELECT person_id IS NULL AND person_key = pg_temp.uid('marta') AND person_name = 'Marta Ríos' AND is_active
             FROM public.diseno_assignment WHERE course_year_id = pg_temp.k('5A') AND is_active),
  '... her 2027 assignment keeps her key and name; the course has nobody usable until reassigned');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('pablo')), 'deleting Pablo''s profile succeeds');
SELECT ok((SELECT bool_and(actor_id IS NULL AND actor_name = 'Pablo Rey') AND count(*) = 4
             FROM public.diseno_ground_log WHERE school_id = 919401 AND actor_name = 'Pablo Rey')
          AND (SELECT created_by IS NULL FROM public.diseno_course_year WHERE id = pg_temp.k('5B'))
          AND (SELECT person_id IS NULL AND person_key = pg_temp.uid('pablo') FROM public.diseno_assignment
                WHERE area = 'liderazgo' AND is_active AND school_year_id = pg_temp.k('yA')),
  '... his log rows keep his name, the course he opened and his vía keep his key');
-- A dependency-free 2026 course, deleted by today's save.
SELECT pg_temp.as_user('ana');
SELECT lives_ok($$SELECT public.save_transversal_context(919401, jsonb_build_object(
                    'total_students', 300, 'grade_levels', '["5_basico", "6_basico"]'::jsonb,
                    'courses_per_level', '{"5_basico": 1, "6_basico": 2}'::jsonb,
                    'implementation_year_2026', 2, 'period_system', 'semestral'))$$,
  'today''s save of the contexto transversal removes the dependency-free 7 BASICO A');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.school_course_structure WHERE id = '19400000-0000-4000-8000-0000000007a0')
          AND (SELECT legacy_course_id IS NULL AND legacy_course_key = '19400000-0000-4000-8000-0000000007a0'::uuid
                      AND legacy_label = '7 BASICO A' AND disposition = 'continues'
                 FROM public.diseno_course_year WHERE id = pg_temp.k('7A')),
  '... the 2027 course keeps its key and label; only the live link is emptied');
-- The log is append-only for the table owner too.
SELECT throws_ok($$UPDATE public.diseno_ground_log SET act = 'prepare' WHERE school_id = 919401 AND act = 'confirm_year'$$,
  '55000', 'append_only', 'owner: a log row cannot be changed');
SELECT throws_ok($$DELETE FROM public.diseno_ground_log WHERE school_id = 919401 AND act = 'confirm_year'$$,
  '55000', 'append_only', 'owner: a log row cannot be deleted');
SELECT throws_ok(format('UPDATE public.diseno_assignment SET person_key = %L WHERE course_year_id = %L AND is_active',
                        pg_temp.uid('elena'), pg_temp.k('5A')),
  '55000', 'identity_frozen', 'owner: an assignment''s person key never changes');
-- A school with 2026 and 2027 rows, deleted by an FNE admin.
SELECT pg_temp.as_user('cdir');
SELECT ok(public.diseno_prepare_year(919403, 2027::smallint) IS NOT NULL, 'the equipo directivo of school C prepares 2027');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'yC', id FROM public.diseno_school_year WHERE school_id = 919403;
SELECT pg_temp.as_user('cdir');
SELECT public.diseno_assign(pg_temp.k('yC'), (SELECT id FROM public.diseno_course_year WHERE school_id = 919403), NULL, pg_temp.uid('carl'));
SELECT pg_temp.as_user('nora');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 919403', 'an FNE admin deletes school C, which has 2027 rows');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 6. S20b: school A switched off (5)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919401;
SELECT pg_temp.as_user('nora');
SELECT is(pg_temp.seen(919401), ARRAY[0, 0, 0, 0], 'school A off: Nora reads nothing of it');
SELECT pg_temp.as_user('ana');
SELECT is(pg_temp.seen(919401), ARRAY[0, 0, 0, 0], 'school A off: Ana reads nothing of it');
SELECT throws_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A'), pg_temp.uid('tomas')),
  'P0002', 'not_found', 'school A off: Ana''s act answers not found');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 0 FROM public.diseno_school_year WHERE school_id = 919403)
          AND (SELECT count(*) = 0 FROM public.diseno_course_year WHERE school_id = 919403)
          AND (SELECT count(*) = 0 FROM public.diseno_assignment WHERE school_id = 919403)
          AND (SELECT count(*) = 0 FROM public.diseno_ground_log WHERE school_id = 919403),
  'school C''s year, courses, assignments and log went with it');
SELECT ok((SELECT count(*) = 1 FROM public.diseno_school_year WHERE school_id = 919401)
          AND (SELECT count(*) = 16 FROM public.diseno_course_year WHERE school_id = 919401)
          AND (SELECT count(*) > 0 FROM public.diseno_assignment WHERE school_id = 919401),
  'school A off: everything prepared is kept');

SELECT * FROM finish();
ROLLBACK;
