-- =============================================================================
-- 197-diseno-disenos.sql — Diseño 2027, release 2, part 2: migration
-- 20261212100100_diseno_disenos.sql.
--
--   0. catalog: the three tables, row security, rules, grants, triggers,
--      every reference and its deletion rule, the unique keys, the rules added
--      beside release 1's on the year tables, who may execute each of the 24
--      functions, fixed search paths, the step's locking order read from its
--      source; the migration wrote no rows
--   1. S26: assignments confirmed during release 1 (written here as the owner,
--      so no step ran) get their diseño and ONE notice each (event 2, no
--      legado yet) from the sweep, which continues an interrupted batch;
--      running the step again from every caller (confirmation, switch, the
--      sweep, switching off and on) writes nothing new; a direct duplicate
--      insert hits each unique key; the identity guard
--   2. S3, S4, S25, S26: loading an informe AFTER the assignment delivers it
--      at once, once (event 1 to the person a cargo and to the informe's
--      people, never to the person a cargo as a leaver); again from every
--      caller: nothing new
--   3. the readers, per person of the scenarios (S25, S5a, S6a, S11a, S19a):
--      who gets rows, who gets nothing
--   4. S3b: version 2 tells the legado readers (event 3); admins see the
--      earlier version in «Legados»
--   5. the entitlement check: a_cargo, legado_reader, an unknown kind
--   6. S28: Marta (a cargo) and Tomás (informe person) lose their role at
--      school A: at once they read nothing; Marta's role returns
--   7. a change of person inside the year: by the act (the hook delivers to
--      the new person) and by a direct change (the sweep finds the missing
--      delivery although the earlier person received the informe)
--   8. school A switched off: nothing answers, the sweep skips it; switched
--      on again, the switch's step opens what is missing; school B (off)
--      never got a diseño
--   9. deletions that work today keep working: a 2026 course (through
--      today's save of the contexto), a registro, a person, a school
--  10. school D: with «leaver reads before delivery» off or missing, the
--      people of an informe are not told of it and do not read it until it is
--      delivered; the year prepared, given and confirmed through the acts
--      (no direct hook call) opens the diseño and delivers at the
--      confirmation; the fields of every reader's answer
--  11. school E: a person of an informe who could not read it is not told;
--      once the setting turns true (no loading, no delivery) the sweep tells
--      her once, with the loading's own row, and a second sweep adds nothing
--  12. school F: event 24 names the informe by the label kept at its first
--      loading, whether the sweep writes it or a loading after the course was
--      renamed; a reload writes nothing new for a person already told
--  13. school G: a person of an informe who loaded its version 1 (and was
--      not told of that act) is told by the sweep once able to read it after
--      a later loading by somebody else; a second sweep adds nothing
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(173);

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
  PERFORM tests.authenticate_as('d27f_' || p);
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
CREATE OR REPLACE FUNCTION pg_temp.reg(u text, s integer, who text) RETURNS void AS $$
  SELECT public.diseno_informe_upload_register(
    pg_temp.k(u), s, pg_temp.uid(who), s::text || '/' || pg_temp.k(u)::text || '.pdf',
    1000, repeat('ab', 32), 3, 'Texto inventado de ' || u);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.ld(a jsonb) RETURNS jsonb AS $$
  SELECT public.diseno_informe_load(
    pg_temp.k(a ->> 'u'),
    COALESCE(a ->> 'kind', 'course'),
    (a ->> 'key')::uuid,
    NULL::uuid,
    a ->> 'area',
    2026::smallint,
    COALESCE(a ->> 'title', 'Informe 2026'),
    true,
    '{}'::text[],
    '[{"name": "Equipo FNE"}]'::jsonb,
    DATE '2026-11-30',
    '{}'::uuid[],
    COALESCE(a -> 'persons', '[]'::jsonb));
$$ LANGUAGE sql;
-- What the signed-in person sees of school s: diseños, deliveries, courses of
-- the year, assignments, school years.
CREATE OR REPLACE FUNCTION pg_temp.seen(s integer) RETURNS int[] AS $$
  SELECT ARRAY[(SELECT count(*)::int FROM public.diseno WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_delivery WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_course_year WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_assignment WHERE school_id = s),
               (SELECT count(*)::int FROM public.diseno_school_year WHERE school_id = s)];
$$ LANGUAGE sql;
-- The recipients (scenario names) of the ledger rows of one event and occurrence.
CREATE OR REPLACE FUNCTION pg_temp.told(t text, occ text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                WHERE n.event_type = t AND n.occurrence = occ ORDER BY i.p);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nrow(t text, who text, occ text) RETURNS public.diseno_notice AS $$
  SELECT n FROM public.diseno_notice n WHERE n.event_type = t AND n.recipient_id = pg_temp.uid(who) AND n.occurrence = occ;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.enq(s integer, who text, ent text, ref text) RETURNS uuid AS $$
  SELECT public.diseno_notice_enqueue(s, 1::smallint, 'diseno_t197', 'o:' || who || ':' || ent || ':' || ref,
                                      pg_temp.uid(who), 'notice', ent, ref, '{}'::jsonb, false);
$$ LANGUAGE sql;
-- The keys of a JSON object, in byte order (so the expected lists below do
-- not depend on the database's collation).
CREATE OR REPLACE FUNCTION pg_temp.keys(j jsonb) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM jsonb_object_keys(j) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;
-- True when a text names no stored file and no upload of this test.
CREATE OR REPLACE FUNCTION pg_temp.no_storage(t text) RETURNS boolean AS $$
  SELECT t !~ '9197[0-9][0-9]/'
     AND NOT EXISTS (SELECT 1 FROM pg_temp.k WHERE k.name ~ '^u[0-9]' AND position(k.id::text IN t) > 0);
$$ LANGUAGE sql;
-- Rows of events 1 and 2 of school s (for "nothing new").
CREATE OR REPLACE FUNCTION pg_temp.ev12(s integer) RETURNS int AS $$
  SELECT count(*)::int FROM public.diseno_notice
   WHERE school_id = s AND event_type IN ('diseno_legado_entregado', 'diseno_sin_legado');
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- 0. Catalog (46)
-- ---------------------------------------------------------------------------
SELECT ok((SELECT count(*) = 0 FROM public.diseno) AND (SELECT count(*) = 0 FROM public.diseno_delivery)
          AND (SELECT count(*) = 0 FROM public.diseno_ruta_basis),
  'the migration wrote no rows (the sweep catches up)');
CREATE TEMP TABLE tb (t text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO tb VALUES ('diseno'), ('diseno_delivery'), ('diseno_ruta_basis');
SELECT has_table('public'::name, t::name, format('the table %s exists', t)) FROM tb ORDER BY t;
SELECT tests.rls_enabled('public', t) FROM tb ORDER BY t;
SELECT is(
  ARRAY(SELECT format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text)
          FROM pg_policy WHERE polrelid = ('public.' || tb.t)::regclass ORDER BY 1),
  ARRAY(SELECT x FROM unnest(ARRAY[tb.t || '_read:r:t:{authenticated}', 'forced_password_change_guard:*:f:{authenticated}']) x
         ORDER BY 1),
  format('%s: one SELECT rule for authenticated and the forced-password-change guard', tb.t))
FROM tb ORDER BY tb.t;
SELECT is(
  (SELECT coalesce(array_agg(format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                    a.privilege_type)), '{}'::text[])
     FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = ('public.' || tb.t)::regclass
      AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
  ARRAY['authenticated:SELECT'], format('%s grants: SELECT to authenticated only', tb.t))
FROM tb ORDER BY tb.t;
SELECT ok(NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['anon', 'service_role']) r,
                unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege(r, 'public.' || tb.t, op))
  AND NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege('authenticated', 'public.' || tb.t, op)),
  'no role writes the three tables directly; anon and service_role hold nothing');
SELECT has_trigger('public', 'diseno', 'diseno_identity', 'the identity guard is on diseno');
SELECT has_trigger('public', 'diseno_delivery', 'diseno_delivery_identity', 'the identity guard is on diseno_delivery');
SELECT has_trigger('public', 'diseno_ruta_basis', 'diseno_ruta_basis_identity', 'the identity guard is on diseno_ruta_basis');
SELECT is(
  ARRAY(SELECT f FROM (
          SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)::text AS f
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
           WHERE c.contype = 'f' AND c.conrelid IN (SELECT ('public.' || t)::regclass FROM tb)) fk
         ORDER BY f COLLATE "C"),
  ARRAY(SELECT x FROM unnest(ARRAY[
          'diseno.area>ab_via_assignment_rules:a', 'diseno.chosen_contraparte_id>profiles:n',
          'diseno.course_year_id>diseno_course_year:c', 'diseno.school_id>schools:c',
          'diseno_delivery.diseno_id>diseno:c', 'diseno_delivery.informe_id>diseno_informe:c',
          'diseno_delivery.person_id>profiles:n', 'diseno_delivery.school_id>schools:c',
          'diseno_ruta_basis.area>ab_via_assignment_rules:a', 'diseno_ruta_basis.diseno_id>diseno:c',
          'diseno_ruta_basis.school_id>schools:c']) x ORDER BY x COLLATE "C"),
  'every reference: schools, courses of the year, informes and the component''s own rows CASCADE, people SET NULL, the vía rule plain');
SELECT is(
  ARRAY(SELECT format('%s.%s:%s:%s', c.conrelid::regclass, c.conname,
                      CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                      (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                         FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum))
          FROM pg_constraint c
         WHERE c.conrelid IN ('public.diseno'::regclass, 'public.diseno_delivery'::regclass) AND c.contype = 'u'
         ORDER BY c.conname),
  ARRAY['diseno.diseno_course_once:immediate:course_year_id',
        'diseno_delivery.diseno_delivery_once:immediate:diseno_id,informe_id,person_key',
        'diseno.diseno_via_once:immediate:school_id,year,area'],
  'one diseño per course of the year, one per school vía and year, one delivery per diseño, informe and person (the named unique keys, checked at once)');
SELECT is(
  ARRAY(SELECT format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text)
          FROM pg_policy WHERE polrelid = 'public.diseno_course_year'::regclass ORDER BY 1),
  ARRAY(SELECT x FROM unnest(ARRAY['diseno_course_year_read:r:t:{authenticated}',
                                   'diseno_course_year_legado_read:r:t:{authenticated}',
                                   'forced_password_change_guard:*:f:{authenticated}']) x ORDER BY 1),
  'diseno_course_year: release 1''s rule stays; one permissive rule added (the legado''s course)');
SELECT is(
  ARRAY(SELECT format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text)
          FROM pg_policy WHERE polrelid = 'public.diseno_assignment'::regclass ORDER BY 1),
  ARRAY(SELECT x FROM unnest(ARRAY['diseno_assignment_read:r:t:{authenticated}',
                                   'diseno_assignment_legado_read:r:t:{authenticated}',
                                   'diseno_assignment_own_read:r:t:{authenticated}',
                                   'forced_password_change_guard:*:f:{authenticated}']) x ORDER BY 1),
  'diseno_assignment: release 1''s rule stays; two permissive rules added (the legado''s person a cargo, one''s own rows)');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_find_diseno(integer, smallint, uuid, text)',                 false, false),
  ('public.diseno_inherited_informe_id(integer, smallint, uuid, text)',        false, false),
  ('public.diseno_is_a_cargo_for(uuid, uuid)',                                 false, false),
  ('public.diseno_is_collaborator_for(uuid, uuid)',                            false, false),
  ('public.diseno_is_contraparte_of_for(uuid, uuid)',                          false, false),
  ('public.diseno_can_read_legado_for(uuid, uuid)',                            false, false),
  ('public.diseno_legado_readers(uuid)',                                       false, false),
  ('public.diseno_ensure_diseno(integer, smallint, uuid, text, text)',         false, false),
  ('public.diseno_can_read_informe_for(uuid, uuid)',                           false, false),
  ('public.diseno_on_ground_change(integer, smallint, uuid, text, text)',      false, false),
  ('public.diseno_on_informe_loaded(uuid)',                                    false, false),
  ('public.diseno_notice_check(uuid)',                                         false, false),
  ('public.diseno_is_a_cargo(uuid)',                                           true,  false),
  ('public.diseno_is_collaborator(uuid)',                                      true,  false),
  ('public.diseno_is_contraparte_of(uuid)',                                    true,  false),
  ('public.diseno_can_read_legado(uuid)',                                      true,  false),
  ('public.diseno_reads_course_year(uuid)',                                    true,  false),
  ('public.diseno_reads_assignment(uuid)',                                     true,  false),
  ('public.diseno_home()',                                                     true,  false),
  ('public.diseno_home_has_anything()',                                        true,  false),
  ('public.diseno_page(uuid)',                                                 true,  false),
  ('public.diseno_legados_school(integer)',                                    true,  false),
  ('public.diseno_contexto_legados(integer, smallint)',                        true,  false),
  ('public.diseno_sweep(integer)',                                             false, true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND has_function_privilege('service_role', f.sig, 'EXECUTE') = f.svc_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure)
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER, search path pinned, EXECUTE authenticated=%s service_role=%s and nobody else',
         f.sig, f.auth_x, f.svc_x))
FROM fn f ORDER BY f.sig;
SELECT ok((WITH d AS (SELECT pg_get_functiondef('public.diseno_ensure_diseno(integer, smallint, uuid, text, text)'::regprocedure) AS s)
           SELECT position('FROM public.diseno_school_year' IN s) > 0
              AND position('FROM public.diseno_school_year' IN s) < position('FROM public.diseno_course_year' IN s)
              AND position('FROM public.diseno_course_year' IN s) < position('FROM public.diseno_assignment' IN s)
              AND position('FROM public.diseno_assignment' IN s) < position('pg_advisory_xact_lock' IN s)
              AND (SELECT count(*) FROM regexp_matches(s, 'FOR SHARE', 'g')) = 4
              AND s !~* 'for\s+(no\s+key\s+)?update'
             FROM d),
  'the step locks the school year, then the course, then the assignment (FOR SHARE), then the subject''s advisory lock');

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (919701) on, school B (919702) off,
-- school C (919703) on; the switch rows are written before any role exists.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27f_' || p, 'd27f-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'tomas', 'elena', 'diego', 'lucia', 'rosa', 'sofia', 'nora',
                  'mario', 'hugo', 'carl', 'ines', 'raul']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('tomas', 'Tomás Vera'),
  ('elena', 'Elena Paz'), ('diego', 'Diego Lara'), ('lucia', 'Lucía Mora'), ('rosa', 'Rosa Díaz'),
  ('sofia', 'Sofía Bravo'), ('nora', 'Nora Vidal'), ('mario', 'Mario Gil'), ('hugo', 'Hugo Sáez'),
  ('carl', 'Carlos Peña'), ('ines', 'Inés Rojas'), ('raul', 'Raúl Soto')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (919701, 'D27F Colegio Los Aromos (pgTAP 197)'),
  (919702, 'D27F Escuela El Maitén (pgTAP 197)'),
  (919703, 'D27F Liceo Las Brisas (pgTAP 197)'),
  (919704, 'D27F Colegio Las Lomas (pgTAP 197)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES
  (919701, true), (919702, false), (919703, true), (919704, true);
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, true FROM (VALUES
  ('ana',   'equipo_directivo', 919701), ('pablo', 'equipo_directivo', 919701),
  ('marta', 'docente',          919701), ('tomas', 'docente',          919701),
  ('elena', 'docente',          919701), ('diego', 'docente',          919701),
  ('lucia', 'docente',          919701), ('rosa',  'docente',          919701),
  ('sofia', 'consultor',        NULL::integer), ('nora', 'admin',     NULL::integer),
  ('mario', 'consultor',        NULL::integer),
  ('hugo',  'docente',          919702), ('carl',  'docente',          919703),
  ('ines',  'docente',          919704), ('raul',  'docente',          919704)) v(p, r, s);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 919701, true, 'monitoring'),
  (pg_temp.uid('mario'), 919702, true, 'monitoring');

INSERT INTO public.ab_grades (id, name, sort_order) VALUES
  (919709, '5° Básico (pgTAP 197)', 9), (919710, '6° Básico (pgTAP 197)', 10), (919711, '7° Básico (pgTAP 197)', 11)
ON CONFLICT DO NOTHING;
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (919790, 'Grade 197', 919790);

-- 2026 of school A: four courses (7 BASICO A has no dependency; 6 BASICO A
-- has nobody and no informe); Tomás a cargo of the 5 BASICO A with a
-- completed registro; Elena of the 6 BASICO B; Ana responsible of the vía
-- Liderazgo.
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19700000-0000-4000-8000-0000000000a0', 919701, 300, ARRAY['5_basico', '6_basico', '7_basico'],
   '{"5_basico": 1, "6_basico": 2, "7_basico": 1}', NULL, 2, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19700000-0000-4000-8000-0000000005a0', 919701, '19700000-0000-4000-8000-0000000000a0', '5_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 9), '5 BASICO A'),
  ('19700000-0000-4000-8000-0000000006a0', 919701, '19700000-0000-4000-8000-0000000000a0', '6_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), '6 BASICO A'),
  ('19700000-0000-4000-8000-0000000006b0', 919701, '19700000-0000-4000-8000-0000000000a0', '6_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), '6 BASICO B'),
  ('19700000-0000-4000-8000-0000000007a0', 919701, '19700000-0000-4000-8000-0000000000a0', '7_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 11), '7 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active, assigned_at) VALUES
  ('19700000-0000-4000-8000-0000000005d0', '19700000-0000-4000-8000-0000000005a0', pg_temp.uid('tomas'), true, '2026-03-02T12:00:00Z'),
  ('19700000-0000-4000-8000-0000000006d0', '19700000-0000-4000-8000-0000000006b0', pg_temp.uid('elena'), true, '2026-03-02T12:00:00Z');
INSERT INTO public.school_via_responsibles (school_id, area, user_id, assigned_by, assigned_at)
VALUES (919701, 'liderazgo', pg_temp.uid('ana'), pg_temp.uid('nora'), '2026-03-02T12:00:00Z');
-- 2026 of school D (no 2027 year yet): Inés a cargo of its 3 BASICO A.
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19700000-0000-4000-8000-0000000000d0', 919704, 60, ARRAY['3_basico'], '{"3_basico": 1}', NULL, 1, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19700000-0000-4000-8000-0000000003d0', 919704, '19700000-0000-4000-8000-0000000000d0', '3_basico', 919790, '3 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active, assigned_at) VALUES
  ('19700000-0000-4000-8000-0000000003d1', '19700000-0000-4000-8000-0000000003d0', pg_temp.uid('ines'), true, '2026-03-02T12:00:00Z');
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  ('19700000-0000-4000-8000-0000000000e1', 'personalizacion', '1.0', 'D27F Plantilla Crecimiento (pgTAP 197)', 'published', 919790),
  ('19700000-0000-4000-8000-0000000000e3', 'aprendizaje',     '1.0', 'D27F Plantilla Aprendizaje (pgTAP 197)', 'published', 919790);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data) VALUES
  ('19700000-0000-4000-8000-0000000000f1', '19700000-0000-4000-8000-0000000000e1', '1.0', '{"modules": []}'),
  ('19700000-0000-4000-8000-0000000000f3', '19700000-0000-4000-8000-0000000000e3', '1.0', '{"modules": []}');
INSERT INTO public.assessment_instances
  (id, template_snapshot_id, school_id, course_structure_id, transformation_year, status, assigned_at, completed_at)
VALUES ('19700000-0000-4000-8000-000000000101', '19700000-0000-4000-8000-0000000000f1', 919701,
        '19700000-0000-4000-8000-0000000005a0', 2, 'completed', '2026-04-01T12:00:00Z', '2026-06-01T12:00:00Z');

-- 2027, confirmed during release 1 (written as the owner: no step ran).
-- School A: 5 BASICO A (Marta), 6 BASICO B (Elena), 7 BASICO A (Pablo), the
-- new 1 BASICO C (Diego), the vía Liderazgo (Ana). School B (off): 5 BASICO A
-- (Hugo). School C: 1 BASICO A (Carlos).
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  ('19700000-0000-4000-8000-0000000270a0', 919701, 2027, 300, ARRAY['1_basico', '5_basico', '6_basico', '7_basico'],
   '{"1_basico": 1, "5_basico": 1, "6_basico": 1, "7_basico": 1}', 'semestral', 3, true, 'confirmed', '{}', now()),
  ('19700000-0000-4000-8000-0000000270b0', 919702, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2,
   true, 'confirmed', '{}', now()),
  ('19700000-0000-4000-8000-0000000270c0', 919703, 2027, 40, ARRAY['1_basico'], '{"1_basico": 1}', 'trimestral', 2,
   true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition,
   legacy_course_key, legacy_course_id, legacy_label)
VALUES
  ('19700000-0000-4000-8000-0000000275a0', '19700000-0000-4000-8000-0000000270a0', 919701, 2027, '5_basico', '5 BASICO A',
   (SELECT id FROM public.ab_grades WHERE sort_order = 9), 'continues',
   '19700000-0000-4000-8000-0000000005a0', '19700000-0000-4000-8000-0000000005a0', '5 BASICO A'),
  ('19700000-0000-4000-8000-0000000276b0', '19700000-0000-4000-8000-0000000270a0', 919701, 2027, '6_basico', '6 BASICO B',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), 'continues',
   '19700000-0000-4000-8000-0000000006b0', '19700000-0000-4000-8000-0000000006b0', '6 BASICO B'),
  ('19700000-0000-4000-8000-0000000277a0', '19700000-0000-4000-8000-0000000270a0', 919701, 2027, '7_basico', '7 BASICO A',
   (SELECT id FROM public.ab_grades WHERE sort_order = 11), 'continues',
   '19700000-0000-4000-8000-0000000007a0', '19700000-0000-4000-8000-0000000007a0', '7 BASICO A'),
  ('19700000-0000-4000-8000-0000000271c0', '19700000-0000-4000-8000-0000000270a0', 919701, 2027, '1_basico', '1 BASICO C',
   919790, 'opens', NULL, NULL, NULL),
  ('19700000-0000-4000-8000-0000000275f0', '19700000-0000-4000-8000-0000000270b0', 919702, 2027, '5_basico', '5 BASICO A',
   919790, 'opens', NULL, NULL, NULL),
  ('19700000-0000-4000-8000-0000000271e0', '19700000-0000-4000-8000-0000000270c0', 919703, 2027, '1_basico', '1 BASICO A',
   919790, 'opens', NULL, NULL, NULL);
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT sy::uuid, s, 2027, cy::uuid, area, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('19700000-0000-4000-8000-0000000270a0', 919701, '19700000-0000-4000-8000-0000000275a0', NULL, 'marta', 'Marta Ríos'),
  ('19700000-0000-4000-8000-0000000270a0', 919701, '19700000-0000-4000-8000-0000000276b0', NULL, 'elena', 'Elena Paz'),
  ('19700000-0000-4000-8000-0000000270a0', 919701, '19700000-0000-4000-8000-0000000277a0', NULL, 'pablo', 'Pablo Rey'),
  ('19700000-0000-4000-8000-0000000270a0', 919701, '19700000-0000-4000-8000-0000000271c0', NULL, 'diego', 'Diego Lara'),
  ('19700000-0000-4000-8000-0000000270a0', 919701, NULL, 'liderazgo', 'ana', 'Ana Fuentes'),
  ('19700000-0000-4000-8000-0000000270b0', 919702, '19700000-0000-4000-8000-0000000275f0', NULL, 'hugo', 'Hugo Sáez'),
  ('19700000-0000-4000-8000-0000000270c0', 919703, '19700000-0000-4000-8000-0000000271e0', NULL, 'carl', 'Carlos Peña'))
  v(sy, s, cy, area, p, n);

INSERT INTO k VALUES
  ('yA', '19700000-0000-4000-8000-0000000270a0'),
  ('5A27', '19700000-0000-4000-8000-0000000275a0'), ('6B27', '19700000-0000-4000-8000-0000000276b0'),
  ('7A27', '19700000-0000-4000-8000-0000000277a0'), ('1C27', '19700000-0000-4000-8000-0000000271c0'),
  ('u1', '19700000-0000-4000-8000-000000000a01'), ('u2', '19700000-0000-4000-8000-000000000a02'),
  ('u3', '19700000-0000-4000-8000-000000000a03'), ('u4', '19700000-0000-4000-8000-000000000a04'),
  ('u5', '19700000-0000-4000-8000-000000000a05'), ('u6', '19700000-0000-4000-8000-000000000a06'),
  ('u7', '19700000-0000-4000-8000-000000000a07'), ('u8', '19700000-0000-4000-8000-000000000a08'),
  ('u9', '19700000-0000-4000-8000-000000000a09');

-- ---------------------------------------------------------------------------
-- 1. S26: the sweep catches up, exactly once (18)
-- ---------------------------------------------------------------------------
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno WHERE school_id IN (919701, 919702, 919703)),
  'confirmed during release 1: no diseño yet');
SELECT pg_temp.as_user('marta');
SELECT ok(public.diseno_home() = '{"mis_cursos": [], "mi_informe": []}'::jsonb AND NOT public.diseno_home_has_anything(),
  'Marta''s home is empty until her diseño opens');
SELECT pg_temp.as_service();
SELECT is(public.diseno_sweep(2), 2, 'S26: the sweep does at most the batch it is given');
SELECT is(public.diseno_sweep(10), 4, '... the next call continues where it stopped (school B is off: skipped)');
SELECT is(public.diseno_sweep(10), 0, '... and then has nothing left');
SELECT pg_temp.as_user('nora');
SELECT throws_ok('SELECT public.diseno_sweep(10)', '42501', NULL, 'a signed-in person, admins included, cannot run the sweep');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'd5', id FROM public.diseno WHERE course_year_id = pg_temp.k('5A27');
INSERT INTO k SELECT 'd6B', id FROM public.diseno WHERE course_year_id = pg_temp.k('6B27');
INSERT INTO k SELECT 'd7', id FROM public.diseno WHERE course_year_id = pg_temp.k('7A27');
INSERT INTO k SELECT 'd1C', id FROM public.diseno WHERE course_year_id = pg_temp.k('1C27');
INSERT INTO k SELECT 'dLid', id FROM public.diseno WHERE school_id = 919701 AND area = 'liderazgo';
INSERT INTO k SELECT 'dC', id FROM public.diseno WHERE school_id = 919703;
SELECT ok(ARRAY(SELECT subject_label || ':' || subject_kind || ':' || opened_by_step FROM public.diseno
                 WHERE school_id = 919701 ORDER BY 1)
            = ARRAY(SELECT x FROM unnest(ARRAY['1 BASICO C:course:job', '5 BASICO A:course:job', '6 BASICO B:course:job',
                                               '7 BASICO A:course:job', 'Liderazgo:via:job']) x ORDER BY 1)
          AND (SELECT count(*) = 1 FROM public.diseno WHERE school_id = 919703)
          AND NOT EXISTS (SELECT 1 FROM public.diseno WHERE school_id = 919702),
  'one diseño per effective subject of the switched-on schools, none in school B');
SELECT ok((SELECT template_snapshot_id = '19700000-0000-4000-8000-0000000000f1' AND basis = 'registro'
             FROM public.diseno_ruta_basis WHERE diseno_id = pg_temp.k('d5') AND area = 'personalizacion')
          AND (SELECT template_snapshot_id = '19700000-0000-4000-8000-0000000000f3' AND basis = 'published'
                 FROM public.diseno_ruta_basis WHERE diseno_id = pg_temp.k('d1C') AND area = 'aprendizaje'),
  'the ruta basis is fixed at opening: the 2026 registro of the 5 BASICO A; the published rubric of the grade for the new 1 BASICO C');
SELECT is(ARRAY(SELECT format('%s:%s:%s:%s', i.p, n.channel, n.entitlement,
                              (n.entitlement_ref = CASE WHEN n.entitlement = 'a_cargo' THEN pg_temp.k('d5')::text ELSE '919701' END)::text)
                  FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                 WHERE n.event_type = 'diseno_sin_legado' AND n.event_no = 2
                   AND n.occurrence IN ('nolegado:' || pg_temp.k('d5')::text,
                                        'nolegado:' || pg_temp.k('d5')::text || ':' || pg_temp.uid('marta')::text)
                 ORDER BY i.p),
  ARRAY['marta:notice_email:a_cargo:true', 'nora:notice:fne_loader:true', 'sofia:notice:fne_loader:true'],
  'S26: no legado yet, ONE event 2 each: Marta (notice and email), the admin and the assigned consultor (notice)');
SELECT is(pg_temp.told('diseno_sin_legado', 'nolegado:' || pg_temp.k('dC')::text)
            || pg_temp.told('diseno_sin_legado', 'nolegado:' || pg_temp.k('dC')::text || ':' || pg_temp.uid('carl')::text),
  ARRAY['nora', 'carl'], 'school C: Carlos and the admin (no consultor is assigned)');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 919702)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_delivery),
  'nothing for school B; no delivery without an informe');
CREATE TEMP TABLE c1 AS
  SELECT (SELECT count(*) FROM public.diseno) AS d, pg_temp.ev12(919701) AS a, pg_temp.ev12(919703) AS c;
SELECT public.diseno_on_ground_change(919701, 2027::smallint, NULL, NULL, 'confirmation');
SELECT public.diseno_on_ground_change(919701, NULL, NULL, NULL, 'switch');
SELECT public.diseno_on_ground_change(919701, 2027::smallint, pg_temp.k('5A27'), NULL, 'assignment');
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919701;
UPDATE public.diseno_school_switch SET enabled = true WHERE school_id = 919701;
CREATE TEMP TABLE w1 AS SELECT public.diseno_sweep(10) AS n;
SELECT ok((SELECT n FROM w1) = 0
          AND (SELECT count(*) FROM public.diseno) = (SELECT d FROM c1)
          AND pg_temp.ev12(919701) = (SELECT a FROM c1) AND pg_temp.ev12(919703) = (SELECT c FROM c1),
  'S26: the step again from the confirmation, the switch, an assignment, switching off and on, and the sweep: nothing new');
SELECT throws_ok(format($q$INSERT INTO public.diseno (school_id, year, subject_kind, course_year_id, subject_label, opened_by_step)
                           VALUES (919701, 2027, 'course', %L, 'Otro', 'job')$q$, pg_temp.k('5A27')),
  '23505', NULL, 'a second diseño of a course cannot exist, not even for the owner');
SELECT throws_ok($$INSERT INTO public.diseno (school_id, year, subject_kind, area, subject_label, opened_by_step)
                   VALUES (919701, 2027, 'via', 'liderazgo', 'Otro', 'job')$$,
  '23505', 'duplicate key value violates unique constraint "diseno_via_once"',
  'nor a second diseño of a school vía and year (refused by the vía key)');
SELECT ok((SELECT count(*) = 2 AND bool_and(school_id = 919701 AND year = 2027 AND area IS NULL)
             FROM public.diseno WHERE id IN (pg_temp.k('d5'), pg_temp.k('d6B'))),
  'two course diseños (no vía) of school A and 2027 stand side by side under the vía key');
SELECT throws_ok(format($q$INSERT INTO public.diseno_ruta_basis (diseno_id, school_id, area, template_snapshot_id, basis)
                           VALUES (%L, 919701, 'personalizacion', gen_random_uuid(), 'published')$q$, pg_temp.k('d5')),
  '23505', NULL, 'nor a second basis of a vía of a diseño');
SELECT throws_ok(format('DELETE FROM public.diseno WHERE id = %L', pg_temp.k('d5')),
  '55000', 'identity_delete', 'owner: a diseño is not deleted while its school exists');
SELECT throws_ok(format('UPDATE public.diseno SET course_year_id = %L WHERE id = %L', pg_temp.k('6B27'), pg_temp.k('d5')),
  '55000', 'identity_frozen', 'owner: a diseño''s subject never changes');

-- ---------------------------------------------------------------------------
-- 2. Loading after the assignment delivers at once, once (11)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_service();
SELECT pg_temp.reg('u1', 919701, 'nora'), pg_temp.reg('u2', 919701, 'nora'), pg_temp.reg('u3', 919701, 'nora'),
       pg_temp.reg('u4', 919701, 'nora'), pg_temp.reg('u7', 919701, 'sofia');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'S3: Nora loads the 5 BASICO A of 2026')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19700000-0000-4000-8000-0000000005a0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'I5', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-0000000005a0';
INSERT INTO k SELECT 'V51', id FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I5') AND version_no = 1;
INSERT INTO k SELECT 'del5', id FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('d5');
SELECT ok((SELECT count(*) = 1 AND bool_and(informe_id = pg_temp.k('I5') AND person_id = pg_temp.uid('marta')
                                            AND person_key = pg_temp.uid('marta') AND person_name = 'Marta Ríos'
                                            AND step = 'informe')
             FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('d5')),
  'S26: the loading delivers the legado to Marta at once');
SELECT ok(pg_temp.told('diseno_legado_entregado', 'delivery:' || pg_temp.k('del5')::text) = ARRAY['marta', 'tomas']
          AND (SELECT n.channel = 'notice_email' AND n.entitlement = 'a_cargo' AND n.entitlement_ref = pg_temp.k('d5')::text
                      AND n.event_no = 1 AND n.payload -> 'from_names' = '["Tomás Vera"]'::jsonb
                      AND n.payload ->> 'subject_label' = '5 BASICO A'
                      AND NOT (n.payload ?| ARRAY['level', 'nivel', 'score'])
                 FROM pg_temp.nrow('diseno_legado_entregado', 'marta', 'delivery:' || pg_temp.k('del5')::text) n)
          AND (SELECT n.channel = 'notice_email' AND n.entitlement = 'informe_person' AND n.entitlement_ref = pg_temp.k('I5')::text
                      AND n.payload ->> 'to_name' = 'Marta Ríos' AND NOT (n.payload ?| ARRAY['level', 'nivel', 'score'])
                 FROM pg_temp.nrow('diseno_legado_entregado', 'tomas', 'delivery:' || pg_temp.k('del5')::text) n),
  'S4: event 1 to Marta naming Tomás, and to Tomás naming Marta; no level');
SELECT pg_temp.as_user('sofia');
SELECT ok((r ->> 'version_no')::int = 1, 'S19a: Sofía loads the 6 BASICO B')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u7', 'key', '19700000-0000-4000-8000-0000000006b0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'I6B', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-0000000006b0';
INSERT INTO k SELECT 'V6B', id FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I6B');
INSERT INTO k SELECT 'del6', id FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('d6B');
SELECT ok(pg_temp.k('del6') IS NOT NULL
          AND pg_temp.told('diseno_legado_entregado', 'delivery:' || pg_temp.k('del6')::text) = ARRAY['elena']
          AND (pg_temp.nrow('diseno_legado_entregado', 'elena', 'delivery:' || pg_temp.k('del6')::text)).entitlement = 'a_cargo',
  'S25: Elena, who keeps the 6 BASICO B, gets her legado as the person a cargo, and is not told she delivered to herself');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'Nora loads the vía Liderazgo of 2026')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u3', 'kind', 'via', 'area', 'liderazgo')) AS r) x;
SELECT ok((r ->> 'version_no')::int = 1, 'Nora loads the 7 BASICO A of 2026')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u4', 'key', '19700000-0000-4000-8000-0000000007a0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'IV', id FROM public.diseno_informe WHERE school_id = 919701 AND area = 'liderazgo';
INSERT INTO k SELECT 'I7', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-0000000007a0';
SELECT ok((SELECT person_key = pg_temp.uid('ana') AND informe_id = pg_temp.k('IV')
             FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('dLid'))
          AND (SELECT person_key = pg_temp.uid('pablo') AND informe_id = pg_temp.k('I7')
                 FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('d7'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('d1C')),
  'the vía''s legado reaches Ana, the 7 BASICO A''s reaches Pablo; the new 1 BASICO C has none');
CREATE TEMP TABLE c2 AS SELECT (SELECT count(*) FROM public.diseno_delivery) AS dl, pg_temp.ev12(919701) AS a;
SELECT public.diseno_on_ground_change(919701, 2027::smallint, NULL, NULL, 'confirmation');
SELECT public.diseno_on_informe_loaded(pg_temp.k('I5'));
CREATE TEMP TABLE w2 AS SELECT public.diseno_sweep(10) AS n;
SELECT ok((SELECT n FROM w2) = 0
          AND (SELECT count(*) FROM public.diseno_delivery) = (SELECT dl FROM c2) AND (SELECT dl FROM c2) = 4
          AND pg_temp.ev12(919701) = (SELECT a FROM c2),
  'S26: the step again after the loading (confirmation, loading, sweep): no second delivery, no second notice');
SELECT throws_ok(format($q$INSERT INTO public.diseno_delivery (diseno_id, informe_id, school_id, person_id, person_key, person_name, step)
                           VALUES (%L, %L, 919701, %L, %L, 'Otra', 'job')$q$,
                        pg_temp.k('d5'), pg_temp.k('I5'), pg_temp.uid('marta'), pg_temp.uid('marta')),
  '23505', NULL, 'a second delivery of the same informe to the same person cannot exist');
SELECT throws_ok(format('UPDATE public.diseno_delivery SET person_key = %L WHERE id = %L', pg_temp.uid('elena'), pg_temp.k('del5')),
  '55000', 'identity_frozen', 'owner: a delivery''s person never changes');

-- ---------------------------------------------------------------------------
-- 3. The readers, per person (18)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('marta');
SELECT is(ARRAY(SELECT format('%s:%s:%s:%s', x ->> 'subject_label', x ->> 'year', x ->> 'legado_entregado',
                              ((x ->> 'diseno_id') = pg_temp.k('d5')::text)::text)
                  FROM jsonb_array_elements(public.diseno_home() -> 'mis_cursos') x)
            || ARRAY[jsonb_array_length(public.diseno_home() -> 'mi_informe')::text],
  ARRAY['5 BASICO A:2027:true:true', '0'], 'S5a: Marta''s home: her 5 BASICO A with its legado; no informe of hers');
SELECT ok(public.diseno_home_has_anything()
          AND (public.diseno_page(pg_temp.k('d5')) -> 'legado' ->> 'version_id') = pg_temp.k('V51')::text
          AND public.diseno_page(pg_temp.k('d5')) -> 'legado' -> 'informe_persons' = '["Tomás Vera"]'::jsonb
          AND public.diseno_page(pg_temp.k('d5')) ->> 'a_cargo_name' = 'Marta Ríos'
          AND ARRAY(SELECT jsonb_object_keys(public.diseno_page(pg_temp.k('d5')) -> 'legado') ORDER BY 1)
              = ARRAY(SELECT x FROM unnest(ARRAY['authors', 'covers_whole_course', 'delivered_at', 'informe_id',
                                                 'informe_persons', 'informe_subject_label', 'informe_year', 'title',
                                                 'version_id', 'version_no', 'via_labels', 'vias', 'written_on']) x ORDER BY 1),
  'S5a: her course page shows the legado «Lo deja Tomás Vera», and nothing but its listed fields');
SELECT ok(public.diseno_page(pg_temp.k('d6B')) IS NULL AND public.diseno_page(pg_temp.k('d1C')) IS NULL
          AND public.diseno_page(gen_random_uuid()) IS NULL,
  'another course''s page, and one that does not exist, answer the same NULL');
SELECT is(pg_temp.seen(919701), ARRAY[1, 1, 1, 1, 0],
  'Marta reads her diseño, its delivery, its course of the year and her assignment; not the school year');
SELECT ok(public.diseno_can_read_informe(pg_temp.k('I5')) AND public.diseno_can_read_informe_version(pg_temp.k('V51'))
          AND NOT public.diseno_can_read_informe(pg_temp.k('I6B')),
  'Marta reads the informe delivered to her course, not another');
SELECT pg_temp.as_user('tomas');
SELECT is(ARRAY[jsonb_array_length(public.diseno_home() -> 'mis_cursos')::text]
            || ARRAY(SELECT format('%s:%s:%s', x ->> 'subject_label', x ->> 'year', ((x ->> 'version_id') = pg_temp.k('V51')::text)::text)
                       FROM jsonb_array_elements(public.diseno_home() -> 'mi_informe') x),
  ARRAY['0', '5 BASICO A:2026:true'], 'S25: Tomás, with no 2027 course, has «Mi informe 2026» with the 5 BASICO A');
SELECT ok(public.diseno_home_has_anything() AND public.diseno_page(pg_temp.k('d5')) IS NULL
          AND pg_temp.seen(919701) = ARRAY[0, 0, 0, 0, 0],
  'S25: the menu entry shows for him, but he cannot open the diseño of the 5 BASICO A');
SELECT pg_temp.as_user('elena');
SELECT ok((public.diseno_home() -> 'mis_cursos' -> 0 ->> 'subject_label') = '6 BASICO B'
          AND (public.diseno_home() -> 'mis_cursos' -> 0 ->> 'legado_entregado')::boolean
          AND (public.diseno_home() -> 'mi_informe' -> 0 ->> 'version_id') = pg_temp.k('V6B')::text
          AND (public.diseno_page(pg_temp.k('d6B')) -> 'legado' ->> 'version_id') = pg_temp.k('V6B')::text
          AND public.diseno_page(pg_temp.k('d6B')) -> 'legado' -> 'informe_persons' = '[]'::jsonb,
  'S25: Elena sees the same PDF in «Mi informe 2026» and in the legado of her 6 BASICO B (no «Lo deja» herself)');
SELECT pg_temp.as_user('diego');
SELECT ok((public.diseno_home() -> 'mis_cursos' -> 0 ->> 'subject_label') = '1 BASICO C'
          AND NOT (public.diseno_home() -> 'mis_cursos' -> 0 ->> 'legado_entregado')::boolean
          AND public.diseno_page(pg_temp.k('d1C')) ->> 'a_cargo_name' = 'Diego Lara'
          AND public.diseno_page(pg_temp.k('d1C')) -> 'legado' = 'null'::jsonb,
  'S6a: Diego''s 1 BASICO C: «Este curso aún no tiene legado»');
SELECT ok(public.diseno_page(pg_temp.k('d5')) IS NULL AND pg_temp.seen(919701) = ARRAY[1, 0, 1, 1, 0]
          AND NOT public.diseno_can_read_informe(pg_temp.k('I5')),
  'S11a: Diego finds neither the diseño of the 5 BASICO A nor its informe');
SELECT pg_temp.as_user('hugo');
SELECT ok(public.diseno_home() = '{"mis_cursos": [], "mi_informe": []}'::jsonb AND NOT public.diseno_home_has_anything()
          AND public.diseno_page(pg_temp.k('d5')) IS NULL AND pg_temp.seen(919701) = ARRAY[0, 0, 0, 0, 0],
  'S11a: Hugo (school B) reaches nothing of school A');
SELECT pg_temp.as_user('mario');
SELECT ok(public.diseno_page(pg_temp.k('d5')) IS NULL AND public.diseno_legados_school(919701) IS NULL
          AND public.diseno_legados_school(919702) IS NULL
          AND public.diseno_contexto_legados(919701, 2027::smallint) IS NULL,
  'S19a: Mario reaches nothing of school A, and «Legados» of his switched-off school B answers the same NULL');
SELECT pg_temp.as_user('ana');
SELECT is(ARRAY(SELECT format('%s:%s:%s', x ->> 'course_name', x ->> 'legado_cargado', x -> 'entregado_a')
                  FROM jsonb_array_elements(public.diseno_contexto_legados(919701, 2027::smallint)) WITH ORDINALITY t(x, n)
                 ORDER BY n),
  ARRAY['1 BASICO C:false:[]', '5 BASICO A:true:["Marta Ríos"]', '6 BASICO B:true:["Elena Paz"]',
        '7 BASICO A:true:["Pablo Rey"]'],
  'the Contexto Transversal 2027 shows per course whether its legado is loaded and to whom it went');
SELECT ok(public.diseno_legados_school(919701) IS NULL AND public.diseno_page(pg_temp.k('d5')) IS NOT NULL,
  'Ana (equipo directivo) reads the diseño, but «Legados» is for those who load');
SELECT pg_temp.as_user('sofia');
SELECT is(ARRAY(SELECT format('%s:%s:%s:%s:%s', x ->> 'subject_kind', x ->> 'subject_label', x ->> 'state', x ->> 'loadable',
                              x -> 'delivered_to')
                  FROM jsonb_array_elements(public.diseno_legados_school(919701) -> 'subjects') WITH ORDINALITY t(x, n)
                 ORDER BY n),
  ARRAY['course:1 BASICO C:sin_legado:false:[]', 'course:5 BASICO A:entregado:true:["Marta Ríos"]',
        'course:6 BASICO A:sin_legado:true:[]', 'course:6 BASICO B:entregado:true:["Elena Paz"]', 'course:7 BASICO A:entregado:true:["Pablo Rey"]',
        'via:Liderazgo:entregado:true:["Ana Fuentes"]', 'via:Propósito:sin_legado:true:[]'],
  'S19a/S6a: «Legados» of school A for Sofía: every 2026 course and school vía with its state, and the new 1 BASICO C');
SELECT ok(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.diseno_legados_school(919701) -> 'subjects') x
                       WHERE x -> 'earlier' <> 'null'::jsonb)
          AND position('object' IN public.diseno_legados_school(919701)::text) = 0
          AND position('upload' IN public.diseno_legados_school(919701)::text) = 0
          AND position('919701/' IN public.diseno_legados_school(919701)::text) = 0,
  'a consultor gets no earlier versions; no object name or upload anywhere');
SELECT is(pg_temp.seen(919701), ARRAY[5, 4, 4, 5, 1], 'Sofía (consultor of A) reads every diseño and delivery of school A');
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT public.diseno_home()', '42501', NULL, 'a visitor calls nothing');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 4. S3b: version 2 tells the legado readers (5)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 2, 'S3b: Nora loads version 2 of the 5 BASICO A')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u2', 'key', '19700000-0000-4000-8000-0000000005a0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'V52', id FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I5') AND version_no = 2;
SELECT ok(pg_temp.told('diseno_informe_version', 'informe:' || pg_temp.k('I5')::text || ':v2')
            = ARRAY['ana', 'marta', 'pablo', 'sofia', 'tomas']
          AND (SELECT n.channel = 'notice_email' AND n.entitlement = 'a_cargo' AND n.entitlement_ref = pg_temp.k('d5')::text
                 FROM pg_temp.nrow('diseno_informe_version', 'marta', 'informe:' || pg_temp.k('I5')::text || ':v2') n)
          AND (SELECT n.channel = 'notice' AND n.entitlement = 'legado_reader' AND n.entitlement_ref = pg_temp.k('d5')::text
                 FROM pg_temp.nrow('diseno_informe_version', 'sofia', 'informe:' || pg_temp.k('I5')::text || ':v2') n)
          AND (SELECT n.channel = 'notice_email' AND n.entitlement = 'informe_person'
                 FROM pg_temp.nrow('diseno_informe_version', 'tomas', 'informe:' || pg_temp.k('I5')::text || ':v2') n),
  'S3b: event 3 to Marta (notice and email), the overseers (notice) and Tomás; not to Nora, who loaded it');
SELECT ok((SELECT count(*) = 4 FROM public.diseno_delivery) AND pg_temp.ev12(919701) = (SELECT a FROM c2),
  'a new version is not a new delivery');
SELECT pg_temp.as_user('nora');
SELECT ok((SELECT (x -> 'current' ->> 'version_no')::int = 2
                  AND ARRAY(SELECT (e ->> 'version_no')::int FROM jsonb_array_elements(x -> 'earlier') e) = ARRAY[1]
             FROM jsonb_array_elements(public.diseno_legados_school(919701) -> 'subjects') x
            WHERE x ->> 'subject_label' = '5 BASICO A'),
  'an admin sees the current version 2 and the earlier version 1 in «Legados»');
SELECT pg_temp.as_user('marta');
SELECT is(public.diseno_page(pg_temp.k('d5')) -> 'legado' ->> 'version_id', pg_temp.k('V52')::text,
  'Marta''s legado is now version 2');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 5. The entitlement check (5)
-- ---------------------------------------------------------------------------
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_legado_entregado', 'marta', 'delivery:' || pg_temp.k('del5')::text)).id),
  'send', 'a_cargo: Marta''s event 1 is sent');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_informe_version', 'sofia', 'informe:' || pg_temp.k('I5')::text || ':v2')).id),
  'send', 'legado_reader: Sofía''s event 3 is sent');
-- Each row is written by a statement of its own; the check (a pure read)
-- runs in a later statement, which sees it.
INSERT INTO k VALUES ('n_tomas_r', pg_temp.enq(919701, 'tomas', 'legado_reader', pg_temp.k('d5')::text));
INSERT INTO k VALUES ('n_tomas_c', pg_temp.enq(919701, 'tomas', 'a_cargo', pg_temp.k('d5')::text));
INSERT INTO k VALUES ('n_ana_z', pg_temp.enq(919701, 'ana', 'zz_unknown', '919701'));
SELECT is(public.diseno_notice_check(pg_temp.k('n_tomas_r')),
  'lost:legado_reader', 'legado_reader: lost for Tomás, who does not read the diseño');
SELECT is(public.diseno_notice_check(pg_temp.k('n_tomas_c')),
  'lost:a_cargo', 'a_cargo: lost for anyone but the person a cargo now');
SELECT is(public.diseno_notice_check(pg_temp.k('n_ana_z')),
  'lost:unknown_kind', 'an unknown entitlement is still lost:unknown_kind');

-- ---------------------------------------------------------------------------
-- 6. S28: Marta and Tomás lose their role at school A (5)
-- ---------------------------------------------------------------------------
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('marta') AND school_id = 919701;
SELECT pg_temp.as_user('marta');
SELECT ok(public.diseno_page(pg_temp.k('d5')) IS NULL
          AND public.diseno_home() = '{"mis_cursos": [], "mi_informe": []}'::jsonb
          AND NOT public.diseno_home_has_anything()
          AND NOT public.diseno_can_read_informe(pg_temp.k('I5'))
          AND pg_temp.seen(919701) = ARRAY[0, 0, 0, 0, 0],
  'S28: at once Marta reads no legado, no informe and no diseño of the school');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_legado_entregado', 'marta', 'delivery:' || pg_temp.k('del5')::text)).id),
  'defer:no_tie', '... her unsent notice waits');
SELECT ok(public.diseno_ensure_diseno(919701, 2027::smallint, pg_temp.k('5A27'), NULL, 'job') IS NULL,
  '... and the step does nothing for a person a cargo with no tie');
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('tomas') AND school_id = 919701;
SELECT pg_temp.as_user('tomas');
SELECT ok(public.diseno_home() -> 'mi_informe' = '[]'::jsonb AND NOT public.diseno_can_read_informe(pg_temp.k('I5'))
          AND NOT public.diseno_home_has_anything(),
  'S28: at once Tomás reads no informe of the school');
SELECT pg_temp.reset_auth();
UPDATE public.user_roles SET is_active = true WHERE user_id = pg_temp.uid('marta') AND school_id = 919701;
SELECT pg_temp.as_user('marta');
SELECT ok(public.diseno_page(pg_temp.k('d5')) IS NOT NULL, 'Marta''s role returns: she reads her diseño again');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 7. A change of person inside the year (7)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yA'), pg_temp.k('5A27'), pg_temp.uid('lucia')),
  'Ana gives the 5 BASICO A to Lucía in the confirmed year');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'delL', id FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('d5') AND person_key = pg_temp.uid('lucia');
SELECT ok((SELECT step = 'assignment' AND informe_id = pg_temp.k('I5') FROM public.diseno_delivery WHERE id = pg_temp.k('delL'))
          AND pg_temp.told('diseno_legado_entregado', 'delivery:' || pg_temp.k('delL')::text) = ARRAY['lucia', 'tomas']
          AND (SELECT count(*) = 1 FROM public.diseno WHERE course_year_id = pg_temp.k('5A27')),
  'the act delivers the legado to Lucía at once (event 1 to her and to Tomás); still one diseño');
SELECT pg_temp.as_user('marta');
SELECT ok(public.diseno_page(pg_temp.k('d5')) IS NULL AND public.diseno_home() -> 'mis_cursos' = '[]'::jsonb
          AND pg_temp.seen(919701) = ARRAY[0, 0, 0, 1, 0],
  'Marta no longer reads the diseño; she still sees her own (ended) assignment');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_legado_entregado', 'marta', 'delivery:' || pg_temp.k('del5')::text)).id),
  'lost:a_cargo', 'Marta''s unsent event 1 is lost: she is no longer a cargo');
UPDATE public.diseno_assignment SET is_active = false, ended_at = now(), end_reason = 'replaced'
 WHERE course_year_id = pg_temp.k('6B27') AND is_active;
INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, person_id, person_key, person_name)
VALUES (pg_temp.k('yA'), 919701, 2027, pg_temp.k('6B27'), pg_temp.uid('rosa'), pg_temp.uid('rosa'), 'Rosa Díaz');
SELECT is(public.diseno_sweep(10), 1,
  'a change of person written with no step: the sweep finds the missing delivery although Elena received the informe');
SELECT ok((SELECT step = 'job' AND informe_id = pg_temp.k('I6B') FROM public.diseno_delivery
            WHERE diseno_id = pg_temp.k('d6B') AND person_key = pg_temp.uid('rosa'))
          AND pg_temp.told('diseno_legado_entregado', 'delivery:' || (SELECT id::text FROM public.diseno_delivery
                                                                       WHERE diseno_id = pg_temp.k('d6B')
                                                                         AND person_key = pg_temp.uid('rosa')))
              = ARRAY['elena', 'rosa'],
  '... event 1 to Rosa, and to Elena as the person of the informe');
SELECT is(public.diseno_sweep(10), 0, '... once');

-- ---------------------------------------------------------------------------
-- 8. School A switched off, then on; school B (6)
-- ---------------------------------------------------------------------------
INSERT INTO public.diseno_course_year (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
VALUES ('19700000-0000-4000-8000-0000000271d0', pg_temp.k('yA'), 919701, 2027, '1_basico', '1 BASICO D', 919790, 'opens');
INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, person_id, person_key, person_name)
VALUES (pg_temp.k('yA'), 919701, 2027, '19700000-0000-4000-8000-0000000271d0', pg_temp.uid('diego'), pg_temp.uid('diego'),
        'Diego Lara');
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919701;
SELECT is(public.diseno_sweep(10), 0, 'school A off: the sweep skips it');
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_page(pg_temp.k('d5')) IS NULL AND public.diseno_legados_school(919701) IS NULL
          AND public.diseno_contexto_legados(919701, 2027::smallint) IS NULL
          AND NOT public.diseno_can_read_legado(pg_temp.k('d5')) AND pg_temp.seen(919701) = ARRAY[0, 0, 0, 0, 0],
  'school A off: Nora reads nothing of it');
SELECT pg_temp.as_user('elena');
SELECT ok(public.diseno_home() = '{"mis_cursos": [], "mi_informe": []}'::jsonb AND NOT public.diseno_home_has_anything(),
  'school A off: Elena''s home is empty');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_legado_entregado', 'lucia', 'delivery:' || pg_temp.k('delL')::text)).id),
  'defer:off', 'school A off: Lucía''s unsent notice waits');
UPDATE public.diseno_school_switch SET enabled = true WHERE school_id = 919701;
SELECT ok((SELECT opened_by_step = 'switch' FROM public.diseno WHERE course_year_id = '19700000-0000-4000-8000-0000000271d0')
          AND public.diseno_sweep(10) = 0,
  'S26: switched on again, the switch''s step opens the diseño added meanwhile; the sweep then has nothing');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno WHERE school_id = 919702)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 919702),
  'school B, off all along, has no diseño and no notice');

-- ---------------------------------------------------------------------------
-- 9. Deletions that work today keep working (9)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT lives_ok($$SELECT public.save_transversal_context(919701, jsonb_build_object(
                    'total_students', 300, 'grade_levels', '["5_basico", "6_basico"]'::jsonb,
                    'courses_per_level', '{"5_basico": 1, "6_basico": 2}'::jsonb,
                    'implementation_year_2026', 2, 'period_system', 'semestral'))$$,
  'today''s save of the contexto transversal removes the 2026 7 BASICO A, whose legado was delivered');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.school_course_structure WHERE id = '19700000-0000-4000-8000-0000000007a0')
          AND public.diseno_inherited_informe_id(919701, 2027::smallint, pg_temp.k('7A27'), NULL) = pg_temp.k('I7')
          AND (SELECT legacy_course_id IS NULL FROM public.diseno_informe WHERE id = pg_temp.k('I7')),
  '... the 2027 course still inherits its informe by the kept key');
SELECT pg_temp.as_user('pablo');
SELECT is(public.diseno_page(pg_temp.k('d7')) -> 'legado' ->> 'informe_id', pg_temp.k('I7')::text,
  '... and Pablo still reads it as his legado');
SELECT pg_temp.reset_auth();
SELECT lives_ok($$DELETE FROM public.assessment_instances WHERE id = '19700000-0000-4000-8000-000000000101'$$,
  'the registro the ruta basis came from can still be deleted');
SELECT ok((SELECT template_snapshot_id = '19700000-0000-4000-8000-0000000000f1' AND basis = 'registro'
             FROM public.diseno_ruta_basis WHERE diseno_id = pg_temp.k('d5') AND area = 'personalizacion'),
  '... the basis is a copy and stays');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')), 'deleting Marta''s profile succeeds');
SELECT ok((SELECT person_id IS NULL AND person_key = pg_temp.uid('marta') AND person_name = 'Marta Ríos'
             FROM public.diseno_delivery WHERE id = pg_temp.k('del5'))
          AND (SELECT person_id IS NULL AND person_name = 'Marta Ríos' FROM public.diseno_assignment
                WHERE course_year_id = pg_temp.k('5A27') AND person_key = pg_temp.uid('marta')),
  '... her delivery and assignment keep her key and name');
SELECT pg_temp.as_user('nora');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 919703', 'an FNE admin deletes school C, which has a diseño');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno WHERE school_id = 919703)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_ruta_basis WHERE school_id = 919703)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_delivery WHERE school_id = 919703)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 919703),
  'school C''s diseño, its basis and its notices went with it');

-- ---------------------------------------------------------------------------
-- 10. School D: the setting, the acts, the answers' fields (24)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'leaver_reads_before_delivery';
SELECT pg_temp.as_service();
SELECT pg_temp.reg('u5', 919704, 'nora'), pg_temp.reg('u6', 919704, 'nora'), pg_temp.reg('u8', 919704, 'nora'),
       pg_temp.reg('u9', 919704, 'nora');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'Nora loads the 3 BASICO A of school D while «leaver reads before delivery» is off')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u5', 'key', '19700000-0000-4000-8000-0000000003d0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'ID', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-0000000003d0';
SELECT ok(ARRAY(SELECT person_name FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('ID') AND active) = ARRAY['Inés Rojas']
          AND pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('ID')::text) = '{}'::text[],
  'C1: Inés is a person of the informe but is not told of it: before a delivery she may not read it');
SELECT pg_temp.as_user('ines');
SELECT ok(NOT public.diseno_can_read_informe(pg_temp.k('ID')) AND public.diseno_home() -> 'mi_informe' = '[]'::jsonb
          AND NOT public.diseno_home_has_anything(),
  'C1: ... and she does not read it');
SELECT pg_temp.reset_auth();
DELETE FROM public.diseno_setting WHERE key = 'leaver_reads_before_delivery';
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 2, 'with the setting row missing, Nora loads version 2')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u6', 'key', '19700000-0000-4000-8000-0000000003d0')) AS r) x;
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('ID')::text) = '{}'::text[]
          AND pg_temp.told('diseno_informe_version', 'informe:' || pg_temp.k('ID')::text || ':v2') = '{}'::text[],
  'C1: a missing setting counts as off: neither event 24 nor event 3 to Inés');
INSERT INTO k SELECT 'nI', pg_temp.enq(919704, 'ines', 'informe_person', pg_temp.k('ID')::text);
SELECT is(public.diseno_notice_check(pg_temp.k('nI')), 'lost:informe_person',
  'C1: the check of an informe_person row: lost while the setting is missing');
INSERT INTO public.diseno_setting (key, value) VALUES ('leaver_reads_before_delivery', 'false'::jsonb);
SELECT is(public.diseno_notice_check(pg_temp.k('nI')), 'lost:informe_person', '... lost while it is false');
UPDATE public.diseno_setting SET value = 'true'::jsonb WHERE key = 'leaver_reads_before_delivery';
SELECT is(public.diseno_notice_check(pg_temp.k('nI')), 'send', '... sent while it is true');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 3, 'with the setting true, Nora loads version 3')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u8', 'key', '19700000-0000-4000-8000-0000000003d0')) AS r) x;
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('ID')::text) = ARRAY['ines']
          AND pg_temp.told('diseno_informe_version', 'informe:' || pg_temp.k('ID')::text || ':v3') = ARRAY['ines'],
  'C1: with the setting true, Inés is told: event 24, and event 3 of version 3');
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'leaver_reads_before_delivery';
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_prepare_year(919704, 2027::smallint) IS NOT NULL, 'C4: Nora prepares 2027 for school D');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'yD', id FROM public.diseno_school_year WHERE school_id = 919704 AND year = 2027;
INSERT INTO k SELECT '3A27', id FROM public.diseno_course_year WHERE school_year_id = pg_temp.k('yD') AND legacy_course_key = '19700000-0000-4000-8000-0000000003d0';
SELECT pg_temp.as_user('nora');
SELECT lives_ok(format('SELECT public.diseno_confirm_stage(%L, 2::smallint)', pg_temp.k('yD')), 'C4: Nora confirms stage 2');
SELECT lives_ok(format('SELECT public.diseno_assign(%L, %L, NULL, %L)', pg_temp.k('yD'), pg_temp.k('3A27'), pg_temp.uid('raul')),
  'C4: Nora gives the 3 BASICO A of 2027 to Raúl while the year is being prepared');
SELECT ok((r ->> 'version_no')::int = 4, 'C4: Nora loads version 4 before the year is confirmed')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u9', 'key', '19700000-0000-4000-8000-0000000003d0')) AS r) x;
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno WHERE school_id = 919704)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_delivery WHERE school_id = 919704)
          AND pg_temp.told('diseno_informe_version', 'informe:' || pg_temp.k('ID')::text || ':v4') = '{}'::text[]
          AND NOT public.diseno_can_read_informe_for(pg_temp.uid('ines'), pg_temp.k('ID')),
  'C4: before the confirmation the loading opens nothing and delivers nothing; Inés (setting off) is not told and does not read');
SELECT pg_temp.as_user('nora');
SELECT lives_ok(format('SELECT public.diseno_confirm_year(%L)', pg_temp.k('yD')), 'C4: Nora confirms 2027 of school D');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'dD', id FROM public.diseno WHERE course_year_id = pg_temp.k('3A27');
INSERT INTO k SELECT 'delD', id FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('dD');
SELECT ok((SELECT opened_by_step = 'confirmation' AND subject_label = '3 BASICO A' FROM public.diseno WHERE id = pg_temp.k('dD'))
          AND (SELECT count(*) = 1 AND bool_and(step = 'confirmation' AND person_key = pg_temp.uid('raul')
                                                AND informe_id = pg_temp.k('ID'))
                 FROM public.diseno_delivery WHERE diseno_id = pg_temp.k('dD')),
  'C4: the confirmation opens Raúl''s diseño and delivers the legado to him (step confirmation)');
SELECT ok(pg_temp.told('diseno_legado_entregado', 'delivery:' || pg_temp.k('delD')::text) = ARRAY['ines', 'raul']
          AND (pg_temp.nrow('diseno_legado_entregado', 'raul', 'delivery:' || pg_temp.k('delD')::text)).entitlement = 'a_cargo'
          AND (SELECT n.entitlement = 'informe_person' AND n.entitlement_ref = pg_temp.k('ID')::text
                 FROM pg_temp.nrow('diseno_legado_entregado', 'ines', 'delivery:' || pg_temp.k('delD')::text) n),
  'C4: event 1 to Raúl (a cargo) and to Inés (person of the informe)');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_legado_entregado', 'ines', 'delivery:' || pg_temp.k('delD')::text)).id),
  'send', 'C1: with the setting off, the delivery lets Inés read: her event 1 is sent');
SELECT pg_temp.as_user('ines');
SELECT ok(public.diseno_can_read_informe(pg_temp.k('ID')) AND public.diseno_home_has_anything()
          AND jsonb_array_length(public.diseno_home() -> 'mi_informe') = 1
          AND public.diseno_home() -> 'mi_informe' -> 0 ->> 'informe_id' = pg_temp.k('ID')::text,
  'C1: once delivered, Inés reads her informe although the setting is off');
SELECT pg_temp.reset_auth();
SELECT public.diseno_sweep(10);
SELECT ok((SELECT count(*) = 1 FROM public.diseno WHERE school_id = 919704)
          AND (SELECT count(*) = 1 FROM public.diseno_delivery WHERE school_id = 919704)
          AND pg_temp.ev12(919704) = 2,
  'C4: the sweep then finds nothing left in school D');
SELECT pg_temp.as_user('raul');
SELECT ok(pg_temp.keys(public.diseno_home()) = ARRAY['mi_informe', 'mis_cursos']
          AND jsonb_array_length(public.diseno_home() -> 'mis_cursos') = 1
          AND pg_temp.keys(public.diseno_home() -> 'mis_cursos' -> 0)
              = ARRAY['diseno_id', 'legado_entregado', 'school_id', 'school_name', 'subject_kind', 'subject_label', 'year']
          AND pg_temp.keys(public.diseno_page(pg_temp.k('dD')))
              = ARRAY['a_cargo_name', 'area', 'diseno_id', 'legado', 'school_id', 'school_name', 'subject_kind',
                      'subject_label', 'year']
          AND public.diseno_page(pg_temp.k('dD')) -> 'legado' ->> 'version_no' = '4'
          AND pg_temp.no_storage(public.diseno_home()::text || public.diseno_page(pg_temp.k('dD'))::text),
  'C3: Raúl''s home and page carry exactly their listed fields; no stored file, no upload');
SELECT pg_temp.as_user('ines');
SELECT ok(pg_temp.keys(public.diseno_home() -> 'mi_informe' -> 0)
            = ARRAY['authors', 'covers_whole_course', 'informe_id', 'school_id', 'school_name', 'subject_label', 'title',
                    'version_id', 'via_labels', 'written_on', 'year']
          AND public.diseno_home() -> 'mi_informe' -> 0 @> '{"covers_whole_course": true, "via_labels": []}'::jsonb
          AND pg_temp.no_storage(public.diseno_home()::text),
  'C3: an entry of «Mi informe 2026» carries exactly its listed fields; no stored file, no upload');
SELECT pg_temp.as_user('nora');
SELECT ok(pg_temp.keys(public.diseno_legados_school(919704)) = ARRAY['school_id', 'subjects', 'year']
          AND (SELECT count(*) > 0
                      AND bool_and(pg_temp.keys(x) = ARRAY['area', 'course_year_id', 'current', 'delivered_to', 'earlier',
                                                           'informe_id', 'legacy_course_key', 'loadable', 'state',
                                                           'subject_kind', 'subject_label'])
                 FROM jsonb_array_elements(public.diseno_legados_school(919704) -> 'subjects') x)
          AND (SELECT pg_temp.keys(x -> 'current') = ARRAY['authors', 'covers_whole_course', 'loaded_at', 'loaded_by_name',
                                                           'title', 'version_id', 'version_no', 'vias', 'written_on']
                      AND jsonb_array_length(x -> 'earlier') = 3
                      AND (SELECT bool_and(pg_temp.keys(e) = ARRAY['loaded_at', 'loaded_by_name', 'title', 'version_id',
                                                                   'version_no', 'withdraw_reason', 'withdrawn_at',
                                                                   'withdrawn_by_name'])
                             FROM jsonb_array_elements(x -> 'earlier') e)
                 FROM jsonb_array_elements(public.diseno_legados_school(919704) -> 'subjects') x
                WHERE x ->> 'informe_id' = pg_temp.k('ID')::text)
          AND (SELECT count(*) = 1
                      AND bool_and(pg_temp.keys(x) = ARRAY['course_name', 'course_year_id', 'disposition', 'entregado_a',
                                                           'grade_level', 'legado_cargado'])
                 FROM jsonb_array_elements(public.diseno_contexto_legados(919704, 2027::smallint)) x)
          AND pg_temp.no_storage(public.diseno_legados_school(919704)::text
                                 || public.diseno_contexto_legados(919704, 2027::smallint)::text),
  'C3: «Legados» (its subjects, current and earlier versions) and the Contexto tab carry exactly their listed fields; no stored file, no upload');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 11. School E: told once when the setting turns true (6)
-- ---------------------------------------------------------------------------
-- School E (919705, on; its switch row written before any role of it) has
-- no 2027 year, so nothing is delivered there: Eva, a cargo of its 3 BASICO
-- A in 2026, can read its informe only through the setting, which is false
-- here (section 10).
INSERT INTO public.schools (id, name) VALUES (919705, 'D27F Escuela Los Robles (pgTAP 197)') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919705, true);
INSERT INTO ids SELECT 'eva', tests.create_supabase_user('d27f_eva', 'd27f-eva@example.test');
INSERT INTO public.profiles (id, name) VALUES (pg_temp.uid('eva'), 'Eva Núñez')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
VALUES (pg_temp.uid('eva'), 'docente'::public.user_role_type, 919705, true);
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19700000-0000-4000-8000-0000000000e0', 919705, 30, ARRAY['3_basico'], '{"3_basico": 1}', NULL, 1, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19700000-0000-4000-8000-0000000003e0', 919705, '19700000-0000-4000-8000-0000000000e0', '3_basico', 919790, '3 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active, assigned_at) VALUES
  ('19700000-0000-4000-8000-0000000003e1', '19700000-0000-4000-8000-0000000003e0', pg_temp.uid('eva'), true, '2026-03-02T12:00:00Z');
INSERT INTO k VALUES ('u10', '19700000-0000-4000-8000-000000000a10');
SELECT pg_temp.as_service();
SELECT pg_temp.reg('u10', 919705, 'nora');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'B2: Nora loads the 3 BASICO A of school E while «leaver reads before delivery» is false')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u10', 'key', '19700000-0000-4000-8000-0000000003e0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'IE', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-0000000003e0';
SELECT ok(ARRAY(SELECT person_name FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('IE') AND active) = ARRAY['Eva Núñez']
          AND pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IE')::text) = '{}'::text[]
          AND NOT public.diseno_can_read_informe_for(pg_temp.uid('eva'), pg_temp.k('IE')),
  'B2: Eva is a person of the informe; she may not read it and is not told');
SELECT pg_temp.as_user('nora');
SELECT lives_ok($$SELECT public.diseno_setting_set('leaver_reads_before_delivery', 'true'::jsonb)$$,
  'B2: Nora turns «leaver reads before delivery» true (no loading, no delivery)');
SELECT pg_temp.reset_auth();
CREATE TEMP TABLE c3 AS
  SELECT count(*)::int AS before_n FROM public.diseno_notice WHERE event_type = 'diseno_informe_disponible';
SELECT pg_temp.as_service();
SELECT public.diseno_sweep(10);
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IE')::text) = ARRAY['eva']
          AND (SELECT count(*)::int FROM public.diseno_notice WHERE event_type = 'diseno_informe_disponible')
              = (SELECT before_n FROM c3) + 1
          AND (SELECT n.event_no = 24 AND n.channel = 'notice_email' AND n.entitlement = 'informe_person'
                      AND n.entitlement_ref = pg_temp.k('IE')::text AND n.reactivations = 0
                      AND n.payload = jsonb_build_object('subject_label', '3 BASICO A', 'year', 2026,
                                                         'school_name', 'D27F Escuela Los Robles (pgTAP 197)',
                                                         'path', '/diseno')
                 FROM pg_temp.nrow('diseno_informe_disponible', 'eva', 'informe:' || pg_temp.k('IE')::text) n),
  'B2: the sweep then writes ONE event 24, to Eva only, the row a loading writes');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_informe_disponible', 'eva', 'informe:' || pg_temp.k('IE')::text)).id),
  'send', 'B2: ... and it is sent, since she may read the informe now');
SELECT pg_temp.as_service();
SELECT public.diseno_sweep(10);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*)::int FROM public.diseno_notice WHERE event_type = 'diseno_informe_disponible')
            = (SELECT before_n FROM c3) + 1
          AND (SELECT count(*) = 1 FROM public.diseno_notice
                WHERE event_type = 'diseno_informe_disponible' AND recipient_id = pg_temp.uid('eva')),
  'B2: a second sweep adds nothing');

-- ---------------------------------------------------------------------------
-- 12. School F: event 24 names the informe by its kept label (7)
-- ---------------------------------------------------------------------------
-- School F (919706, on; its switch row written before any role of it) has
-- no 2027 year: Gala, a cargo of its 4 BASICO A in 2026, can read its informe
-- only through the setting. The course is renamed (as the owner) between the
-- first and the second loading; Héctor, a docente of the school, is added by
-- hand at the third.
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'leaver_reads_before_delivery';
INSERT INTO public.schools (id, name) VALUES (919706, 'D27F Colegio El Roble (pgTAP 197)') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919706, true);
INSERT INTO ids SELECT p, tests.create_supabase_user('d27f_' || p, 'd27f-' || p || '@example.test')
FROM unnest(ARRAY['gala', 'hector']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES ('gala', 'Gala Ortiz'), ('hector', 'Héctor Lagos')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), 'docente'::public.user_role_type, 919706, true FROM unnest(ARRAY['gala', 'hector']) p;
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19700000-0000-4000-8000-00000000f0f0', 919706, 30, ARRAY['4_basico'], '{"4_basico": 1}', NULL, 1, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19700000-0000-4000-8000-00000000f4a0', 919706, '19700000-0000-4000-8000-00000000f0f0', '4_basico', 919790, '4 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active, assigned_at) VALUES
  ('19700000-0000-4000-8000-00000000f4a1', '19700000-0000-4000-8000-00000000f4a0', pg_temp.uid('gala'), true, '2026-03-02T12:00:00Z');
INSERT INTO k VALUES ('u11', '19700000-0000-4000-8000-000000000a11'), ('u12', '19700000-0000-4000-8000-000000000a12'),
                     ('u13', '19700000-0000-4000-8000-000000000a13');
SELECT pg_temp.as_service();
SELECT pg_temp.reg('u11', 919706, 'nora'), pg_temp.reg('u12', 919706, 'nora'), pg_temp.reg('u13', 919706, 'nora');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'Nora loads the 4 BASICO A of school F while «leaver reads before delivery» is false')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u11', 'key', '19700000-0000-4000-8000-00000000f4a0')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'IF', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-00000000f4a0';
UPDATE public.school_course_structure SET course_name = '4 BASICO ROBLE' WHERE id = '19700000-0000-4000-8000-00000000f4a0';
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 2, 'the course renamed, Nora loads version 2 (the setting still false)')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u12', 'key', '19700000-0000-4000-8000-00000000f4a0')) AS r) x;
SELECT pg_temp.reset_auth();
SELECT ok((SELECT subject_label = '4 BASICO A' AND current_version_no = 2 FROM public.diseno_informe WHERE id = pg_temp.k('IF'))
          AND ARRAY(SELECT person_name FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('IF') AND active)
              = ARRAY['Gala Ortiz']
          AND pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IF')::text) = '{}'::text[]
          AND NOT public.diseno_can_read_informe_for(pg_temp.uid('gala'), pg_temp.k('IF')),
  'the informe keeps the label of its first loading; Gala, its person, may not read it yet and is not told');
SELECT pg_temp.as_user('nora');
SELECT lives_ok($$SELECT public.diseno_setting_set('leaver_reads_before_delivery', 'true'::jsonb)$$,
  'Nora turns «leaver reads before delivery» true');
SELECT pg_temp.as_service();
SELECT public.diseno_sweep(500);
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IF')::text) = ARRAY['gala']
          AND (pg_temp.nrow('diseno_informe_disponible', 'gala', 'informe:' || pg_temp.k('IF')::text)).payload
              = jsonb_build_object('subject_label', '4 BASICO A', 'year', 2026,
                                   'school_name', 'D27F Colegio El Roble (pgTAP 197)', 'path', '/diseno'),
  'the sweep tells Gala once, naming the informe by its kept label and not by the course''s new name');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 3, 'with the setting true, Nora loads version 3 after the rename and adds Héctor by hand')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u13', 'key', '19700000-0000-4000-8000-00000000f4a0',
                                           'persons', jsonb_build_array(jsonb_build_object(
                                             'person_id', pg_temp.uid('hector'), 'include', true,
                                             'reason', 'Codocente del curso en 2026')))) AS r) x;
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IF')::text) = ARRAY['gala', 'hector']
          AND (pg_temp.nrow('diseno_informe_disponible', 'gala', 'informe:' || pg_temp.k('IF')::text)).payload
              = jsonb_build_object('subject_label', '4 BASICO A', 'year', 2026,
                                   'school_name', 'D27F Colegio El Roble (pgTAP 197)', 'path', '/diseno')
          AND (pg_temp.nrow('diseno_informe_disponible', 'hector', 'informe:' || pg_temp.k('IF')::text)).payload
              = (pg_temp.nrow('diseno_informe_disponible', 'gala', 'informe:' || pg_temp.k('IF')::text)).payload,
  'the reload writes nothing new for Gala (already told, her row unchanged); Héctor''s event 24 from the loading carries the kept label, the same payload the sweep wrote');

-- ---------------------------------------------------------------------------
-- 13. School G: a person who loaded a version is told by the sweep too (6)
-- ---------------------------------------------------------------------------
-- School G (919707, on; its switch row written before any role of it) has
-- no 2027 year. Federico, a consultor assigned to it and also a docente
-- there, a cargo of its 2 BASICO A in 2026, loads version 1 (not told of his
-- own act); his assignment as consultor then ends, Nora loads version 2
-- while the setting is false, and only when Nora turns it true may he read
-- the informe again.
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'leaver_reads_before_delivery';
INSERT INTO public.schools (id, name) VALUES (919707, 'D27F Escuela Las Acacias (pgTAP 197)') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919707, true);
INSERT INTO ids SELECT 'fede', tests.create_supabase_user('d27f_fede', 'd27f-fede@example.test');
INSERT INTO public.profiles (id, name) VALUES (pg_temp.uid('fede'), 'Federico Araya')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active) VALUES
  (pg_temp.uid('fede'), 'docente'::public.user_role_type, 919707, true),
  (pg_temp.uid('fede'), 'consultor'::public.user_role_type, NULL, true);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('fede'), 919707, true, 'monitoring');
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19700000-0000-4000-8000-00000000f0e7', 919707, 30, ARRAY['2_basico'], '{"2_basico": 1}', NULL, 1, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19700000-0000-4000-8000-00000000f2a7', 919707, '19700000-0000-4000-8000-00000000f0e7', '2_basico', 919790, '2 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active, assigned_at) VALUES
  ('19700000-0000-4000-8000-00000000f2a8', '19700000-0000-4000-8000-00000000f2a7', pg_temp.uid('fede'), true, '2026-03-02T12:00:00Z');
INSERT INTO k VALUES ('u14', '19700000-0000-4000-8000-000000000a14'), ('u15', '19700000-0000-4000-8000-000000000a15');
SELECT pg_temp.as_service();
SELECT pg_temp.reg('u14', 919707, 'fede'), pg_temp.reg('u15', 919707, 'nora');
SELECT pg_temp.as_user('fede');
SELECT ok((r ->> 'version_no')::int = 1, 'Federico, consultor of school G, loads its 2 BASICO A, of which he is a person')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u14', 'key', '19700000-0000-4000-8000-00000000f2a7')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'IG', id FROM public.diseno_informe WHERE legacy_course_key = '19700000-0000-4000-8000-00000000f2a7';
UPDATE public.consultant_assignments SET is_active = false WHERE consultant_id = pg_temp.uid('fede') AND school_id = 919707;
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 2, 'his assignment ended, Nora loads version 2 while the setting is false')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u15', 'key', '19700000-0000-4000-8000-00000000f2a7')) AS r) x;
SELECT pg_temp.as_service();
SELECT public.diseno_sweep(500);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT loaded_by = pg_temp.uid('fede') FROM public.diseno_informe_version
            WHERE informe_id = pg_temp.k('IG') AND version_no = 1)
          AND ARRAY(SELECT person_name FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('IG') AND active)
              = ARRAY['Federico Araya']
          AND pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IG')::text) = '{}'::text[]
          AND NOT public.diseno_can_read_informe_for(pg_temp.uid('fede'), pg_temp.k('IG')),
  'Federico loaded version 1 and is the informe''s person; now he may not read it, and neither loading nor the sweep told him');
SELECT pg_temp.as_user('nora');
SELECT lives_ok($$SELECT public.diseno_setting_set('leaver_reads_before_delivery', 'true'::jsonb)$$,
  'Nora turns «leaver reads before delivery» true (no loading, no delivery)');
SELECT pg_temp.as_service();
SELECT public.diseno_sweep(500);
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_informe_disponible', 'informe:' || pg_temp.k('IG')::text) = ARRAY['fede']
          AND (SELECT n.event_no = 24 AND n.channel = 'notice_email' AND n.entitlement = 'informe_person'
                      AND n.entitlement_ref = pg_temp.k('IG')::text AND n.reactivations = 0
                      AND n.payload = jsonb_build_object('subject_label', '2 BASICO A', 'year', 2026,
                                                         'school_name', 'D27F Escuela Las Acacias (pgTAP 197)',
                                                         'path', '/diseno')
                 FROM pg_temp.nrow('diseno_informe_disponible', 'fede', 'informe:' || pg_temp.k('IG')::text) n),
  'the sweep then writes ONE event 24 to Federico, although he loaded version 1');
SELECT pg_temp.as_service();
SELECT public.diseno_sweep(500);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 AND bool_and(reactivations = 0) FROM public.diseno_notice
            WHERE event_type = 'diseno_informe_disponible' AND occurrence = 'informe:' || pg_temp.k('IG')::text),
  'a second sweep adds nothing for him');

SELECT * FROM finish();
ROLLBACK;
