-- =============================================================================
-- 196-diseno-informes.sql — Diseño 2027, release 2, part 1: migration
-- 20261212100000_diseno_informes.sql.
--
--   0. catalog: the eight tables, row security, rules, grants (the object
--      name and the upload id never readable by a browser role), triggers,
--      every reference and its deletion rule, the unique keys, the private
--      bucket and its one restrictive rule, who may execute each of the 26
--      functions, fixed search paths
--   1. what a loader reads before loading: who may load, the proposed
--      registros and people of a course and of a school vía, and NULL for
--      everyone else, a switched-off school or a subject that is not loadable
--   2. the server's upload registration (service role only)
--   3. S3 / S19a: Nora loads the 5 BASICO A of 2026 (authors, vías, sources,
--      people ticked, one unticked and one added with reasons); every refusal
--      first; the vía Liderazgo; Sofía loads the 6 BASICO B; A2: one informe
--      per subject and year, kept by the owner's own guards
--   4. S25 (rule level), S11a, S19a: who reads what; the object name, the
--      upload id, the uploads and the text are closed to every browser role
--   5. the entitlement check: school_directivo unchanged, informe_person,
--      fne_loader, an unknown kind, a switched-off school
--   6. S3b: version 2 of the ONE informe, event 3 to the people already told,
--      the earlier version for admins only; withdrawal by an admin
--   7. uploads: expiry, the job's claim, its record, the server's lookups
--   8. the bucket is closed to visitors and signed-in people even under a
--      permissive rule; other buckets are untouched
--   9. S27 (rule level): Sofía's assignment removed, she reads nothing;
--      S28: Tomás's role at school A deactivated, he reads nothing and his
--      name stays
--  10. deletions that work today keep working: a 2026 course (through
--      today's save of the contexto), a registro, people (a person of an
--      informe, a loader, the admin who withdrew a version), a school
--  11. school A switched off: nothing answers, everything stays
--
-- This file uses no 2027 rows, so it holds with the next part applied.
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(217);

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
  PERFORM tests.authenticate_as('d27e_' || p);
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
-- The server registers an upload it checked (called as the service role).
CREATE OR REPLACE FUNCTION pg_temp.reg(u text, s integer, who text, sha text DEFAULT NULL, obj text DEFAULT NULL)
RETURNS void AS $$
  SELECT public.diseno_informe_upload_register(
    pg_temp.k(u), s, pg_temp.uid(who), COALESCE(obj, s::text || '/' || pg_temp.k(u)::text || '.pdf'),
    1000, COALESCE(sha, repeat('ab', 32)), 3, 'Texto inventado de ' || u);
$$ LANGUAGE sql;
-- A loading with defaults; a names what differs.
CREATE OR REPLACE FUNCTION pg_temp.ld(a jsonb) RETURNS jsonb AS $$
  SELECT public.diseno_informe_load(
    pg_temp.k(a ->> 'u'),
    COALESCE(a ->> 'kind', 'course'),
    (a ->> 'key')::uuid,
    (a ->> 'cy')::uuid,
    a ->> 'area',
    COALESCE((a ->> 'year')::smallint, 2026::smallint),
    COALESCE(a ->> 'title', 'Informe 2026'),
    COALESCE((a ->> 'covers')::boolean, true),
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(a -> 'vias', '[]'::jsonb))),
    COALESCE(a -> 'authors', '[{"name": "Equipo FNE"}]'::jsonb),
    COALESCE((a ->> 'written')::date, DATE '2026-11-30'),
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(a -> 'srcs', '[]'::jsonb))::uuid),
    COALESCE(a -> 'persons', '[]'::jsonb));
$$ LANGUAGE sql;
-- What the signed-in person sees of informe i and version v: the informe, its
-- versions, the version's authors, the informe's people, the version's
-- sources, the informe's changes of people.
CREATE OR REPLACE FUNCTION pg_temp.seen(i uuid, v uuid) RETURNS int[] AS $$
  SELECT ARRAY[(SELECT count(*)::int FROM public.diseno_informe WHERE id = i),
               (SELECT count(*)::int FROM public.diseno_informe_version WHERE informe_id = i),
               (SELECT count(*)::int FROM public.diseno_informe_version_author WHERE version_id = v),
               (SELECT count(*)::int FROM public.diseno_informe_person WHERE informe_id = i),
               (SELECT count(*)::int FROM public.diseno_informe_source WHERE version_id = v),
               (SELECT count(*)::int FROM public.diseno_informe_person_change WHERE informe_id = i)];
$$ LANGUAGE sql;
-- A ledger row of this test (enqueued as the owner, nobody signed in).
CREATE OR REPLACE FUNCTION pg_temp.enq(s integer, who text, ent text, ref text) RETURNS uuid AS $$
  SELECT public.diseno_notice_enqueue(s, 1::smallint, 'diseno_t196', 'o:' || who || ':' || ent || ':' || ref,
                                      pg_temp.uid(who), 'notice', ent, ref, '{}'::jsonb, false);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nid(t text, who text, occ text) RETURNS uuid AS $$
  SELECT id FROM public.diseno_notice WHERE event_type = t AND recipient_id = pg_temp.uid(who) AND occurrence = occ;
$$ LANGUAGE sql;
-- A test-only step run inside a loading, right after the informe row is
-- written and locked, to show what a loading does when a concurrent change
-- lands while it waits: 'archive' makes the registro i6 no longer completed,
-- 'unassign' ends Sofía's assignment to school A. Off unless the setting asks.
CREATE OR REPLACE FUNCTION public.d27e196_during_load() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('d27e196.during_load', true) = 'archive' THEN
    UPDATE public.assessment_instances SET status = 'archived' WHERE id = '19600000-0000-4000-8000-000000000106';
  ELSIF current_setting('d27e196.during_load', true) = 'unassign' THEN
    UPDATE public.consultant_assignments SET is_active = false
     WHERE consultant_id = (SELECT id FROM pg_temp.ids WHERE p = 'sofia') AND school_id = 919601;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER d27e196_during_load AFTER INSERT ON public.diseno_informe
  FOR EACH ROW EXECUTE FUNCTION public.d27e196_during_load();
-- The keys of a JSON object, in byte order (so the expected lists below do
-- not depend on the database's collation).
CREATE OR REPLACE FUNCTION pg_temp.keys(j jsonb) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM jsonb_object_keys(j) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (919601) on, school B (919602) off,
-- school C (919603) on; the switch rows are written before any role exists.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27e_' || p, 'd27e-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'tomas', 'pia', 'rosa', 'diego', 'elena', 'sofia', 'nora', 'olga',
                  'mario', 'hugo', 'carl']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('tomas', 'Tomás Vera'), ('pia', 'Pía Soto'),
  ('rosa', 'Rosa Díaz'), ('diego', 'Diego Lara'), ('elena', 'Elena Paz'), ('sofia', 'Sofía Bravo'),
  ('nora', 'Nora Vidal'), ('olga', 'Olga Mena'), ('mario', 'Mario Gil'), ('hugo', 'Hugo Sáez'),
  ('carl', 'Carlos Peña')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (919601, 'D27E Colegio Los Aromos (pgTAP 196)'),
  (919602, 'D27E Escuela El Maitén (pgTAP 196)'),
  (919603, 'D27E Liceo Las Brisas (pgTAP 196)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919601, true), (919602, false), (919603, true);
-- A database made from structure alone has none of the rows a migration wrote. This file reads the setting
-- leaver_reads_before_delivery at its built default (true, 20261211100000), so it writes that row when it is
-- missing. On a database built from the migrations the row is there and this writes nothing.
INSERT INTO public.diseno_setting (key, value) VALUES ('leaver_reads_before_delivery', 'true'::jsonb)
ON CONFLICT (key) DO NOTHING;
-- The same holds for the private bucket diseno-informes (20261212100000), which this file reads and stores an
-- object in: it writes that row as the migration builds it when it is missing, and nothing otherwise.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('diseno-informes', 'diseno-informes', false, 20971520, ARRAY['application/pdf']::text[])
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, true FROM (VALUES
  ('ana',   'equipo_directivo', 919601), ('pablo', 'equipo_directivo', 919601),
  ('tomas', 'docente',          919601), ('pia',   'docente',          919601),
  ('rosa',  'docente',          919601), ('diego', 'docente',          919601),
  ('elena', 'docente',          919601),
  ('sofia', 'consultor',        NULL::integer), ('nora', 'admin', NULL::integer), ('olga', 'admin', NULL::integer),
  ('mario', 'consultor',        NULL::integer),
  ('hugo',  'docente',          919602), ('carl',  'docente',          919603)) v(p, r, s);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 919601, true, 'monitoring'),
  (pg_temp.uid('mario'), 919602, true, 'monitoring');

INSERT INTO public.ab_grades (id, name, sort_order) VALUES
  (919605, '1° Básico (pgTAP 196)', 5), (919609, '5° Básico (pgTAP 196)', 9),
  (919610, '6° Básico (pgTAP 196)', 10), (919611, '7° Básico (pgTAP 196)', 11)
ON CONFLICT DO NOTHING;
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (919690, 'Grade 196', 919690);

-- 2026 of school A: context and four courses (7 BASICO A has no dependency).
-- 5 BASICO A: Tomás a cargo now; Rosa an earlier docente row of 2026; Pía
-- replaced by Tomás in April 2026. 6 BASICO B: Elena. Vía Liderazgo: Ana now,
-- Pablo until March 2026. School B: Hugo in its 5 BASICO A. School C: Carlos.
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES
  ('19600000-0000-4000-8000-0000000000a0', 919601, 300, ARRAY['5_basico', '6_basico', '7_basico'],
   '{"5_basico": 1, "6_basico": 2, "7_basico": 1}', '{"5_basico": 8}', 2, 'semestral'),
  ('19600000-0000-4000-8000-0000000000b0', 919602, 100, ARRAY['5_basico'], '{"5_basico": 1}', NULL, 1, 'semestral'),
  ('19600000-0000-4000-8000-0000000000c0', 919603, 40, ARRAY['1_basico'], '{"1_basico": 1}', NULL, 1, 'trimestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19600000-0000-4000-8000-0000000005a0', 919601, '19600000-0000-4000-8000-0000000000a0', '5_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 9), '5 BASICO A'),
  ('19600000-0000-4000-8000-0000000006a0', 919601, '19600000-0000-4000-8000-0000000000a0', '6_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), '6 BASICO A'),
  ('19600000-0000-4000-8000-0000000006b0', 919601, '19600000-0000-4000-8000-0000000000a0', '6_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 10), '6 BASICO B'),
  ('19600000-0000-4000-8000-0000000007a0', 919601, '19600000-0000-4000-8000-0000000000a0', '7_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 11), '7 BASICO A'),
  ('19600000-0000-4000-8000-0000000005f0', 919602, '19600000-0000-4000-8000-0000000000b0', '5_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 9), '5 BASICO A'),
  ('19600000-0000-4000-8000-0000000001c0', 919603, '19600000-0000-4000-8000-0000000000c0', '1_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 5), '1 BASICO A');
INSERT INTO public.school_course_docente_assignments (id, course_structure_id, docente_id, is_active, assigned_at) VALUES
  ('19600000-0000-4000-8000-0000000005d0', '19600000-0000-4000-8000-0000000005a0', pg_temp.uid('tomas'), true,  '2026-04-15T12:00:00Z'),
  ('19600000-0000-4000-8000-0000000005d1', '19600000-0000-4000-8000-0000000005a0', pg_temp.uid('rosa'),  false, '2026-03-02T12:00:00Z'),
  ('19600000-0000-4000-8000-0000000006d0', '19600000-0000-4000-8000-0000000006b0', pg_temp.uid('elena'), true,  '2026-03-02T12:00:00Z'),
  ('19600000-0000-4000-8000-0000000005d9', '19600000-0000-4000-8000-0000000005f0', pg_temp.uid('hugo'),  true,  '2026-03-02T12:00:00Z'),
  ('19600000-0000-4000-8000-0000000001d0', '19600000-0000-4000-8000-0000000001c0', pg_temp.uid('carl'),  true,  '2026-03-02T12:00:00Z');
INSERT INTO public.course_docente_changes (course_structure_id, school_id, previous_docente_id, new_docente_id, changed_by, changed_at)
VALUES ('19600000-0000-4000-8000-0000000005a0', 919601, pg_temp.uid('pia'), pg_temp.uid('tomas'), pg_temp.uid('ana'),
        '2026-04-15T12:00:00Z');
INSERT INTO public.school_via_responsibles (school_id, area, user_id, assigned_by, assigned_at, is_active, replaced_at, replaced_by) VALUES
  (919601, 'liderazgo', pg_temp.uid('pablo'), pg_temp.uid('nora'), '2025-03-01T12:00:00Z', false, '2026-03-20T12:00:00Z', pg_temp.uid('nora')),
  (919601, 'liderazgo', pg_temp.uid('ana'),   pg_temp.uid('nora'), '2026-03-20T12:00:00Z', true,  NULL, NULL);

-- Registros: of the 5 BASICO A, one completed in 2026 (i1), one pending (i2),
-- one completed in 2025 (i3); of the vía Liderazgo, one completed in 2026 (i4);
-- of the 6 BASICO B, one completed in 2026 (i6).
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  ('19600000-0000-4000-8000-0000000000e1', 'personalizacion', '1.0', 'D27E Plantilla curso (pgTAP 196)', 'published', 919690),
  ('19600000-0000-4000-8000-0000000000e2', 'liderazgo',       '1.0', 'D27E Plantilla vía (pgTAP 196)',   'published', NULL);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data) VALUES
  ('19600000-0000-4000-8000-0000000000f1', '19600000-0000-4000-8000-0000000000e1', '1.0', '{"modules": []}'),
  ('19600000-0000-4000-8000-0000000000f2', '19600000-0000-4000-8000-0000000000e1', '1.1', '{"modules": []}'),
  ('19600000-0000-4000-8000-0000000000f3', '19600000-0000-4000-8000-0000000000e1', '1.2', '{"modules": []}'),
  ('19600000-0000-4000-8000-0000000000f4', '19600000-0000-4000-8000-0000000000e2', '1.0', '{"modules": []}');
INSERT INTO public.assessment_instances
  (id, template_snapshot_id, school_id, course_structure_id, transformation_year, status, assigned_at, completed_at)
VALUES
  ('19600000-0000-4000-8000-000000000101', '19600000-0000-4000-8000-0000000000f1', 919601,
   '19600000-0000-4000-8000-0000000005a0', 2, 'completed', '2026-04-01T12:00:00Z', '2026-06-01T12:00:00Z'),
  ('19600000-0000-4000-8000-000000000102', '19600000-0000-4000-8000-0000000000f2', 919601,
   '19600000-0000-4000-8000-0000000005a0', 2, 'pending', '2026-08-01T12:00:00Z', NULL),
  ('19600000-0000-4000-8000-000000000103', '19600000-0000-4000-8000-0000000000f3', 919601,
   '19600000-0000-4000-8000-0000000005a0', 2, 'completed', '2025-11-01T12:00:00Z', '2025-12-01T12:00:00Z'),
  ('19600000-0000-4000-8000-000000000104', '19600000-0000-4000-8000-0000000000f4', 919601,
   NULL, 2, 'completed', '2026-05-01T12:00:00Z', '2026-07-01T12:00:00Z'),
  ('19600000-0000-4000-8000-000000000106', '19600000-0000-4000-8000-0000000000f1', 919601,
   '19600000-0000-4000-8000-0000000006b0', 2, 'completed', '2026-05-04T12:00:00Z', '2026-06-15T12:00:00Z');
INSERT INTO public.school_via_instance_links (instance_id, school_id, area, template_id)
VALUES ('19600000-0000-4000-8000-000000000104', 919601, 'liderazgo', '19600000-0000-4000-8000-0000000000e2');

-- Upload ids the server route would choose.
INSERT INTO k VALUES
  ('u1', '19600000-0000-4000-8000-000000000a01'), ('u2', '19600000-0000-4000-8000-000000000a02'),
  ('u3', '19600000-0000-4000-8000-000000000a03'), ('u4', '19600000-0000-4000-8000-000000000a04'),
  ('u5', '19600000-0000-4000-8000-000000000a05'), ('u6', '19600000-0000-4000-8000-000000000a06'),
  ('u7', '19600000-0000-4000-8000-000000000a07'), ('u8', '19600000-0000-4000-8000-000000000a08'),
  ('u9', '19600000-0000-4000-8000-000000000a09'), ('ub', '19600000-0000-4000-8000-000000000a0b'),
  ('ux', '19600000-0000-4000-8000-000000000a0f');

-- ---------------------------------------------------------------------------
-- 0. Catalog (70)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE tb (t text PRIMARY KEY, readable boolean, table_grant boolean) ON COMMIT DROP;
INSERT INTO tb VALUES
  ('diseno_informe', true, true), ('diseno_informe_person', true, true),
  ('diseno_informe_person_change', true, true), ('diseno_informe_source', true, true),
  ('diseno_informe_text', false, false), ('diseno_informe_upload', false, false),
  ('diseno_informe_version', true, false), ('diseno_informe_version_author', true, true);
SELECT has_table('public', t, format('the table %s exists', t)) FROM tb ORDER BY t;
SELECT tests.rls_enabled('public', t) FROM tb ORDER BY t;
SELECT is(
  (SELECT array_agg(format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text) ORDER BY polname)
     FROM pg_policy WHERE polrelid = ('public.' || tb.t)::regclass),
  CASE WHEN tb.readable THEN ARRAY[tb.t || '_read:r:t:{authenticated}', 'forced_password_change_guard:*:f:{authenticated}']
       ELSE ARRAY['forced_password_change_guard:*:f:{authenticated}'] END,
  format('%s: %s and the forced-password-change guard', tb.t,
         CASE WHEN tb.readable THEN 'one SELECT rule for authenticated' ELSE 'no read rule' END))
FROM tb ORDER BY tb.t;
SELECT is(
  (SELECT coalesce(array_agg(format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                    a.privilege_type)), '{}'::text[])
     FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = ('public.' || tb.t)::regclass
      AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
  CASE WHEN tb.table_grant THEN ARRAY['authenticated:SELECT'] ELSE '{}'::text[] END,
  format('%s table grants: %s', tb.t, CASE WHEN tb.table_grant THEN 'SELECT to authenticated only' ELSE 'none' END))
FROM tb ORDER BY tb.t;
SELECT ok(NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['anon', 'service_role']) r,
                unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege(r, 'public.' || tb.t, op))
  AND NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege('authenticated', 'public.' || tb.t, op)),
  'no role writes the eight tables directly; anon and service_role hold nothing');
SELECT ok(has_column_privilege('authenticated', 'public.diseno_informe_version', 'title', 'SELECT')
          AND has_column_privilege('authenticated', 'public.diseno_informe_version', 'withdrawn_at', 'SELECT')
          AND NOT has_column_privilege('authenticated', 'public.diseno_informe_version', 'storage_object_name', 'SELECT')
          AND NOT has_column_privilege('authenticated', 'public.diseno_informe_version', 'upload_id', 'SELECT')
          AND NOT has_column_privilege('anon', 'public.diseno_informe_version', 'title', 'SELECT')
          AND NOT has_column_privilege('service_role', 'public.diseno_informe_version', 'storage_object_name', 'SELECT')
          AND NOT has_column_privilege('authenticated', 'public.diseno_informe_upload', 'object_name', 'SELECT')
          AND NOT has_column_privilege('authenticated', 'public.diseno_informe_upload', 'id', 'SELECT')
          AND NOT has_column_privilege('authenticated', 'public.diseno_informe_text', 'text', 'SELECT'),
  'versions: every column but storage_object_name and upload_id to authenticated; uploads and texts: no column to anyone');
SELECT ok(NOT has_function_privilege('authenticated', 'public.diseno_informe_object(uuid)', 'EXECUTE')
          AND NOT has_function_privilege('anon', 'public.diseno_informe_object(uuid)', 'EXECUTE')
          AND NOT has_function_privilege('authenticated', 'public.diseno_uploads_to_discard(integer)', 'EXECUTE')
          AND NOT has_function_privilege('anon', 'public.diseno_uploads_to_discard(integer)', 'EXECUTE')
          AND NOT has_function_privilege('authenticated', 'public.diseno_upload_objects_known(text[])', 'EXECUTE')
          AND NOT has_function_privilege('anon', 'public.diseno_upload_objects_known(text[])', 'EXECUTE'),
  'the three functions that answer with a storage name (the file''s place, the job''s claim, the known objects) have no EXECUTE for a browser role');
SELECT ok((SELECT p.prosrc ~ '''object_name''' FROM pg_proc p WHERE p.oid = 'public.diseno_informe_object(uuid)'::regprocedure)
          AND NOT EXISTS (
  SELECT 1 FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'diseno%'
     AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
     AND (p.prosrc ~ '''(storage_object_name|object_name|upload_id)'''
          OR EXISTS (SELECT 1 FROM unnest(p.proargnames, p.proargmodes) AS a (n, m)
                      WHERE a.m IN ('o', 'b', 't') AND a.n IN ('object_name', 'storage_object_name', 'upload_id')))),
  'no function a browser role may call answers a field or a column named for a storage name or an upload id');
SELECT has_trigger('public', 'diseno_informe', 'diseno_informe_identity', 'the identity guard is on diseno_informe');
SELECT has_trigger('public', 'diseno_informe_person', 'diseno_informe_person_identity', 'the identity guard is on diseno_informe_person');
SELECT has_trigger('public', 'diseno_informe_person_change', 'diseno_informe_person_change_append_only',
  'the history guard is on diseno_informe_person_change');
SELECT is(
  ARRAY(SELECT f FROM (
          SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)::text AS f
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
           WHERE c.contype = 'f' AND c.conrelid IN (SELECT ('public.' || t)::regclass FROM tb)) fk
         ORDER BY f COLLATE "C"),
  ARRAY(SELECT x FROM unnest(ARRAY[
          'diseno_informe.area>ab_via_assignment_rules:a', 'diseno_informe.course_year_id>diseno_course_year:c',
          'diseno_informe.created_by>profiles:n', 'diseno_informe.legacy_course_id>school_course_structure:n',
          'diseno_informe.school_id>schools:c',
          'diseno_informe_person.confirmed_by>profiles:n', 'diseno_informe_person.informe_id>diseno_informe:c',
          'diseno_informe_person.person_id>profiles:n', 'diseno_informe_person.school_id>schools:c',
          'diseno_informe_person_change.by>profiles:n', 'diseno_informe_person_change.informe_id>diseno_informe:c',
          'diseno_informe_person_change.school_id>schools:c',
          'diseno_informe_source.instance_id>assessment_instances:n',
          'diseno_informe_source.version_id>diseno_informe_version:c',
          'diseno_informe_text.version_id>diseno_informe_version:c',
          'diseno_informe_upload.school_id>schools:c', 'diseno_informe_upload.uploaded_by>profiles:n',
          'diseno_informe_version.informe_id>diseno_informe:c', 'diseno_informe_version.loaded_by>profiles:n',
          'diseno_informe_version.upload_id>diseno_informe_upload:c', 'diseno_informe_version.withdrawn_by>profiles:n',
          'diseno_informe_version_author.author_id>profiles:n',
          'diseno_informe_version_author.version_id>diseno_informe_version:c']) x ORDER BY x COLLATE "C"),
  'every reference: schools and the component''s own rows CASCADE, people, 2026 courses and registros SET NULL, the vía rule plain');
SELECT is(
  ARRAY(SELECT format('%s:%s:%s', c.conname, CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                      (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                         FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum))
          FROM pg_constraint c
         WHERE c.conrelid = 'public.diseno_informe'::regclass AND c.contype = 'u'
         ORDER BY c.conname),
  ARRAY['diseno_informe_course_key_once:immediate:year,legacy_course_key',
        'diseno_informe_course_year_once:immediate:course_year_id',
        'diseno_informe_via_once:immediate:school_id,year,area'],
  'A2: one informe per 2026 course key and year, per later course, and per school vía and year (the table''s three named unique keys, checked at once)');
SELECT ok((SELECT NOT public AND file_size_limit = 20971520 AND allowed_mime_types = ARRAY['application/pdf']::text[]
             FROM storage.buckets WHERE id = 'diseno-informes'),
  'the bucket diseno-informes exists, private, PDF only, at most 20 MB');
SELECT ok((SELECT NOT polpermissive AND polcmd = '*' AND polroles = ARRAY[0]::oid[]
                  AND pg_get_expr(polqual, polrelid) LIKE '%diseno-informes%'
                  AND pg_get_expr(polwithcheck, polrelid) LIKE '%diseno-informes%'
                  AND (SELECT count(*) FROM regexp_matches(pg_get_expr(polqual, polrelid), '''[^'']*''', 'g')) = 1
                  AND (SELECT count(*) FROM regexp_matches(pg_get_expr(polwithcheck, polrelid), '''[^'']*''', 'g')) = 1
             FROM pg_policy WHERE polrelid = 'storage.objects'::regclass AND polname = 'diseno_informes_closed'),
  'storage.objects: one RESTRICTIVE rule for every role and command that names only the bucket diseno-informes');
SELECT is(
  ARRAY(SELECT polname::text FROM pg_policy
         WHERE polrelid IN ('storage.objects'::regclass, 'storage.buckets'::regclass)
           AND (COALESCE(pg_get_expr(polqual, polrelid), '') || COALESCE(pg_get_expr(polwithcheck, polrelid), ''))
               LIKE '%diseno-informes%'
         ORDER BY 1),
  ARRAY['diseno_informes_closed'],
  'no other storage rule names the bucket (nothing opens it)');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean, definer boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_area_label(text)',                                                     false, false, false),
  ('public.diseno_is_fne_admin_for(uuid)',                                               false, false, true),
  ('public.diseno_is_fne_loader_for(uuid, integer)',                                     false, false, true),
  ('public.diseno_informe_subject_label(integer, text, uuid, text, smallint)',            false, false, true),
  ('public.diseno_informe_source_proposal(integer, text, uuid, text, smallint)',         false, false, true),
  ('public.diseno_informe_person_proposal(integer, text, uuid, text, smallint)',         false, false, true),
  ('public.diseno_can_read_informe_for(uuid, uuid)',                                     false, false, true),
  ('public.diseno_can_read_informe_version_for(uuid, uuid)',                             false, false, true),
  ('public.diseno_on_informe_loaded(uuid)',                                              false, false, true),
  ('public.diseno_notice_check(uuid)',                                                   false, false, true),
  ('public.diseno_can_read_informe(uuid)',                                               true,  false, true),
  ('public.diseno_can_read_informe_version(uuid)',                                       true,  false, true),
  ('public.diseno_can_load_informe(integer)',                                            true,  false, true),
  ('public.diseno_is_informe_loader(uuid)',                                              true,  false, true),
  ('public.diseno_can_read_informe_source(uuid)',                                        true,  false, true),
  ('public.diseno_informe_proposed_sources(integer, text, uuid, text, smallint)',        true,  false, true),
  ('public.diseno_informe_proposed_persons(integer, text, uuid, text, smallint)',        true,  false, true),
  ('public.diseno_informe_load(uuid, text, uuid, uuid, text, smallint, text, boolean, text[], jsonb, date, uuid[], jsonb)',
                                                                                         true,  false, true),
  ('public.diseno_informe_withdraw(uuid, text)',                                         true,  false, true),
  ('public.diseno_informe_version_text(uuid)',                                           true,  false, true),
  ('public.diseno_informe_upload_register(uuid, integer, uuid, text, integer, text, integer, text)',
                                                                                         false, true,  true),
  ('public.diseno_uploads_to_discard(integer)',                                          false, true,  true),
  ('public.diseno_upload_discarded(uuid)',                                               false, true,  true),
  ('public.diseno_upload_objects_known(text[])',                                         false, true,  true),
  ('public.diseno_informe_owned_by_upload(uuid)',                                        false, true,  true),
  ('public.diseno_informe_object(uuid)',                                                 false, true,  true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND has_function_privilege('service_role', f.sig, 'EXECUTE') = f.svc_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure) = f.definer
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: search path pinned, definer=%s, EXECUTE authenticated=%s service_role=%s and nobody else',
         f.sig, f.definer, f.auth_x, f.svc_x))
FROM fn f ORDER BY f.sig;

-- ---------------------------------------------------------------------------
-- 1. What a loader reads before loading (12)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('sofia');
SELECT is(ARRAY[public.diseno_can_load_informe(919601), public.diseno_can_load_informe(919602)], ARRAY[true, false],
  'Sofía (assigned consultor of A) may load for school A, not for school B');
SELECT pg_temp.as_user('nora');
SELECT is(ARRAY[public.diseno_can_load_informe(919601), public.diseno_can_load_informe(919602)], ARRAY[true, false],
  'Nora (admin) may load for school A; school B is off, so not even she may');
SELECT pg_temp.as_user('mario');
SELECT is(ARRAY[public.diseno_can_load_informe(919601), public.diseno_can_load_informe(919602)], ARRAY[false, false],
  'Mario (consultor of the switched-off school B) may load for neither');
SELECT pg_temp.as_user('ana');
SELECT is(ARRAY[public.diseno_can_load_informe(919601), public.diseno_can_load_informe(919602)], ARRAY[false, false],
  'Ana (equipo directivo of A) does not load informes');
SELECT pg_temp.as_user('nora');
SELECT is(ARRAY(SELECT x ->> 'instance_id' FROM jsonb_array_elements(
              public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint)) x),
  ARRAY['19600000-0000-4000-8000-000000000101'],
  'S3: the 5 BASICO A proposes only its registro completed in 2026 (not the pending one, not the 2025 one)');
SELECT ok((SELECT array_agg(key ORDER BY key) = ARRAY['area', 'area_label', 'assigned_at', 'completed_at', 'instance_id',
                                                       'template_name', 'template_version']
                  AND bool_and(x ->> 'area_label' = 'Crecimiento' AND x ->> 'template_version' = '1.0')
             FROM jsonb_array_elements(public.diseno_informe_proposed_sources(
                    919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint)) x,
                  jsonb_object_keys(x) key),
  '... each proposal carries the vía, its screen name, the rubric and its version and the dates, nothing else');
SELECT is(ARRAY(SELECT x ->> 'instance_id' FROM jsonb_array_elements(
              public.diseno_informe_proposed_sources(919601, 'via', NULL, 'liderazgo', 2026::smallint)) x),
  ARRAY['19600000-0000-4000-8000-000000000104'],
  'the vía Liderazgo proposes its linked registro of 2026');
SELECT is(ARRAY(SELECT format('%s:%s:%s:%s:%s', x ->> 'name', x ->> 'source', x ->> 'is_current', x ->> 'on_informe', x ->> 'removed')
                  FROM jsonb_array_elements(public.diseno_informe_proposed_persons(
                         919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint)) WITH ORDINALITY t(x, n)
                 ORDER BY n),
  ARRAY['Tomás Vera:active_assignment:true:false:false', 'Pía Soto:change_log:false:false:false',
        'Rosa Díaz:assignment_history:false:false:false'],
  'the 5 BASICO A proposes Tomás (still a cargo), Pía (changed in 2026) and Rosa (an earlier row of 2026)');
SELECT is(ARRAY(SELECT format('%s:%s:%s', x ->> 'name', x ->> 'source', x ->> 'is_current')
                  FROM jsonb_array_elements(public.diseno_informe_proposed_persons(
                         919601, 'via', NULL, 'liderazgo', 2026::smallint)) WITH ORDINALITY t(x, n)
                 ORDER BY n),
  ARRAY['Ana Fuentes:via_responsible:true', 'Pablo Rey:via_responsible:false'],
  'the vía Liderazgo proposes Ana (responsible now) and Pablo (replaced in 2026)');
SELECT pg_temp.as_user('tomas');
SELECT ok(public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint) IS NULL
          AND public.diseno_informe_proposed_persons(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint) IS NULL,
  'Tomás (docente) gets NULL for both proposals');
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_informe_proposed_sources(919602, 'course', '19600000-0000-4000-8000-0000000005f0', NULL, 2026::smallint) IS NULL
          AND public.diseno_informe_proposed_persons(919602, 'course', '19600000-0000-4000-8000-0000000005f0', NULL, 2026::smallint) IS NULL,
  'school B is off: NULL for Nora too');
SELECT ok(public.diseno_informe_proposed_sources(919601, 'course', gen_random_uuid(), NULL, 2026::smallint) IS NULL
          AND public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2027::smallint) IS NULL
          AND public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005f0', NULL, 2026::smallint) IS NULL
          AND public.diseno_informe_proposed_sources(919601, 'via', NULL, 'aprendizaje', 2026::smallint) IS NULL
          AND public.diseno_informe_proposed_persons(919601, 'course', '19600000-0000-4000-8000-0000000005a0', 'liderazgo', 2026::smallint) IS NULL,
  'NULL for an unknown course, another year, another school''s course, a vía that goes by course, a mixed subject');

-- ---------------------------------------------------------------------------
-- 2. The server's upload registration (8)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('sofia');
SELECT throws_ok($$SELECT pg_temp.reg('u1', 919601, 'sofia')$$, '42501', NULL,
  'a signed-in person cannot register an upload (only the server, as the service role)');
SELECT pg_temp.as_service();
SELECT lives_ok($$SELECT pg_temp.reg('u1', 919601, 'nora')$$, 'the server registers Nora''s PDF for school A');
SELECT lives_ok($$SELECT pg_temp.reg('u1', 919601, 'nora')$$, '... a retried request with the same facts changes nothing');
SELECT throws_ok($$SELECT pg_temp.reg('u1', 919601, 'nora', repeat('cd', 32))$$, '55000', 'upload_exists',
  '... the same upload with other facts is refused');
SELECT throws_ok($$SELECT pg_temp.reg('ux', 919601, 'nora', NULL, '919601/otro.pdf')$$, '22023', 'bad_upload',
  'an object name other than <school>/<upload>.pdf is refused');
SELECT throws_ok($$SELECT pg_temp.reg('ux', 919601, 'tomas')$$, 'P0002', 'not_found',
  'an upload for a person who may not load (Tomás) is refused');
SELECT throws_ok($$SELECT pg_temp.reg('ux', 919602, 'mario')$$, 'P0002', 'not_found',
  'an upload for the switched-off school B is refused');
SELECT pg_temp.reg('u2', 919601, 'nora'), pg_temp.reg('u3', 919601, 'nora'), pg_temp.reg('u4', 919601, 'nora'),
       pg_temp.reg('u5', 919601, 'nora'), pg_temp.reg('u6', 919601, 'nora'), pg_temp.reg('u7', 919603, 'nora'),
       pg_temp.reg('u8', 919601, 'sofia'), pg_temp.reg('u9', 919601, 'nora');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'validated' AND uploaded_by = pg_temp.uid('nora') AND uploaded_by_key = pg_temp.uid('nora')
                  AND extractor = 'pdf-parse' AND extracted_text = 'Texto inventado de u1' AND sha256 = repeat('ab', 32)
             FROM public.diseno_informe_upload WHERE id = pg_temp.k('u1'))
          AND (SELECT count(*) = 9 FROM public.diseno_informe_upload),
  'nine uploads registered; the first as first given, waiting to be loaded');

-- ---------------------------------------------------------------------------
-- 3. S3 / S19a: loading (38)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('tomas');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0'))$$,
  'P0002', 'not_found', 'Tomás cannot load (not a loader, not his upload)');
SELECT pg_temp.as_user('sofia');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0'))$$,
  'P0002', 'not_found', 'Sofía cannot load Nora''s upload');
SELECT pg_temp.as_user('nora');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0',
                                                        'cy', gen_random_uuid()))$$,
  '22023', 'bad_subject', 'a 2027 course is not a subject of the first legados');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0', 'year', 2027))$$,
  '22023', 'bad_year', 'only 2026 informes are loaded');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', gen_random_uuid()))$$,
  '22023', 'unknown_subject', 'an unknown course is refused');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0', 'title', '  '))$$,
  '22023', 'bad_title', 'an empty title is refused');
SELECT throws_ok(format($q$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0', 'written', %L))$q$,
                        (now() AT TIME ZONE 'America/Santiago')::date + 1),
  '22023', 'bad_written_on', 'a date of writing in the future is refused');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0',
                                                        'covers', false, 'vias', '["liderazgo"]'::jsonb))$$,
  '22023', 'bad_vias', 'a course informe cannot name a vía of the school');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0', 'authors', '[]'::jsonb))$$,
  '22023', 'bad_authors', 'at least one author');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0',
                                                        'srcs', '["19600000-0000-4000-8000-000000000102"]'::jsonb))$$,
  '22023', 'bad_sources', 'a registro that was not proposed (pending) cannot be a source');
SELECT throws_ok(format($q$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0',
                          'persons', jsonb_build_array(jsonb_build_object('person_id', %L, 'include', false))))$q$, pg_temp.uid('rosa')),
  '22023', 'reason_required', 'unticking a proposed person needs a written reason');
SELECT throws_ok(format($q$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0',
                          'persons', jsonb_build_array(jsonb_build_object('person_id', %L, 'include', false, 'reason', 'x'))))$q$,
                        pg_temp.uid('tomas')),
  '22023', 'cannot_remove_current', 'the person still a cargo cannot be unticked');
SELECT throws_ok(format($q$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0',
                          'persons', jsonb_build_array(jsonb_build_object('person_id', %L, 'reason', 'Apoyo'))))$q$,
                        pg_temp.uid('hugo')),
  '22023', 'person_not_eligible', 'a person with no role at the school cannot be added');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'validated' FROM public.diseno_informe_upload WHERE id = pg_temp.k('u1'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_informe WHERE school_id = 919601),
  'every refusal wrote nothing and left the upload usable');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1 AND r ->> 'subject_label' = '5 BASICO A' AND (r ->> 'year')::int = 2026
          AND r ? 'informe_id' AND r ? 'version_id'
          AND (SELECT count(*) FROM jsonb_object_keys(r)) = 5
          AND position(pg_temp.k('u1')::text IN r::text) = 0 AND position('919601/' IN r::text) = 0,
  'S3: Nora loads the 5 BASICO A of 2026 as version 1; the answer has neither the upload id nor the object name')
FROM (SELECT pg_temp.ld(jsonb_build_object(
        'u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0', 'title', 'Informe 5° A 2026',
        'covers', false, 'vias', '["personalizacion", "aprendizaje"]'::jsonb,
        'authors', jsonb_build_array(jsonb_build_object('name', 'Equipo FNE Norte'),
                                     jsonb_build_object('person_id', pg_temp.uid('sofia'))),
        'written', '2026-11-20', 'srcs', '["19600000-0000-4000-8000-000000000101"]'::jsonb,
        'persons', jsonb_build_array(
          jsonb_build_object('person_id', pg_temp.uid('rosa'), 'include', false,
                             'reason', 'No hizo clases en el 5° A en 2026'),
          jsonb_build_object('person_id', pg_temp.uid('diego'), 'include', true,
                             'reason', 'Dirigió el taller de lectura del curso')))) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'I5', id FROM public.diseno_informe WHERE legacy_course_key = '19600000-0000-4000-8000-0000000005a0';
INSERT INTO k SELECT 'V51', id FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I5') AND version_no = 1;
SELECT ok((SELECT school_id = 919601 AND year = 2026 AND subject_kind = 'course' AND course_year_id IS NULL AND area IS NULL
                  AND legacy_course_key = '19600000-0000-4000-8000-0000000005a0'
                  AND legacy_course_id = '19600000-0000-4000-8000-0000000005a0'
                  AND current_version_no = 1 AND subject_label = '5 BASICO A'
                  AND created_by = pg_temp.uid('nora') AND created_by_name = 'Nora Vidal'
             FROM public.diseno_informe WHERE id = pg_temp.k('I5')),
  'the ONE informe of the 5 BASICO A keeps the course id as its key, with the live link beside it');
SELECT ok((SELECT NOT covers_whole_course AND vias = ARRAY['aprendizaje', 'personalizacion']
                  AND title = 'Informe 5° A 2026' AND written_on = DATE '2026-11-20'
                  AND upload_id = pg_temp.k('u1') AND storage_object_name = '919601/' || pg_temp.k('u1')::text || '.pdf'
                  AND byte_size = 1000 AND page_count = 3 AND loaded_by = pg_temp.uid('nora') AND loaded_by_name = 'Nora Vidal'
                  AND withdrawn_at IS NULL
             FROM public.diseno_informe_version WHERE id = pg_temp.k('V51')),
  'version 1: its vías, title, date, file facts and loader');
SELECT ok((SELECT status = 'consumed' AND consumed_at IS NOT NULL AND extracted_text IS NULL
             FROM public.diseno_informe_upload WHERE id = pg_temp.k('u1'))
          AND (SELECT text = 'Texto inventado de u1' AND extractor = 'pdf-parse'
                 FROM public.diseno_informe_text WHERE version_id = pg_temp.k('V51')),
  'the upload is consumed and its text moved to the version''s text');
SELECT is(ARRAY(SELECT format('%s:%s:%s', author_order, author_name, (author_id IS NOT DISTINCT FROM pg_temp.uid('sofia'))::text)
                  FROM public.diseno_informe_version_author WHERE version_id = pg_temp.k('V51') ORDER BY author_order),
  ARRAY['1:Equipo FNE Norte:false', '2:Sofía Bravo:true'],
  'the authors in the order given, a named profile with its name');
SELECT ok((SELECT count(*) = 1 AND bool_and(instance_key = '19600000-0000-4000-8000-000000000101'
                                            AND instance_id = instance_key AND template_version = '1.0'
                                            AND template_id = '19600000-0000-4000-8000-0000000000e1'
                                            AND area = 'personalizacion' AND assigned_at = '2026-04-01T12:00:00Z'::timestamptz)
             FROM public.diseno_informe_source WHERE version_id = pg_temp.k('V51')),
  'the confirmed registro is kept with its key and its rubric version');
SELECT is(ARRAY(SELECT format('%s:%s:%s', person_name, source, active::text)
                  FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('I5') ORDER BY person_name),
  ARRAY['Diego Lara:by_hand:true', 'Pía Soto:change_log:true', 'Rosa Díaz:assignment_history:false',
        'Tomás Vera:active_assignment:true'],
  'the people of the informe: the proposal ticked, Rosa kept unticked, Diego added by hand');
SELECT is(ARRAY(SELECT format('%s:%s:%s:%s:%s', change, person_name, reason, version_no, by_name)
                  FROM public.diseno_informe_person_change WHERE informe_id = pg_temp.k('I5') ORDER BY change),
  ARRAY['added:Diego Lara:Dirigió el taller de lectura del curso:1:Nora Vidal',
        'removed:Rosa Díaz:No hizo clases en el 5° A en 2026:1:Nora Vidal'],
  'every untick and addition is kept with its reason');
SELECT ok((SELECT count(*) = 1 AND bool_and(year IS NULL AND actor_id = pg_temp.uid('nora') AND area IS NULL
                                            AND detail ->> 'year' = '2026' AND detail ->> 'version_no' = '1'
                                            AND detail ->> 'persons' = '3' AND detail ->> 'informe' = pg_temp.k('I5')::text)
             FROM public.diseno_ground_log WHERE school_id = 919601 AND act = 'informe_load'),
  'the ground log has the loading, with the year in its detail');
SELECT ok(ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                 WHERE n.event_type = 'diseno_informe_disponible' AND n.occurrence = 'informe:' || pg_temp.k('I5')::text
                 ORDER BY i.p) = ARRAY['diego', 'pia', 'tomas']
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                           WHERE n.event_type = 'diseno_informe_disponible' AND n.occurrence = 'informe:' || pg_temp.k('I5')::text
                             AND (n.event_no <> 24 OR n.channel <> 'notice_email' OR n.entitlement <> 'informe_person'
                                  OR n.entitlement_ref <> pg_temp.k('I5')::text OR n.payload ->> 'path' <> '/diseno'
                                  OR n.payload ->> 'subject_label' <> '5 BASICO A' OR n.payload ? 'level')),
  'S25: event 24 to each person of the informe (Tomás, Pía, Diego), not to Rosa nor to the loader; no level');
SELECT pg_temp.as_user('nora');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u1', 'key', '19600000-0000-4000-8000-0000000005a0'))$$,
  '55000', 'upload_used', 'an upload is loaded once');
SELECT ok((r ->> 'version_no')::int = 1 AND r ->> 'subject_label' = 'Liderazgo', 'Nora loads the vía Liderazgo of school A')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u3', 'kind', 'via', 'area', 'liderazgo',
                                           'srcs', '["19600000-0000-4000-8000-000000000104"]'::jsonb)) AS r) x;
SELECT pg_temp.as_user('sofia');
SELECT is(ARRAY(SELECT x ->> 'instance_id' FROM jsonb_array_elements(
              public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000006b0', NULL, 2026::smallint)) x),
  ARRAY['19600000-0000-4000-8000-000000000106'],
  'the 6 BASICO B proposes its registro of 2026 to Sofía');
SELECT set_config('d27e196.during_load', 'archive', true);
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u8', 'key', '19600000-0000-4000-8000-0000000006b0',
                                                        'srcs', '["19600000-0000-4000-8000-000000000106"]'::jsonb))$$,
  '22023', 'bad_sources', 'a confirmed registro that stops being a proposal while the loading waits for the informe is refused');
SELECT set_config('d27e196.during_load', '', true);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'validated' FROM public.diseno_informe_upload WHERE id = pg_temp.k('u8'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_informe WHERE legacy_course_key = '19600000-0000-4000-8000-0000000006b0')
          AND (SELECT status = 'completed' FROM public.assessment_instances WHERE id = '19600000-0000-4000-8000-000000000106'),
  '... nothing was written and the upload is still usable');
SELECT pg_temp.as_user('sofia');
SELECT ok((r ->> 'version_no')::int = 1 AND r ->> 'subject_label' = '6 BASICO B', 'S19a: Sofía loads the 6 BASICO B')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u8', 'key', '19600000-0000-4000-8000-0000000006b0',
                                           'srcs', '["19600000-0000-4000-8000-000000000106"]'::jsonb)) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'IV', id FROM public.diseno_informe WHERE school_id = 919601 AND area = 'liderazgo';
INSERT INTO k SELECT 'I6B', id FROM public.diseno_informe WHERE legacy_course_key = '19600000-0000-4000-8000-0000000006b0';
INSERT INTO k SELECT 'V6B', id FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I6B');
SELECT ok((SELECT count(*) = 1 AND bool_and(instance_id = '19600000-0000-4000-8000-000000000106')
             FROM public.diseno_informe_source WHERE version_id = pg_temp.k('V6B'))
          AND (SELECT detail ->> 'sources' = '1' FROM public.diseno_ground_log
                WHERE school_id = 919601 AND act = 'informe_load' AND detail ->> 'informe' = pg_temp.k('I6B')::text),
  'its registro is kept as its one source, and the log counts the sources written');
SELECT ok((SELECT NOT covers_whole_course AND vias = ARRAY['liderazgo'] FROM public.diseno_informe_version
            WHERE informe_id = pg_temp.k('IV'))
          AND ARRAY(SELECT format('%s:%s', person_name, active::text) FROM public.diseno_informe_person
                     WHERE informe_id = pg_temp.k('IV') ORDER BY person_name) = ARRAY['Ana Fuentes:true', 'Pablo Rey:true']
          AND (SELECT array_agg(instance_key) FROM public.diseno_informe_source s JOIN public.diseno_informe_version v ON v.id = s.version_id
                WHERE v.informe_id = pg_temp.k('IV')) = ARRAY['19600000-0000-4000-8000-000000000104'::uuid]
          AND ARRAY(SELECT person_name FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('I6B')) = ARRAY['Elena Paz'],
  'the vía informe covers its vía, with Ana and Pablo and its registro; the 6 BASICO B has Elena');
SELECT throws_ok($$INSERT INTO public.diseno_informe (school_id, year, subject_kind, legacy_course_key, subject_label)
                   VALUES (919601, 2026, 'course', '19600000-0000-4000-8000-0000000005a0', 'Otro')$$,
  '23505', NULL, 'A2: a second informe of the 5 BASICO A of 2026 cannot exist, not even for the owner');
SELECT throws_ok($$INSERT INTO public.diseno_informe (school_id, year, subject_kind, area, subject_label)
                   VALUES (919601, 2026, 'via', 'liderazgo', 'Otro')$$,
  '23505', 'duplicate key value violates unique constraint "diseno_informe_via_once"',
  'A2: nor a second informe of the vía of 2026 (refused by the vía key)');
SELECT ok((SELECT count(*) = 2 AND bool_and(school_id = 919601 AND year = 2026 AND area IS NULL)
             FROM public.diseno_informe WHERE id IN (pg_temp.k('I5'), pg_temp.k('I6B'))),
  'A2: two course informes (no vía) of school A and 2026 stand side by side under the vía key');
SELECT throws_ok(format('UPDATE public.diseno_informe SET legacy_course_key = %L WHERE id = %L',
                        '19600000-0000-4000-8000-0000000006a0', pg_temp.k('I5')),
  '55000', 'identity_frozen', 'owner: an informe''s course key never changes');
SELECT throws_ok(format('DELETE FROM public.diseno_informe WHERE id = %L', pg_temp.k('I5')),
  '55000', 'identity_delete', 'owner: an informe is not deleted while its school exists');
SELECT throws_ok(format($q$UPDATE public.diseno_informe_person_change SET reason = 'otra' WHERE informe_id = %L$q$, pg_temp.k('I5')),
  '55000', 'append_only', 'owner: a change of people is never rewritten');

-- ---------------------------------------------------------------------------
-- 4. Who reads what (18)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('tomas');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[1, 1, 2, 3, 0, 0],
  'S25: Tomás reads his informe, its current version, authors and active people; no sources, no changes');
SELECT throws_ok('SELECT storage_object_name FROM public.diseno_informe_version', '42501', NULL,
  'S27: the object name of a version is not readable');
SELECT throws_ok('SELECT upload_id FROM public.diseno_informe_version', '42501', NULL,
  '... nor the upload id');
SELECT throws_ok('SELECT count(*) FROM public.diseno_informe_upload', '42501', NULL, '... nor the uploads');
SELECT throws_ok('SELECT count(*) FROM public.diseno_informe_text', '42501', NULL, '... nor the extracted texts');
SELECT ok(public.diseno_can_read_informe(pg_temp.k('I5')) AND public.diseno_can_read_informe_version(pg_temp.k('V51'))
          AND public.diseno_informe_version_text(pg_temp.k('V51')) IS NULL
          AND NOT public.diseno_is_informe_loader(pg_temp.k('I5')),
  'Tomás may read the file of the current version, but not its text');
SELECT pg_temp.as_user('pia');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[1, 1, 2, 3, 0, 0], 'Pía reads it too (a cargo part of 2026)');
SELECT pg_temp.as_user('diego');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[1, 1, 2, 3, 0, 0], 'Diego, added by hand, reads it');
SELECT pg_temp.as_user('rosa');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[0, 0, 0, 0, 0, 0], 'Rosa, unticked, reads nothing of it');
SELECT pg_temp.as_user('hugo');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[0, 0, 0, 0, 0, 0], 'S11a: Hugo reads nothing of it');
SELECT pg_temp.as_user('mario');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[0, 0, 0, 0, 0, 0], 'S11a: Mario reads nothing of it');
SELECT pg_temp.as_user('elena');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[0, 0, 0, 0, 0, 0], 'Elena reads nothing of the 5 BASICO A');
SELECT is(pg_temp.seen(pg_temp.k('I6B'), pg_temp.k('V6B')), ARRAY[1, 1, 1, 1, 0, 0], 'S25: Elena reads her 6 BASICO B');
SELECT pg_temp.as_user('ana');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[1, 1, 2, 3, 0, 0],
  'Ana (equipo directivo) reads the informe and its active people, not the sources nor the changes');
SELECT pg_temp.as_user('sofia');
SELECT is(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')), ARRAY[1, 1, 2, 4, 1, 2],
  'S19a: Sofía (loader) also reads the unticked person, the sources of the current version and the changes');
SELECT pg_temp.as_user('nora');
SELECT ok(pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')) = ARRAY[1, 1, 2, 4, 1, 2]
          AND public.diseno_informe_version_text(pg_temp.k('V51')) = 'Texto inventado de u1',
  'Nora (admin) reads everything, and the text through its function');
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT count(*) FROM public.diseno_informe', '42501', NULL, 'a visitor reads nothing');
SELECT throws_ok(format('SELECT public.diseno_can_read_informe(%L)', pg_temp.k('I5')), '42501', NULL,
  'a visitor calls nothing');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 5. The entitlement check (6)
-- ---------------------------------------------------------------------------
SELECT is(public.diseno_notice_check(pg_temp.nid('diseno_informe_disponible', 'pia', 'informe:' || pg_temp.k('I5')::text)),
  'send', 'informe_person: Pía''s notice is sent');
-- Each row is written by a statement of its own; the check (a pure read)
-- runs in a later statement, which sees it.
INSERT INTO k VALUES ('n_rosa', pg_temp.enq(919601, 'rosa', 'informe_person', pg_temp.k('I5')::text));
INSERT INTO k VALUES ('n_sofia_a', pg_temp.enq(919601, 'sofia', 'fne_loader', '919601'));
INSERT INTO k VALUES ('n_ana_l', pg_temp.enq(919601, 'ana', 'fne_loader', '919601'));
INSERT INTO k VALUES ('n_sofia_c', pg_temp.enq(919601, 'sofia', 'fne_loader', '919603'));
INSERT INTO k VALUES ('n_ana_d', pg_temp.enq(919601, 'ana', 'school_directivo', '919601'));
INSERT INTO k VALUES ('n_ana_z', pg_temp.enq(919601, 'ana', 'zz_unknown', '919601'));
INSERT INTO k VALUES ('n_hugo', pg_temp.enq(919602, 'hugo', 'school_directivo', '919602'));
SELECT is(public.diseno_notice_check(pg_temp.k('n_rosa')),
  'lost:informe_person', 'informe_person: lost for Rosa, unticked');
SELECT is(ARRAY[public.diseno_notice_check(pg_temp.k('n_sofia_a')),
                public.diseno_notice_check(pg_temp.k('n_ana_l')),
                public.diseno_notice_check(pg_temp.k('n_sofia_c'))],
  ARRAY['send', 'lost:fne_loader', 'lost:fne_loader'],
  'fne_loader: sent to an assigned consultor; lost for an equipo directivo and for a reference to another school');
SELECT is(public.diseno_notice_check(pg_temp.k('n_ana_d')), 'send',
  'school_directivo answers as before');
SELECT is(public.diseno_notice_check(pg_temp.k('n_ana_z')), 'lost:unknown_kind',
  'an unknown entitlement is still lost:unknown_kind');
SELECT is(public.diseno_notice_check(pg_temp.k('n_hugo')), 'defer:off',
  'a switched-off school defers');

-- ---------------------------------------------------------------------------
-- 6. S3b: version 2, withdrawal (16)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT throws_ok(format($q$SELECT pg_temp.ld(jsonb_build_object('u', 'u4', 'key', '19600000-0000-4000-8000-0000000005a0',
                          'persons', jsonb_build_array(jsonb_build_object('person_id', %L, 'include', true))))$q$,
                        pg_temp.uid('rosa')),
  '22023', 'reason_required', 'ticking again a person unticked earlier needs a reason too');
SELECT ok((r ->> 'version_no')::int = 2 AND r ->> 'informe_id' = pg_temp.k('I5')::text,
  'S3b: loading again for the 5 BASICO A makes version 2 of the ONE informe')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u2', 'key', '19600000-0000-4000-8000-0000000005a0',
                                           'title', 'Informe 5° A 2026, corregido')) AS r) x;
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'V52', id FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I5') AND version_no = 2;
SELECT ok(ARRAY(SELECT format('%s:%s', person_name, active::text) FROM public.diseno_informe_person
                 WHERE informe_id = pg_temp.k('I5') ORDER BY person_name)
            = ARRAY['Diego Lara:true', 'Pía Soto:true', 'Rosa Díaz:false', 'Tomás Vera:true']
          AND (SELECT count(*) = 2 FROM public.diseno_informe_person_change WHERE informe_id = pg_temp.k('I5'))
          AND (SELECT count(*) = 1 FROM public.diseno_informe WHERE legacy_course_key = '19600000-0000-4000-8000-0000000005a0'),
  'the people stay as confirmed (Rosa stays out, Diego stays in) with no new change; still one informe');
SELECT ok(ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                 WHERE n.event_type = 'diseno_informe_version' AND n.event_no = 3
                   AND n.occurrence = 'informe:' || pg_temp.k('I5')::text || ':v2' ORDER BY i.p) = ARRAY['diego', 'pia', 'tomas']
          AND (SELECT count(*) = 3 FROM public.diseno_notice
                WHERE event_type = 'diseno_informe_disponible' AND occurrence = 'informe:' || pg_temp.k('I5')::text),
  'S3b: event 3 to the people already told; event 24 is not sent again');
SELECT pg_temp.as_user('tomas');
SELECT is(ARRAY[public.diseno_can_read_informe_version(pg_temp.k('V51')), public.diseno_can_read_informe_version(pg_temp.k('V52'))],
  ARRAY[false, true], 'S3b: Tomás reads version 2 only');
SELECT pg_temp.as_user('sofia');
SELECT ok(ARRAY[public.diseno_can_read_informe_version(pg_temp.k('V51')), public.diseno_can_read_informe_version(pg_temp.k('V52'))]
            = ARRAY[false, true]
          AND (SELECT count(*) = 0 FROM public.diseno_informe_source WHERE version_id = pg_temp.k('V51')),
  '... so does Sofía, who no longer reads the sources of the earlier version');
SELECT pg_temp.as_user('nora');
SELECT ok(ARRAY[public.diseno_can_read_informe_version(pg_temp.k('V51')), public.diseno_can_read_informe_version(pg_temp.k('V52'))]
            = ARRAY[true, true]
          AND (SELECT count(*) = 1 FROM public.diseno_informe_source WHERE version_id = pg_temp.k('V51')),
  'S3b: the earlier version is for admins only');
SELECT pg_temp.as_user('sofia');
SELECT throws_ok(format('SELECT public.diseno_informe_withdraw(%L, %L)', pg_temp.k('I5'), 'Error de curso'),
  'P0002', 'not_found', 'a consultor cannot withdraw');
SELECT pg_temp.as_user('olga');
SELECT throws_ok(format('SELECT public.diseno_informe_withdraw(%L, %L)', pg_temp.k('I5'), '  '),
  '22023', 'bad_reason', 'a withdrawal needs a written reason');
SELECT ok((r ->> 'version_no')::int = 2 AND r ->> 'version_id' = pg_temp.k('V52')::text
          AND pg_temp.keys(r) = ARRAY['informe_id', 'version_id', 'version_no', 'withdrawn_at'],
  'S3b: Olga (admin) withdraws version 2; the answer has those four fields only')
FROM (SELECT public.diseno_informe_withdraw(pg_temp.k('I5'), 'El PDF era de otro curso') AS r) x;
SELECT throws_ok(format('SELECT public.diseno_informe_withdraw(%L, %L)', pg_temp.k('I5'), 'Otra vez'),
  '55000', 'nothing_current', 'nothing is left to withdraw');
SELECT pg_temp.as_user('tomas');
SELECT ok(public.diseno_can_read_informe(pg_temp.k('I5'))
          AND NOT public.diseno_can_read_informe_version(pg_temp.k('V51'))
          AND NOT public.diseno_can_read_informe_version(pg_temp.k('V52'))
          AND (SELECT count(*) = 0 FROM public.diseno_informe_version WHERE informe_id = pg_temp.k('I5')),
  'S3b: withdrawn, the version is gone from Tomás at once (and version 1 does not come back)');
SELECT pg_temp.as_user('nora');
SELECT is(ARRAY[public.diseno_can_read_informe_version(pg_temp.k('V51')), public.diseno_can_read_informe_version(pg_temp.k('V52'))],
  ARRAY[true, true], 'admins still read both versions');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT withdrawn_at IS NOT NULL AND withdrawn_by = pg_temp.uid('olga') AND withdrawn_by_key = pg_temp.uid('olga')
                  AND withdrawn_by_name = 'Olga Mena' AND withdraw_reason = 'El PDF era de otro curso'
             FROM public.diseno_informe_version WHERE id = pg_temp.k('V52'))
          AND (SELECT current_version_no IS NULL FROM public.diseno_informe WHERE id = pg_temp.k('I5'))
          AND (SELECT count(*) = 1 AND bool_and(detail ->> 'version_no' = '2' AND actor_name = 'Olga Mena'
                                                AND position('otro curso' IN detail::text) = 0)
                 FROM public.diseno_ground_log WHERE school_id = 919601 AND act = 'informe_withdraw'),
  'the withdrawal is recorded on the version and in the ground log (without the reason); no current version');
SELECT is(public.diseno_notice_check(pg_temp.nid('diseno_informe_disponible', 'pia', 'informe:' || pg_temp.k('I5')::text)),
  'lost:informe_person', 'with no current version an unsent «informe disponible» is lost');
SELECT pg_temp.as_user('nora');
SELECT ok((SELECT count(*) = 4
                  AND bool_and(pg_temp.keys(x) = ARRAY['is_current', 'name', 'on_informe', 'person_id', 'removed', 'source'])
             FROM jsonb_array_elements(public.diseno_informe_proposed_persons(
                    919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint)) x)
          AND NOT EXISTS (
            SELECT 1 FROM (SELECT public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint)::text
                                  || public.diseno_informe_proposed_persons(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint)::text
                                  || public.diseno_informe_proposed_sources(919601, 'via', NULL, 'liderazgo', 2026::smallint)::text
                                  || public.diseno_informe_proposed_persons(919601, 'via', NULL, 'liderazgo', 2026::smallint)::text AS t) a
             WHERE position('919601/' IN a.t) > 0
                OR EXISTS (SELECT 1 FROM k WHERE k.name ~ '^u' AND position(k.id::text IN a.t) > 0)),
  'C3: each proposed person carries exactly its id, name, source and three flags; no proposal names an upload or a stored file');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 7. Uploads: expiry, the job, the server's lookups (12)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_informe_upload SET created_at = now() - interval '25 hours' WHERE id IN (pg_temp.k('u4'), pg_temp.k('u1'));
UPDATE public.diseno_informe_upload SET status = 'discarding', discard_claimed_at = now() WHERE id = pg_temp.k('u5');
SELECT pg_temp.as_user('nora');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u4', 'key', '19600000-0000-4000-8000-0000000005a0'))$$,
  '55000', 'upload_expired', 'an upload older than 24 hours is no longer loaded');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u5', 'key', '19600000-0000-4000-8000-0000000005a0'))$$,
  '55000', 'upload_expired', 'an upload claimed by the job is no longer loaded');
SELECT pg_temp.as_service();
SELECT is(ARRAY(SELECT d.id::text || ' ' || d.object_name FROM public.diseno_uploads_to_discard(10) d),
  ARRAY[pg_temp.k('u4')::text || ' 919601/' || pg_temp.k('u4')::text || '.pdf'],
  'the job claims only the old upload never loaded (never a consumed one, nor a fresh one)');
SELECT is(cardinality(ARRAY(SELECT d.id FROM public.diseno_uploads_to_discard(10) d)), 0,
  'a claim just made is not claimed again');
SELECT ok(public.diseno_upload_discarded(pg_temp.k('u4')), 'the job records the removed file');
SELECT ok(NOT public.diseno_upload_discarded(pg_temp.k('u4')), '... once');
SELECT is(public.diseno_upload_objects_known(ARRAY['919601/' || pg_temp.k('u1')::text || '.pdf', '919601/huerfano.pdf']),
  ARRAY['919601/' || pg_temp.k('u1')::text || '.pdf'], 'the job learns which stored objects have an upload row');
SELECT ok(public.diseno_informe_owned_by_upload(pg_temp.k('u1')) = pg_temp.k('V51')
          AND public.diseno_informe_owned_by_upload(pg_temp.k('u9')) IS NULL,
  'the route learns whether a loading made a version from an upload');
SELECT is(public.diseno_informe_object(pg_temp.k('V51')),
  jsonb_build_object('object_name', '919601/' || pg_temp.k('u1')::text || '.pdf', 'byte_size', 1000),
  'the file route reads where a version is stored');
SELECT pg_temp.as_user('nora');
SELECT throws_ok(format('SELECT public.diseno_informe_object(%L)', pg_temp.k('V51')), '42501', NULL,
  'a signed-in person, admins included, cannot learn where a file is stored');
SELECT throws_ok('SELECT count(*) FROM public.diseno_uploads_to_discard(1)', '42501', NULL,
  '... nor call the job''s functions');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'discarded' AND discarded_at IS NOT NULL AND extracted_text IS NULL
             FROM public.diseno_informe_upload WHERE id = pg_temp.k('u4'))
          AND (SELECT status = 'consumed' FROM public.diseno_informe_upload WHERE id = pg_temp.k('u1')),
  'the old upload is discarded, its text cleared; the loaded one is untouched');

-- ---------------------------------------------------------------------------
-- 8. The bucket is closed (5)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public) VALUES ('d27e196-open', 'd27e196-open', false) ON CONFLICT (id) DO NOTHING;
CREATE POLICY "d27e196 open model" ON storage.objects FOR ALL TO public USING (true) WITH CHECK (true);
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('diseno-informes', '919601/' || pg_temp.k('u1')::text || '.pdf'), ('d27e196-open', 'd27e196/o.txt');
SELECT pg_temp.set_anon();
SELECT is(ARRAY[(SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'diseno-informes'),
                (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'd27e196-open')],
  ARRAY[0, 0], 'even under a rule that opens everything, a visitor sees no object of diseno-informes (nor of any store: today''s rules)');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name) VALUES ('diseno-informes', '919601/visita.pdf')$$,
  '42501', NULL, 'a visitor cannot store an object in it');
SELECT pg_temp.as_user('nora');
SELECT is(ARRAY[(SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'diseno-informes'),
                (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'd27e196-open')],
  ARRAY[0, 1], 'nor does a signed-in admin, who still sees the other bucket''s object (the rule names only its bucket)');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name) VALUES ('diseno-informes', '919601/admin.pdf')$$,
  '42501', NULL, 'nor can a signed-in admin store one');
SELECT pg_temp.as_service();
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'diseno-informes'), 1,
  'the server (service role) reaches the object');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 9. S27 and S28 (6)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_service();
SELECT pg_temp.reg('ub', 919601, 'sofia');
SELECT pg_temp.as_user('sofia');
SELECT set_config('d27e196.during_load', 'unassign', true);
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'ub', 'key', '19600000-0000-4000-8000-0000000006a0'))$$,
  'P0002', 'not_found', 'S27: an assignment removed while the loading waits for the informe stops the loading');
SELECT set_config('d27e196.during_load', '', true);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'validated' FROM public.diseno_informe_upload WHERE id = pg_temp.k('ub'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_informe WHERE legacy_course_key = '19600000-0000-4000-8000-0000000006a0'),
  '... and writes nothing');
UPDATE public.consultant_assignments SET is_active = false WHERE consultant_id = pg_temp.uid('sofia') AND school_id = 919601;
SELECT pg_temp.as_user('sofia');
SELECT ok(NOT public.diseno_can_load_informe(919601)
          AND NOT public.diseno_can_read_informe(pg_temp.k('I6B'))
          AND NOT public.diseno_can_read_informe_version(pg_temp.k('V6B'))
          AND public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint) IS NULL
          AND pg_temp.seen(pg_temp.k('I6B'), pg_temp.k('V6B')) = ARRAY[0, 0, 0, 0, 0, 0],
  'S27: once Sofía''s assignment is removed, the file she loaded answers her nothing');
SELECT pg_temp.reset_auth();
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('tomas') AND school_id = 919601;
SELECT pg_temp.as_user('tomas');
SELECT ok(NOT public.diseno_can_read_informe(pg_temp.k('I5'))
          AND pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')) = ARRAY[0, 0, 0, 0, 0, 0],
  'S28: Tomás''s role at school A deactivated, he reads no informe of the school at once');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check(pg_temp.nid('diseno_informe_disponible', 'tomas', 'informe:' || pg_temp.k('I5')::text)),
  'defer:no_tie', '... his unsent notice waits');
SELECT ok((SELECT active AND person_name = 'Tomás Vera' AND person_id = pg_temp.uid('tomas')
             FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('I5') AND person_key = pg_temp.uid('tomas')),
  '... and his name stays on the informe');

-- ---------------------------------------------------------------------------
-- 10. Deletions that work today keep working (15)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'Nora loads the 7 BASICO A, which has no dependency')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u6', 'key', '19600000-0000-4000-8000-0000000007a0')) AS r) x;
SELECT pg_temp.as_user('ana');
SELECT lives_ok($$SELECT public.save_transversal_context(919601, jsonb_build_object(
                    'total_students', 300, 'grade_levels', '["5_basico", "6_basico"]'::jsonb,
                    'courses_per_level', '{"5_basico": 1, "6_basico": 2}'::jsonb,
                    'implementation_year_2026', 2, 'period_system', 'semestral'))$$,
  'today''s save of the contexto transversal removes the 7 BASICO A, which has an informe');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.school_course_structure WHERE id = '19600000-0000-4000-8000-0000000007a0')
          AND (SELECT legacy_course_id IS NULL AND legacy_course_key = '19600000-0000-4000-8000-0000000007a0'::uuid
                      AND subject_label = '7 BASICO A' AND current_version_no = 1
                 FROM public.diseno_informe WHERE legacy_course_key = '19600000-0000-4000-8000-0000000007a0'),
  '... the informe keeps its key, label and version; only the live link is emptied');
SELECT pg_temp.as_user('nora');
SELECT is(public.diseno_informe_proposed_persons(919601, 'course', '19600000-0000-4000-8000-0000000007a0', NULL, 2026::smallint),
  '[]'::jsonb, '... and stays matched: its subject is still loadable by its key');
SELECT pg_temp.reset_auth();
SELECT lives_ok($$DELETE FROM public.assessment_instances WHERE id = '19600000-0000-4000-8000-000000000101'$$,
  'a registro that is the source of a version can still be deleted');
SELECT ok((SELECT instance_id IS NULL AND instance_key = '19600000-0000-4000-8000-000000000101'::uuid AND template_version = '1.0'
             FROM public.diseno_informe_source WHERE version_id = pg_temp.k('V51')),
  '... the source keeps its key and copies');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('pia')), 'deleting Pía''s profile succeeds');
SELECT ok((SELECT person_id IS NULL AND person_key = pg_temp.uid('pia') AND person_name = 'Pía Soto' AND active
             FROM public.diseno_informe_person WHERE informe_id = pg_temp.k('I5') AND person_key = pg_temp.uid('pia')),
  '... her row on the informe keeps her key and name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('sofia')), 'deleting Sofía''s profile succeeds');
SELECT ok((SELECT created_by IS NULL AND created_by_name = 'Sofía Bravo' FROM public.diseno_informe WHERE id = pg_temp.k('I6B'))
          AND (SELECT loaded_by IS NULL AND loaded_by_name = 'Sofía Bravo' FROM public.diseno_informe_version WHERE id = pg_temp.k('V6B'))
          AND (SELECT uploaded_by IS NULL AND uploaded_by_key IS NOT NULL FROM public.diseno_informe_upload WHERE id = pg_temp.k('u8'))
          AND (SELECT author_id IS NULL FROM public.diseno_informe_version_author
                WHERE version_id = pg_temp.k('V51') AND author_name = 'Sofía Bravo')
          AND (SELECT bool_and(actor_id IS NULL AND actor_name = 'Sofía Bravo') FROM public.diseno_ground_log
                WHERE school_id = 919601 AND act = 'informe_load' AND detail ->> 'informe' = pg_temp.k('I6B')::text),
  '... the informe, version, upload, authorship and log she made keep her name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('olga')), 'deleting Olga''s profile succeeds');
SELECT ok((SELECT withdrawn_at IS NOT NULL AND withdrawn_by IS NULL AND withdrawn_by_key = pg_temp.uid('olga')
                  AND withdrawn_by_name = 'Olga Mena'
             FROM public.diseno_informe_version WHERE id = pg_temp.k('V52')),
  '... the version she withdrew stays withdrawn, with her key and name');
SELECT pg_temp.as_user('nora');
SELECT ok((r ->> 'version_no')::int = 1, 'Nora loads the 1 BASICO A of school C')
FROM (SELECT pg_temp.ld(jsonb_build_object('u', 'u7', 'key', '19600000-0000-4000-8000-0000000001c0')) AS r) x;
SELECT lives_ok('DELETE FROM public.schools WHERE id = 919603', 'an FNE admin deletes school C, which has an informe');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_informe WHERE school_id = 919603)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_upload WHERE school_id = 919603)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_person WHERE school_id = 919603)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_informe_version WHERE upload_id = pg_temp.k('u7'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 919603),
  'school C''s uploads, informe, versions, people and notices went with it');

-- ---------------------------------------------------------------------------
-- 11. School A switched off (11)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919601;
SELECT pg_temp.as_user('nora');
SELECT ok(NOT public.diseno_can_load_informe(919601)
          AND NOT public.diseno_can_read_informe(pg_temp.k('I5'))
          AND NOT public.diseno_can_read_informe_version(pg_temp.k('V51'))
          AND public.diseno_informe_version_text(pg_temp.k('V51')) IS NULL
          AND public.diseno_informe_proposed_sources(919601, 'course', '19600000-0000-4000-8000-0000000005a0', NULL, 2026::smallint) IS NULL
          AND pg_temp.seen(pg_temp.k('I5'), pg_temp.k('V51')) = ARRAY[0, 0, 0, 0, 0, 0],
  'school A off: Nora reads and may load nothing of it');
SELECT throws_ok($$SELECT pg_temp.ld(jsonb_build_object('u', 'u9', 'key', '19600000-0000-4000-8000-0000000005a0'))$$,
  'P0002', 'not_found', 'school A off: loading answers not found');
SELECT throws_ok(format('SELECT public.diseno_informe_withdraw(%L, %L)', pg_temp.k('I6B'), 'Prueba'),
  'P0002', 'not_found', 'school A off: withdrawing answers not found');
SELECT pg_temp.as_user('elena');
SELECT ok(NOT public.diseno_can_read_informe(pg_temp.k('I6B'))
          AND pg_temp.seen(pg_temp.k('I6B'), pg_temp.k('V6B')) = ARRAY[0, 0, 0, 0, 0, 0],
  'school A off: Elena reads nothing of her informe');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check(pg_temp.nid('diseno_informe_disponible', 'elena', 'informe:' || pg_temp.k('I6B')::text)),
  'defer:off', 'school A off: her unsent notice waits');
SELECT ok((SELECT count(*) = 4 FROM public.diseno_informe WHERE school_id = 919601)
          AND (SELECT count(*) = 5 FROM public.diseno_informe_version v JOIN public.diseno_informe i ON i.id = v.informe_id
                WHERE i.school_id = 919601),
  'school A off: its four informes and five versions are kept');
UPDATE public.diseno_informe_upload SET created_at = now() - interval '25 hours' WHERE id = pg_temp.k('ub');
UPDATE public.diseno_informe_upload SET discard_claimed_at = now() - interval '1 hour' WHERE id = pg_temp.k('u5');
SELECT pg_temp.as_service();
SELECT is(cardinality(ARRAY(SELECT d.id FROM public.diseno_uploads_to_discard(10) d)), 0,
  'school A off: the job claims none of its uploads (an old one never loaded, a claim that did not finish)');
SELECT ok(NOT public.diseno_upload_discarded(pg_temp.k('u5')), 'school A off: the job records no removal');
SELECT is(public.diseno_upload_objects_known(ARRAY['919601/huerfano.pdf', '919603/huerfano.pdf', NULL,
                                                   '919601/' || pg_temp.k('u1')::text || '.pdf']),
  ARRAY['919601/' || pg_temp.k('u1')::text || '.pdf', '919601/huerfano.pdf'],
  'school A off: every object under its folder is to be kept; an object of the deleted school C is not');
SELECT ok(public.diseno_informe_owned_by_upload(pg_temp.k('u1')) IS NULL
          AND public.diseno_informe_object(pg_temp.k('V51')) IS NULL,
  'school A off: the route learns neither the version of an upload nor where a file is stored');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'validated' FROM public.diseno_informe_upload WHERE id = pg_temp.k('ub'))
          AND (SELECT status = 'discarding' FROM public.diseno_informe_upload WHERE id = pg_temp.k('u5')),
  'school A off: its uploads are left as they were');

SELECT * FROM finish();
ROLLBACK;
