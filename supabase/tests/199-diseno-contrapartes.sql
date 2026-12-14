-- =============================================================================
-- 199-diseno-contrapartes.sql — Diseño 2027, release 3, part 2: migration
-- 20261213100100_diseno_contrapartes.sql.
--
--   0. catalog: the table, row security, its rule, grants, the identity
--      trigger, every reference and its deletion rule, the one-active key
--      (a stored generated mark inside the table's own key), who may execute
--      each of the 16 functions, fixed search paths; the migration wrote no
--      rows
--   1. the resolution order of PRD 3.2, step by step: Marta → Lucía as the
--      only leader of her community; nobody is their own contraparte (Lucía,
--      a leader a cargo of the 7° A); a role with no community resolves
--      nothing (Elena; Rosa, a leader with no community); a second leader
--      (Inés) makes Marta choose; the choice holds and is made once
--   2. who may assign (Ana, Nora yes; Sofía, Marta, Hugo, Mario no, nothing
--      written); the refusals; an assignment by Ana overrides the choice;
--      event 21 rows for exactly the two people; ended, it falls back; a
--      change tells the contraparte whose assignment ended
--   3. the vía: Ana chooses Pablo; school C, a team of one, resolves only
--      through an admin's assignment
--   4. S13's database half: Diego has no contraparte; diseno_contraparte_waiting
--      writes event 21 rows for exactly Ana and Pablo, once; after the
--      assignment the resolution answers and the notice is no longer due
--   5. the readers: the board tab «Contrapartes», the assigning screen, the
--      view of one diseño, and who gets nothing
--   6. the row rule of DD 8.2
--   7. the entitlement check still answers the release 1 and 2 entitlements
--      (one case each); the legado readers now include the contraparte
--   8. Lucía's role is deactivated: at once she reads nothing, and the
--      resolution moves on
--   9. school A switched off: every function refuses or answers nothing
--  10. deleting a person, a community and the school succeeds
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(150);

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
  PERFORM tests.authenticate_as('d27h_' || p);
END;
$$ LANGUAGE plpgsql;
-- The resolution of a diseño as '<scenario name of the contraparte or ->:<how>'
-- (internal function: called as the owner).
CREATE OR REPLACE FUNCTION pg_temp.res(d text) RETURNS text AS $$
  SELECT COALESCE((SELECT i.p FROM ids i WHERE i.id = r.contraparte_id), '-') || ':' || r.how
    FROM public.diseno_contraparte_resolution(pg_temp.k(d)) r;
$$ LANGUAGE sql;
-- The assignment rows of school s the signed-in person sees.
CREATE OR REPLACE FUNCTION pg_temp.seen_cp(s integer) RETURNS int AS $$
  SELECT count(*)::int FROM public.diseno_contraparte_assignment WHERE school_id = s;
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
  SELECT public.diseno_notice_enqueue(s, 1::smallint, 'diseno_t199', 'o:' || who || ':' || ent || ':' || ref,
                                      pg_temp.uid(who), 'notice', ent, ref, '{}'::jsonb, false);
$$ LANGUAGE sql;
-- The keys of a JSON object, in byte order.
CREATE OR REPLACE FUNCTION pg_temp.keys(j jsonb) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM jsonb_object_keys(j) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.sorted(a text[]) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM unnest(a) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;
-- The board as one line per person: name|waits|label:contraparte:how;...
CREATE OR REPLACE FUNCTION pg_temp.board_lines(b jsonb) RETURNS text[] AS $$
  SELECT ARRAY(
    SELECT (p ->> 'person_name') || '|' || (p ->> 'waits') || '|'
           || (SELECT string_agg((s ->> 'subject_label') || ':' || COALESCE(s ->> 'contraparte_name', '-') || ':' || (s ->> 'how'),
                                 ';' ORDER BY o2)
                 FROM jsonb_array_elements(p -> 'subjects') WITH ORDINALITY AS s2(s, o2))
      FROM jsonb_array_elements(b -> 'people') WITH ORDINALITY AS p2(p, o)
     ORDER BY o);
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- 0. Catalog (26)
-- ---------------------------------------------------------------------------
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment), 'the migration wrote no rows');
SELECT has_table('public'::name, 'diseno_contraparte_assignment'::name, 'the table diseno_contraparte_assignment exists');
SELECT tests.rls_enabled('public', 'diseno_contraparte_assignment');
SELECT is(
  ARRAY(SELECT format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text)
          FROM pg_policy WHERE polrelid = 'public.diseno_contraparte_assignment'::regclass ORDER BY 1),
  ARRAY(SELECT x FROM unnest(ARRAY['diseno_contraparte_assignment_read:r:t:{authenticated}',
                                   'forced_password_change_guard:*:f:{authenticated}']) x ORDER BY 1),
  'one SELECT rule for authenticated and the forced-password-change guard');
SELECT is(
  (SELECT coalesce(array_agg(format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                    a.privilege_type)), '{}'::text[])
     FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.diseno_contraparte_assignment'::regclass
      AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
  ARRAY['authenticated:SELECT'], 'grants: SELECT to authenticated only');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM unnest(ARRAY['anon', 'service_role']) r,
                unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege(r, 'public.diseno_contraparte_assignment', op))
  AND NOT EXISTS (
  SELECT 1 FROM unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege('authenticated', 'public.diseno_contraparte_assignment', op)),
  'no role writes the table directly; anon and service_role hold nothing');
SELECT has_trigger('public', 'diseno_contraparte_assignment', 'diseno_contraparte_assignment_identity',
  'the identity guard is on the table');
SELECT is(
  ARRAY(SELECT f FROM (
          SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)::text AS f
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
           WHERE c.contype = 'f' AND c.conrelid = 'public.diseno_contraparte_assignment'::regclass) fk
         ORDER BY f COLLATE "C"),
  pg_temp.sorted(ARRAY[
    'diseno_contraparte_assignment.assigned_by>profiles:n',
    'diseno_contraparte_assignment.contraparte_id>profiles:c',
    'diseno_contraparte_assignment.ended_by>profiles:n',
    'diseno_contraparte_assignment.realizador_id>profiles:c',
    'diseno_contraparte_assignment.school_id>schools:c']),
  'every reference: the school CASCADE, the person a cargo and the contraparte CASCADE (an access row), who assigned or ended it SET NULL');
SELECT is(
  ARRAY(SELECT format('%s:%s:%s', c.conname,
                      CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                      (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                         FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum))
          FROM pg_constraint c
         WHERE c.conrelid = 'public.diseno_contraparte_assignment'::regclass AND c.contype = 'u'
         ORDER BY c.conname),
  ARRAY['diseno_contraparte_assignment_one_active:immediate:school_id,year,realizador_id,active_mark'],
  'one active assignment per school, year and person a cargo: the named key of the table, checked at once');
SELECT ok((SELECT a.attgenerated = 's' FROM pg_attribute a
            WHERE a.attrelid = 'public.diseno_contraparte_assignment'::regclass AND a.attname = 'active_mark'),
  'active_mark is a stored generated column');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_a_cargo_person(uuid)',                                   false, false),
  ('public.diseno_contraparte_candidates_of(uuid)',                        false, false),
  ('public.diseno_contraparte_resolution(uuid)',                           false, false),
  ('public.diseno_resolve_contraparte(uuid)',                              false, false),
  ('public.diseno_on_contraparte_changed(uuid)',                           false, false),
  ('public.diseno_is_contraparte_of_for(uuid, uuid)',                      false, false),
  ('public.diseno_is_course_contraparte_for(uuid, uuid)',                  false, false),
  ('public.diseno_legado_readers(uuid)',                                   false, false),
  ('public.diseno_notice_check(uuid)',                                     false, false),
  ('public.diseno_is_course_contraparte(uuid)',                            true,  false),
  ('public.diseno_contraparte_assign(integer, integer, uuid, uuid)',       true,  false),
  ('public.diseno_contraparte_choose(uuid, uuid)',                         true,  false),
  ('public.diseno_contraparte_waiting(uuid)',                              true,  false),
  ('public.diseno_contraparte_view(uuid)',                                 true,  false),
  ('public.diseno_contrapartes_school(integer, integer)',                  true,  false),
  ('public.diseno_contraparte_candidates(integer, integer, uuid)',         true,  false);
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

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (919901) on, school B (919902) off,
-- school C (919903) on; the switch rows are written before any role exists.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27h_' || p, 'd27h-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'lucia', 'ines', 'diego', 'elena', 'rosa', 'carla',
                  'sofia', 'nora', 'mario', 'hugo', 'celia', 'carl']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('lucia', 'Lucía Mena'),
  ('ines', 'Inés Rojas'), ('diego', 'Diego Lara'), ('elena', 'Elena Paz'), ('rosa', 'Rosa Díaz'),
  ('carla', 'Carla Núñez'), ('sofia', 'Sofía Bravo'), ('nora', 'Nora Vidal'), ('mario', 'Mario Gil'),
  ('hugo', 'Hugo Sáez'), ('celia', 'Celia Rojas'), ('carl', 'Carlos Peña')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (919901, 'D27H Colegio Los Aromos (pgTAP 199)'),
  (919902, 'D27H Escuela El Maitén (pgTAP 199)'),
  (919903, 'D27H Liceo Las Brisas (pgTAP 199)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919901, true), (919902, false), (919903, true);
-- A database made from structure alone has none of the rows a migration wrote. The functions this file calls
-- read the settings at their built defaults (20261211100000), so it writes the nine setting rows as that
-- migration does, each only when it is missing. On a database built from the migrations the rows are there and
-- this writes nothing.
INSERT INTO public.diseno_setting (key, value) VALUES
  ('cargo_change_passes_promesas', 'true'::jsonb),
  ('ruta_level_readers',           '"legado_readers"'::jsonb),
  ('leaver_reads_before_delivery', 'true'::jsonb),
  ('allow_sustain_consolidado',    'false'::jsonb),
  ('collaborator_scope',           '"school"'::jsonb),
  ('audience_reconocimientos',     'true'::jsonb),
  ('single_directivo_contraparte', '"fne_named"'::jsonb),
  ('combined_min_registros',       '3'::jsonb),
  ('combined_min_people',          '3'::jsonb)
ON CONFLICT (key) DO NOTHING;
-- Two growth communities of school A: C1 (Marta, Carla; led by Lucía) and
-- C2 (Diego; no leader). Elena's role and Rosa's leader role have no community.
INSERT INTO public.growth_communities (id, school_id, name) VALUES
  ('19900000-0000-4000-8000-0000000000c1', 919901, 'D27H Comunidad Uno (pgTAP 199)'),
  ('19900000-0000-4000-8000-0000000000c2', 919901, 'D27H Comunidad Dos (pgTAP 199)');
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, c::uuid, true FROM (VALUES
  ('ana',   'equipo_directivo', 919901,        NULL),
  ('pablo', 'equipo_directivo', 919901,        NULL),
  ('marta', 'docente',          919901,        '19900000-0000-4000-8000-0000000000c1'),
  ('lucia', 'lider_comunidad',  919901,        '19900000-0000-4000-8000-0000000000c1'),
  ('carla', 'docente',          919901,        '19900000-0000-4000-8000-0000000000c1'),
  ('diego', 'docente',          919901,        '19900000-0000-4000-8000-0000000000c2'),
  ('elena', 'docente',          919901,        NULL),
  ('rosa',  'lider_comunidad',  919901,        NULL),
  ('sofia', 'consultor',        NULL::integer, NULL),
  ('nora',  'admin',            NULL::integer, NULL),
  ('mario', 'consultor',        NULL::integer, NULL),
  ('hugo',  'docente',          919902,        NULL),
  ('celia', 'equipo_directivo', 919903,        NULL),
  ('carl',  'docente',          919903,        NULL)) v(p, r, s, c);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 919901, true, 'monitoring'),
  (pg_temp.uid('mario'), 919902, true, 'monitoring');

-- 2027, confirmed (written as the owner). School A: 5 BASICO A (Marta),
-- 6 BASICO B (Elena), 7 BASICO A (Lucía), 1 BASICO C (Diego), the vía
-- Liderazgo (Ana). School B (off): 5 BASICO A (Hugo). School C: the vía
-- Liderazgo (Celia, alone in its equipo directivo).
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  ('19900000-0000-4000-8000-0000000270a0', 919901, 2027, 300, ARRAY['1_basico', '5_basico', '6_basico', '7_basico'],
   '{"1_basico": 1, "5_basico": 1, "6_basico": 1, "7_basico": 1}', 'semestral', 3, true, 'confirmed', '{}', now()),
  ('19900000-0000-4000-8000-0000000270b0', 919902, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2,
   true, 'confirmed', '{}', now()),
  ('19900000-0000-4000-8000-0000000270c0', 919903, 2027, 40, ARRAY['1_basico'], '{"1_basico": 0}', 'trimestral', 2,
   true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
VALUES
  ('19900000-0000-4000-8000-0000000275a0', '19900000-0000-4000-8000-0000000270a0', 919901, 2027, '5_basico', '5 BASICO A', 919990, 'opens'),
  ('19900000-0000-4000-8000-0000000276b0', '19900000-0000-4000-8000-0000000270a0', 919901, 2027, '6_basico', '6 BASICO B', 919990, 'opens'),
  ('19900000-0000-4000-8000-0000000277a0', '19900000-0000-4000-8000-0000000270a0', 919901, 2027, '7_basico', '7 BASICO A', 919990, 'opens'),
  ('19900000-0000-4000-8000-0000000271c0', '19900000-0000-4000-8000-0000000270a0', 919901, 2027, '1_basico', '1 BASICO C', 919990, 'opens'),
  ('19900000-0000-4000-8000-0000000275f0', '19900000-0000-4000-8000-0000000270b0', 919902, 2027, '5_basico', '5 BASICO A', 919990, 'opens');
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT sy::uuid, s, 2027, cy::uuid, area, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('19900000-0000-4000-8000-0000000270a0', 919901, '19900000-0000-4000-8000-0000000275a0', NULL, 'marta', 'Marta Ríos'),
  ('19900000-0000-4000-8000-0000000270a0', 919901, '19900000-0000-4000-8000-0000000276b0', NULL, 'elena', 'Elena Paz'),
  ('19900000-0000-4000-8000-0000000270a0', 919901, '19900000-0000-4000-8000-0000000277a0', NULL, 'lucia', 'Lucía Mena'),
  ('19900000-0000-4000-8000-0000000270a0', 919901, '19900000-0000-4000-8000-0000000271c0', NULL, 'diego', 'Diego Lara'),
  ('19900000-0000-4000-8000-0000000270a0', 919901, NULL, 'liderazgo', 'ana', 'Ana Fuentes'),
  ('19900000-0000-4000-8000-0000000270b0', 919902, '19900000-0000-4000-8000-0000000275f0', NULL, 'hugo', 'Hugo Sáez'),
  ('19900000-0000-4000-8000-0000000270c0', 919903, NULL, 'liderazgo', 'celia', 'Celia Rojas'))
  v(sy, s, cy, area, p, n);
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  ('19900000-0000-4000-8000-000000000d05', 919901, 2027, 'course', '19900000-0000-4000-8000-0000000275a0', NULL, '5 BASICO A', 'job'),
  ('19900000-0000-4000-8000-000000000d06', 919901, 2027, 'course', '19900000-0000-4000-8000-0000000276b0', NULL, '6 BASICO B', 'job'),
  ('19900000-0000-4000-8000-000000000d07', 919901, 2027, 'course', '19900000-0000-4000-8000-0000000277a0', NULL, '7 BASICO A', 'job'),
  ('19900000-0000-4000-8000-000000000d01', 919901, 2027, 'course', '19900000-0000-4000-8000-0000000271c0', NULL, '1 BASICO C', 'job'),
  ('19900000-0000-4000-8000-000000000da1', 919901, 2027, 'via', NULL, 'liderazgo', 'Liderazgo', 'job'),
  ('19900000-0000-4000-8000-000000000db5', 919902, 2027, 'course', '19900000-0000-4000-8000-0000000275f0', NULL, '5 BASICO A', 'job'),
  ('19900000-0000-4000-8000-000000000dc1', 919903, 2027, 'via', NULL, 'liderazgo', 'Liderazgo', 'job');
INSERT INTO k VALUES
  ('d5', '19900000-0000-4000-8000-000000000d05'), ('d6B', '19900000-0000-4000-8000-000000000d06'),
  ('d7', '19900000-0000-4000-8000-000000000d07'), ('d1C', '19900000-0000-4000-8000-000000000d01'),
  ('dLidA', '19900000-0000-4000-8000-000000000da1'), ('dB', '19900000-0000-4000-8000-000000000db5'),
  ('dLidC', '19900000-0000-4000-8000-000000000dc1'), ('C1', '19900000-0000-4000-8000-0000000000c1');

-- ---------------------------------------------------------------------------
-- 1. The resolution order, step by step (16)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.res('d5'), 'lucia:leader', 'Marta → Lucía, the only leader of her community');
SELECT is(pg_temp.res('d7'), '-:none',
  'nobody is their own contraparte: Lucía, the only leader of her community and a cargo of the 7 BASICO A, resolves nothing without an assignment');
SELECT is(pg_temp.res('d6B'), '-:none',
  'a role with no community resolves nothing: Elena has none, and Rosa, a leader with no community, is not her leader');
SELECT is(pg_temp.res('d1C'), '-:none', 'Diego''s community has no leader: nothing');
SELECT pg_temp.as_user('marta');
SELECT ok((v ->> 'contraparte_name') = 'Lucía Mena' AND NOT (v ->> 'must_choose')::boolean
          AND v -> 'candidates' = '[]'::jsonb AND (v ->> 'caller_is_a_cargo')::boolean
          AND NOT (v ->> 'caller_is_contraparte')::boolean,
  'Marta reads that her contraparte is Lucía, with nothing to choose')
FROM (SELECT public.diseno_contraparte_view(pg_temp.k('d5')) AS v) x;
SELECT pg_temp.as_user('lucia');
SELECT ok(public.diseno_can_read_legado(pg_temp.k('d5')) AND NOT public.diseno_can_read_legado(pg_temp.k('d6B'))
          AND public.diseno_is_course_contraparte(pg_temp.k('d5')) AND public.diseno_is_contraparte_of(pg_temp.k('d5'))
          AND NOT public.diseno_is_course_contraparte(pg_temp.k('d6B')),
  'Lucía, once resolved, reads the legado of the 5 BASICO A and not of the 6 BASICO B');
SELECT pg_temp.reset_auth();
-- A second leader of Marta's community.
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
VALUES (pg_temp.uid('ines'), 'lider_comunidad', 919901, pg_temp.k('C1'), true);
SELECT ok(pg_temp.res('d5') = '-:choice_pending' AND (public.diseno_home_card_extra(pg_temp.k('d5')) ->> 'choice_pending')::boolean,
  'S25: a second leader means the home card offers Marta a choice');
SELECT pg_temp.as_user('marta');
SELECT ok((v ->> 'must_choose')::boolean AND v -> 'contraparte_name' = 'null'::jsonb
          AND ARRAY(SELECT c ->> 'name' FROM jsonb_array_elements(v -> 'candidates') c ORDER BY c ->> 'name' COLLATE "C")
              = ARRAY['Inés Rojas', 'Lucía Mena']
          AND (SELECT bool_and(pg_temp.keys(c) = ARRAY['name', 'person_id']) FROM jsonb_array_elements(v -> 'candidates') c),
  'Marta reads that she must choose between Inés and Lucía (id and name only)')
FROM (SELECT public.diseno_contraparte_view(pg_temp.k('d5')) AS v) x;
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('d5'), pg_temp.uid('diego')),
  '22023', 'not_a_candidate', 'Marta cannot choose Diego, who leads none of her communities');
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('d5'), pg_temp.uid('marta')),
  '22023', 'not_a_candidate', 'Marta cannot choose herself');
SELECT pg_temp.as_user('lucia');
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('d5'), pg_temp.uid('lucia')),
  'P0002', 'not_found', 'only the person a cargo chooses: Lucía cannot choose for the 5 BASICO A');
SELECT pg_temp.as_user('marta');
SELECT is(public.diseno_contraparte_choose(pg_temp.k('d5'), pg_temp.uid('lucia')) ->> 'contraparte_name', 'Lucía Mena',
  'Marta chooses Lucía');
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.res('d5') = 'lucia:chosen'
          AND NOT (public.diseno_home_card_extra(pg_temp.k('d5')) ->> 'choice_pending')::boolean
          AND (SELECT chosen_contraparte_id = pg_temp.uid('lucia') AND chosen_at IS NOT NULL
                 FROM public.diseno WHERE id = pg_temp.k('d5')),
  'the choice holds for the course');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('d5'), pg_temp.uid('ines')),
  '55000', 'already_chosen', 'the choice is made once');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE event_type = 'diseno_contraparte'),
  'a choice writes no notice');
SELECT is(pg_temp.res('d7'), 'ines:leader',
  'Lucía, a cargo of the 7 BASICO A, now resolves to the other leader of her community, never herself');

-- ---------------------------------------------------------------------------
-- 2. Who may assign; an assignment overrides; ended, it falls back (28)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('sofia');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('pablo')),
  'P0002', 'not_found', 'Sofía (assigned consultor) cannot assign');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('pablo')),
  'P0002', 'not_found', 'Marta cannot assign');
SELECT pg_temp.as_user('hugo');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('pablo')),
  'P0002', 'not_found', 'Hugo (school B) cannot assign');
SELECT pg_temp.as_user('mario');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('pablo')),
  'P0002', 'not_found', 'Mario (consultor of school B) cannot assign');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE event_type = 'diseno_contraparte'),
  '... nothing written');
SELECT pg_temp.as_user('ana');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('marta')),
  '22023', 'own_contraparte', 'nobody is their own contraparte');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('hugo')),
  '22023', 'person_not_eligible', 'a person with no active role in the school cannot be named');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('carla'), pg_temp.uid('pablo')),
  '22023', 'not_a_cargo', 'Carla is not a person a cargo of the school and year');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2026, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('pablo')),
  '22023', 'bad_year', 'a year before 2027 is refused');
SELECT pg_temp.reset_auth();
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE event_type = 'diseno_contraparte'),
  '... each refusal writes nothing');
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('marta'), pg_temp.uid('pablo')) IS NOT NULL,
  'Ana names Pablo contraparte of Marta');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'asg1', id FROM public.diseno_contraparte_assignment
 WHERE realizador_id = pg_temp.uid('marta') AND ended_at IS NULL;
SELECT is(pg_temp.res('d5'), 'pablo:assigned', 'the assignment by Ana overrides Marta''s choice');
SELECT ok(pg_temp.told('diseno_contraparte', 'cp:' || pg_temp.k('asg1')::text) = ARRAY['marta', 'pablo']
          AND (SELECT bool_and(n.event_no = 21 AND n.channel = 'notice_email' AND n.entitlement = 'contraparte_assignment'
                               AND n.entitlement_ref = pg_temp.k('asg1')::text
                               AND n.payload ->> 'kind' = 'assigned'
                               AND n.payload ->> 'realizador_name' = 'Marta Ríos'
                               AND n.payload ->> 'contraparte_name' = 'Pablo Rey'
                               AND n.payload -> 'subject_labels' = '["5 BASICO A"]'::jsonb
                               AND n.payload ->> 'path' = '/diseno/' || pg_temp.k('d5')::text
                               AND NOT (n.payload ?| ARRAY['level', 'nivel', 'score']))
                 FROM public.diseno_notice n WHERE n.occurrence = 'cp:' || pg_temp.k('asg1')::text)
          AND (SELECT n.payload ->> 'to' FROM public.diseno_notice n
                WHERE n.occurrence = 'cp:' || pg_temp.k('asg1')::text AND n.recipient_id = pg_temp.uid('pablo')) = 'contraparte',
  'event 21 to exactly Marta and Pablo, notice and email: names, the course label and a path; no level');
SELECT is((SELECT count(*)::int FROM public.diseno_notice WHERE event_type = 'diseno_contraparte'), 2,
  '... Ana, who acted, is not told, nor anybody else');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('d5'), pg_temp.uid('ines')),
  '55000', 'contraparte_assigned', 'with an assignment, Marta''s choice would not count: refused');
SELECT pg_temp.as_user('ana');
SELECT is(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('marta'), pg_temp.uid('pablo')), pg_temp.k('asg1'),
  'naming Pablo again returns the same assignment');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 FROM public.diseno_contraparte_assignment)
          AND (SELECT count(*) = 2 FROM public.diseno_notice WHERE event_type = 'diseno_contraparte'),
  '... and writes nothing new');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_contraparte', 'marta', 'cp:' || pg_temp.k('asg1')::text)).id),
  'send', 'contraparte_assignment: Marta''s notice is sent while the assignment is active');
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('marta'), NULL) IS NULL,
  'Ana ends the assignment (no contraparte named)');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT ended_at IS NOT NULL AND end_reason = 'removed' AND ended_by = pg_temp.uid('ana')
                  AND ended_by_name = 'Ana Fuentes' AND active_mark IS NULL
             FROM public.diseno_contraparte_assignment WHERE id = pg_temp.k('asg1'))
          AND pg_temp.res('d5') = 'lucia:chosen',
  '... the row is ended, not deleted, and Marta falls back to her choice, Lucía');
SELECT ok(pg_temp.told('diseno_contraparte', 'cpend:' || pg_temp.k('asg1')::text) = ARRAY['marta', 'pablo']
          AND (SELECT bool_and(n.channel = 'notice' AND n.entitlement = 'contraparte_assignment'
                               AND n.entitlement_ref = pg_temp.k('asg1')::text AND n.payload ->> 'kind' = 'ended')
                 FROM public.diseno_notice n WHERE n.occurrence = 'cpend:' || pg_temp.k('asg1')::text),
  '... Marta and Pablo are told of its end (notice)');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_contraparte', 'marta', 'cp:' || pg_temp.k('asg1')::text)).id),
  'lost:contraparte_assignment', 'the notice of the ended assignment is no longer due');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_contraparte', 'pablo', 'cpend:' || pg_temp.k('asg1')::text)).id),
  'send', 'the notice of its end is due');
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('marta'), pg_temp.uid('ines')) IS NOT NULL,
  'Nora (FNE admin) names Inés');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'asgN', id FROM public.diseno_contraparte_assignment
 WHERE realizador_id = pg_temp.uid('marta') AND ended_at IS NULL;
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('marta'), pg_temp.uid('pablo')) IS NOT NULL,
  'Ana changes it to Pablo');
SELECT pg_temp.reset_auth();
INSERT INTO k SELECT 'asg2', id FROM public.diseno_contraparte_assignment
 WHERE realizador_id = pg_temp.uid('marta') AND ended_at IS NULL;
SELECT ok((SELECT end_reason = 'replaced' AND assigned_by_name = 'Nora Vidal' FROM public.diseno_contraparte_assignment
            WHERE id = pg_temp.k('asgN'))
          AND pg_temp.told('diseno_contraparte', 'cp:' || pg_temp.k('asgN')::text) = ARRAY['ines', 'marta']
          AND pg_temp.told('diseno_contraparte', 'cpend:' || pg_temp.k('asgN')::text) = ARRAY['ines']
          AND pg_temp.told('diseno_contraparte', 'cp:' || pg_temp.k('asg2')::text) = ARRAY['marta', 'pablo']
          AND pg_temp.res('d5') = 'pablo:assigned',
  'a change: Inés is told of the end, Marta and Pablo of the new assignment');
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('marta'), NULL) IS NULL, 'Ana ends it again');
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.res('d5'), 'lucia:chosen', '... Marta falls back to Lucía');

-- ---------------------------------------------------------------------------
-- 3. The vía; a team of one (10)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.res('dLidA'), '-:choice_pending',
  'Ana, responsible of Liderazgo, has a colleague in the equipo directivo to choose');
SELECT pg_temp.as_user('ana');
SELECT ok((v ->> 'must_choose')::boolean AND v ->> 'subject_kind' = 'via'
          AND ARRAY(SELECT c ->> 'name' FROM jsonb_array_elements(v -> 'candidates') c) = ARRAY['Pablo Rey'],
  'Ana reads that she must choose, among Pablo only')
FROM (SELECT public.diseno_contraparte_view(pg_temp.k('dLidA')) AS v) x;
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('dLidA'), pg_temp.uid('marta')),
  '22023', 'not_a_candidate', 'a docente is not a colleague of the equipo directivo');
SELECT is(public.diseno_contraparte_choose(pg_temp.k('dLidA'), pg_temp.uid('pablo')) ->> 'contraparte_name', 'Pablo Rey',
  'S14: Ana chooses Pablo');
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.res('dLidA'), 'pablo:chosen', '... the choice holds');
SELECT is(pg_temp.res('dLidC'), '-:none', 'school C: Celia, alone in the equipo directivo, has nobody to choose');
SELECT pg_temp.as_user('celia');
SELECT ok(v -> 'contraparte_name' = 'null'::jsonb AND NOT (v ->> 'must_choose')::boolean AND v -> 'candidates' = '[]'::jsonb,
  'Celia reads that she has no contraparte and nothing to choose')
FROM (SELECT public.diseno_contraparte_view(pg_temp.k('dLidC')) AS v) x;
SELECT pg_temp.as_user('ana');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919903, 2027, %L, %L)', pg_temp.uid('celia'), pg_temp.uid('carl')),
  'P0002', 'not_found', 'Ana is not of school C: she cannot assign there');
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_contraparte_assign(919903, 2027, pg_temp.uid('celia'), pg_temp.uid('carl')) IS NOT NULL,
  'Nora names Carlos for Celia');
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.res('dLidC'), 'carl:assigned', 'a team of one resolves only through the admin''s assignment');

-- ---------------------------------------------------------------------------
-- 4. S13, database half: Diego has no contraparte (11)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('diego');
SELECT ok(v -> 'contraparte_name' = 'null'::jsonb AND NOT (v ->> 'must_choose')::boolean,
  'Diego reads that he has no contraparte («Tu colegio aún no te ha asignado una contraparte»)')
FROM (SELECT public.diseno_contraparte_view(pg_temp.k('d1C')) AS v) x;
SELECT is(public.diseno_contraparte_waiting(pg_temp.k('d1C')), 2, 'Diego saves a draft: the equipo directivo is told');
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.told('diseno_contraparte', 'sincontraparte:' || pg_temp.k('d1C')::text) = ARRAY['ana', 'pablo']
          AND (SELECT bool_and(n.event_no = 21 AND n.channel = 'notice_email' AND n.entitlement = 'directivo_waiting'
                               AND n.entitlement_ref = pg_temp.k('d1C')::text
                               AND n.payload ->> 'kind' = 'waiting'
                               AND n.payload ->> 'realizador_name' = 'Diego Lara'
                               AND n.payload ->> 'subject_label' = '1 BASICO C'
                               AND n.payload ->> 'path' = '/diseno/' || pg_temp.k('d1C')::text
                               AND NOT (n.payload ?| ARRAY['level', 'nivel', 'score']))
                 FROM public.diseno_notice n WHERE n.occurrence = 'sincontraparte:' || pg_temp.k('d1C')::text),
  'S13: event 21 to exactly Ana and Pablo, notice and email, naming Diego and the course; no level');
SELECT pg_temp.as_user('diego');
SELECT is(public.diseno_contraparte_waiting(pg_temp.k('d1C')), 0, '... once per diseño');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_contraparte_waiting(%L)', pg_temp.k('d1C')),
  'P0002', 'not_found', 'only the person a cargo may say they wait');
SELECT is(public.diseno_contraparte_waiting(pg_temp.k('d5')), 0, 'Marta has a contraparte: nothing written');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_contraparte', 'ana', 'sincontraparte:' || pg_temp.k('d1C')::text)).id),
  'send', 'directivo_waiting: Ana''s notice is due while Diego waits');
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_contraparte_assign(919901, 2027, pg_temp.uid('diego'), pg_temp.uid('lucia')) IS NOT NULL,
  'Ana names Lucía for Diego');
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.res('d1C'), 'lucia:assigned', 'S13: after the assignment the resolution answers');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_contraparte', 'ana', 'sincontraparte:' || pg_temp.k('d1C')::text)).id),
  'lost:directivo_waiting', '... and the notice that he waits is no longer due');
SELECT pg_temp.as_user('diego');
SELECT is(public.diseno_contraparte_waiting(pg_temp.k('d1C')), 0, '... nor written again');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 5. The readers (15)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('sofia');
SELECT is(pg_temp.board_lines(public.diseno_contrapartes_school(919901, 2027)),
  pg_temp.sorted(ARRAY['Ana Fuentes|false|Liderazgo:Pablo Rey:chosen',
                       'Diego Lara|false|1 BASICO C:Lucía Mena:assigned',
                       'Elena Paz|true|6 BASICO B:-:none',
                       'Lucía Mena|false|7 BASICO A:Inés Rojas:leader',
                       'Marta Ríos|false|5 BASICO A:Lucía Mena:chosen']),
  'the board tab «Contrapartes»: every person a cargo, the contraparte of each subject, how, and who waits (Elena)');
SELECT ok(pg_temp.keys(b) = ARRAY['people', 'school_id', 'year']
          AND (SELECT bool_and(pg_temp.keys(p) = ARRAY['assignment', 'person_id', 'person_name', 'subjects', 'waits'])
                 FROM jsonb_array_elements(b -> 'people') p)
          AND (SELECT bool_and(pg_temp.keys(s) = ARRAY['contraparte_id', 'contraparte_name', 'diseno_id', 'how',
                                                      'subject_kind', 'subject_label'])
                 FROM jsonb_array_elements(b -> 'people') p, jsonb_array_elements(p -> 'subjects') s),
  '... its fields, and nothing else')
FROM (SELECT public.diseno_contrapartes_school(919901, 2027) AS b) x;
SELECT ok((SELECT pg_temp.keys(p -> 'assignment') = ARRAY['assigned_at', 'assigned_by_name', 'assignment_id',
                                                         'contraparte_id', 'contraparte_name']
                  AND p -> 'assignment' ->> 'assigned_by_name' = 'Ana Fuentes'
                  AND p -> 'assignment' ->> 'contraparte_name' = 'Lucía Mena'
             FROM jsonb_array_elements(b -> 'people') p WHERE p ->> 'person_name' = 'Diego Lara')
          AND (SELECT p -> 'assignment' = 'null'::jsonb
                 FROM jsonb_array_elements(b -> 'people') p WHERE p ->> 'person_name' = 'Marta Ríos'),
  '... Diego''s active assignment says by whom; Marta has none active')
FROM (SELECT public.diseno_contrapartes_school(919901, 2027) AS b) x;
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_contrapartes_school(919901, 2027) IS NOT NULL, 'Ana (equipo directivo) reads the board tab');
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_contrapartes_school(919901, 2027) IS NOT NULL, 'Nora (FNE admin) reads it');
SELECT pg_temp.as_user('marta');
SELECT ok(public.diseno_contrapartes_school(919901, 2027) IS NULL, 'Marta does not');
SELECT pg_temp.as_user('mario');
SELECT ok(public.diseno_contrapartes_school(919901, 2027) IS NULL, 'Mario (consultor of school B) does not');
SELECT pg_temp.as_user('ana');
SELECT is(ARRAY(SELECT c ->> 'name' FROM jsonb_array_elements(public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('marta')))
                                         WITH ORDINALITY AS t(c, o) ORDER BY o),
  ARRAY(SELECT x FROM unnest(ARRAY['Ana Fuentes', 'Carla Núñez', 'Diego Lara', 'Elena Paz', 'Inés Rojas', 'Lucía Mena',
                                   'Pablo Rey', 'Rosa Díaz']) x ORDER BY x),
  'the assigning screen: every person with an active role in school A but Marta herself');
SELECT ok((SELECT bool_and(pg_temp.keys(c) = ARRAY['name', 'person_id', 'roles'])
             FROM jsonb_array_elements(public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('marta'))) c)
          AND (SELECT c -> 'roles' = '["lider_comunidad"]'::jsonb
                 FROM jsonb_array_elements(public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('marta'))) c
                WHERE c ->> 'name' = 'Lucía Mena'),
  '... id, name and roles only');
SELECT ok(public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('carla')) IS NULL,
  '... nothing for a person who is not a person a cargo');
SELECT pg_temp.as_user('sofia');
SELECT ok(public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('marta')) IS NULL,
  '... nothing for Sofía, who cannot assign');
SELECT pg_temp.as_user('nora');
SELECT ok(jsonb_array_length(public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('marta'))) = 8,
  '... Nora reads it');
SELECT pg_temp.as_user('pablo');
SELECT ok(pg_temp.keys(v) = pg_temp.sorted(ARRAY['diseno_id', 'subject_kind', 'subject_label', 'contraparte_name',
                                                 'caller_is_contraparte', 'caller_is_a_cargo', 'must_choose', 'candidates'])
          AND v ->> 'contraparte_name' = 'Lucía Mena' AND NOT (v ->> 'must_choose')::boolean
          AND v -> 'candidates' = '[]'::jsonb AND NOT (v ->> 'caller_is_a_cargo')::boolean,
  'a legado reader (Pablo, equipo directivo) reads who the contraparte of the 5 BASICO A is, and no choice')
FROM (SELECT public.diseno_contraparte_view(pg_temp.k('d5')) AS v) x;
SELECT pg_temp.as_user('hugo');
SELECT ok(public.diseno_contraparte_view(pg_temp.k('d5')) IS NULL, 'Hugo reads nothing of it');
SELECT pg_temp.as_user('carla');
SELECT ok(public.diseno_contraparte_view(pg_temp.k('d5')) IS NULL, 'nor Carla, of Marta''s community');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 6. The row rule of DD 8.2 (12). School A has 4 rows (Marta: 3 ended;
--    Diego: 1 active, Lucía); school C has 1 (Celia, Carlos).
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('sofia');
SELECT is(pg_temp.seen_cp(919901), 4, 'an overseer (Sofía) reads every row of school A');
SELECT pg_temp.as_user('ana');
SELECT is(pg_temp.seen_cp(919901), 4, 'Ana (equipo directivo) too');
SELECT pg_temp.as_user('marta');
SELECT is(pg_temp.seen_cp(919901), 3, 'Marta reads the rows that name her as person a cargo');
SELECT pg_temp.as_user('ines');
SELECT is(pg_temp.seen_cp(919901), 1, 'Inés reads the row that names her contraparte');
SELECT pg_temp.as_user('lucia');
SELECT is(pg_temp.seen_cp(919901), 1, 'Lucía too');
SELECT pg_temp.as_user('carla');
SELECT ok(pg_temp.seen_cp(919901) = 0 AND pg_temp.seen_cp(919903) = 0, 'Carla reads none');
SELECT pg_temp.as_user('nora');
SELECT ok(pg_temp.seen_cp(919901) = 4 AND pg_temp.seen_cp(919903) = 1, 'Nora reads both schools');
SELECT pg_temp.as_user('celia');
SELECT ok(pg_temp.seen_cp(919903) = 1 AND pg_temp.seen_cp(919901) = 0, 'Celia reads school C only');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format($q$INSERT INTO public.diseno_contraparte_assignment
                             (school_id, year, realizador_id, contraparte_id, assigned_by_name)
                           VALUES (919901, 2027, %L, %L, 'Marta')$q$, pg_temp.uid('marta'), pg_temp.uid('carla')),
  '42501', NULL, 'nobody writes the table directly');
SELECT pg_temp.reset_auth();
SELECT throws_ok(format($q$INSERT INTO public.diseno_contraparte_assignment
                             (school_id, year, realizador_id, contraparte_id, assigned_by_name)
                           VALUES (919901, 2027, %L, %L, 'Dueño')$q$, pg_temp.uid('diego'), pg_temp.uid('pablo')),
  '23505', NULL, 'owner: a second active assignment for Diego hits the key');
SELECT throws_ok(format($q$INSERT INTO public.diseno_contraparte_assignment
                             (school_id, year, realizador_id, contraparte_id, assigned_by_name)
                           VALUES (919901, 2027, %L, %L, 'Dueño')$q$, pg_temp.uid('elena'), pg_temp.uid('elena')),
  '23514', NULL, 'owner: a person as their own contraparte is refused by the CHECK');
SELECT throws_ok(format('UPDATE public.diseno_contraparte_assignment SET contraparte_id = %L WHERE realizador_id = %L AND ended_at IS NULL',
                        pg_temp.uid('pablo'), pg_temp.uid('diego')),
  '55000', 'identity_frozen', 'owner: the people of an assignment never change');

-- ---------------------------------------------------------------------------
-- 7. The entitlement check; the legado readers (8)
-- ---------------------------------------------------------------------------
INSERT INTO k VALUES ('n_dir', pg_temp.enq(919901, 'ana', 'school_directivo', '919901'));
INSERT INTO k VALUES ('n_inf', pg_temp.enq(919901, 'ana', 'informe_person', '19900000-0000-4000-8000-00000000ffff'));
INSERT INTO k VALUES ('n_fne', pg_temp.enq(919901, 'sofia', 'fne_loader', '919901'));
INSERT INTO k VALUES ('n_cargo', pg_temp.enq(919901, 'marta', 'a_cargo', pg_temp.k('d5')::text));
INSERT INTO k VALUES ('n_leg', pg_temp.enq(919901, 'sofia', 'legado_reader', pg_temp.k('d5')::text));
INSERT INTO k VALUES ('n_unk', pg_temp.enq(919901, 'ana', 'zz_unknown', '919901'));
SELECT is(public.diseno_notice_check(pg_temp.k('n_dir')), 'send', 'school_directivo still answers as before');
SELECT is(public.diseno_notice_check(pg_temp.k('n_inf')), 'lost:informe_person', 'informe_person still answers as before');
SELECT is(public.diseno_notice_check(pg_temp.k('n_fne')), 'send', 'fne_loader still answers as before');
SELECT is(public.diseno_notice_check(pg_temp.k('n_cargo')), 'send', 'a_cargo still answers as before');
SELECT is(public.diseno_notice_check(pg_temp.k('n_leg')), 'send', 'legado_reader still answers as before');
SELECT is(public.diseno_notice_check(pg_temp.k('n_unk')), 'lost:unknown_kind', 'an unknown entitlement is still lost:unknown_kind');
SELECT ok((SELECT count(*) = 1 AND bool_and(lr.entitlement = 'legado_reader')
             FROM public.diseno_legado_readers(pg_temp.k('d5')) lr WHERE lr.person_id = pg_temp.uid('lucia'))
          AND (SELECT count(*) = 1 AND bool_and(lr.entitlement = 'a_cargo')
                 FROM public.diseno_legado_readers(pg_temp.k('d5')) lr WHERE lr.person_id = pg_temp.uid('marta'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_legado_readers(pg_temp.k('d6B')) lr
                           WHERE lr.person_id = pg_temp.uid('lucia')),
  'the legado readers of the 5 BASICO A now include its contraparte (event 3); not those of the 6 BASICO B');
SELECT is((SELECT count(*)::int FROM public.diseno_legado_readers(pg_temp.k('dLidA')) lr WHERE lr.person_id = pg_temp.uid('pablo')),
  1, 'a contraparte who also oversees the school is listed once');

-- ---------------------------------------------------------------------------
-- 8. Lucía's role is deactivated (3)
-- ---------------------------------------------------------------------------
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('lucia') AND school_id = 919901;
SELECT pg_temp.as_user('lucia');
SELECT ok(NOT public.diseno_can_read_legado(pg_temp.k('d5')) AND NOT public.diseno_can_read_legado(pg_temp.k('d1C'))
          AND NOT public.diseno_is_course_contraparte(pg_temp.k('d5')) AND pg_temp.seen_cp(919901) = 0,
  'the moment her role is deactivated, Lucía reads no legado and no assignment of school A');
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.res('d5'), 'ines:leader', 'Marta''s choice no longer qualifies: the remaining leader, Inés');
SELECT is(pg_temp.res('d1C'), '-:none', 'Diego''s assigned contraparte has no role in the school: nobody');

-- ---------------------------------------------------------------------------
-- 9. School A switched off (11)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ines');
SELECT ok(public.diseno_is_contraparte_of(pg_temp.k('d5')), 'while school A is on, Inés is a contraparte of the 5 BASICO A');
SELECT pg_temp.reset_auth();
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919901;
SELECT pg_temp.as_user('ana');
SELECT throws_ok(format('SELECT public.diseno_contraparte_assign(919901, 2027, %L, %L)', pg_temp.uid('marta'), pg_temp.uid('pablo')),
  'P0002', 'not_found', 'school A off: Ana cannot assign');
SELECT ok(public.diseno_contraparte_view(pg_temp.k('d5')) IS NULL
          AND public.diseno_contrapartes_school(919901, 2027) IS NULL
          AND public.diseno_contraparte_candidates(919901, 2027, pg_temp.uid('marta')) IS NULL
          AND pg_temp.seen_cp(919901) = 0,
  '... and reads nothing of it');
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_contraparte_choose(%L, %L)', pg_temp.k('d5'), pg_temp.uid('ines')),
  'P0002', 'not_found', '... Marta cannot choose');
SELECT pg_temp.as_user('diego');
SELECT throws_ok(format('SELECT public.diseno_contraparte_waiting(%L)', pg_temp.k('d1C')),
  'P0002', 'not_found', '... Diego cannot tell that he waits');
SELECT pg_temp.as_user('ines');
SELECT ok(NOT public.diseno_is_course_contraparte(pg_temp.k('d5')) AND NOT public.diseno_can_read_legado(pg_temp.k('d5')),
  '... Inés is nobody''s contraparte there');
SELECT ok(NOT public.diseno_is_contraparte_of(pg_temp.k('d5')),
  'blocker 3: ... and diseno_is_contraparte_of answers false for a diseño of a school switched off, as for one that does not exist');
SELECT pg_temp.as_user('nora');
SELECT ok(public.diseno_contrapartes_school(919901, 2027) IS NULL AND pg_temp.seen_cp(919901) = 0,
  '... nor does Nora read anything');
SELECT pg_temp.as_user('mario');
SELECT ok(public.diseno_contrapartes_school(919902, 2027) IS NULL, 'school B, off all along: Mario reads nothing');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_contraparte', 'pablo', 'cpend:' || pg_temp.k('asg1')::text)).id),
  'defer:off', '... an unsent notice waits');
-- Blocker 2 (lock order): the two writers of a contraparte lock the diseño
-- rows (FOR NO KEY UPDATE) before they write anything and before the promesa
-- step; the act and the save on a promesa take the same diseño row first
-- (test 200). A concurrent pair cannot run in pgTAP; the order is proved on
-- the functions' text.
SELECT ok((SELECT position('FOR NO KEY UPDATE OF d' IN p.prosrc) > 0
                  AND position('FOR NO KEY UPDATE OF d' IN p.prosrc)
                      < position('UPDATE public.diseno_contraparte_assignment' IN p.prosrc)
                  AND position('FOR NO KEY UPDATE OF d' IN p.prosrc)
                      < position('INSERT INTO public.diseno_contraparte_assignment' IN p.prosrc)
                  AND position('FOR NO KEY UPDATE OF d' IN p.prosrc)
                      < position('diseno_on_contraparte_changed' IN p.prosrc)
             FROM pg_proc p WHERE p.oid = 'public.diseno_contraparte_assign(integer, integer, uuid, uuid)'::regprocedure)
          AND (SELECT position('FOR NO KEY UPDATE' IN p.prosrc) > 0
                      AND position('FOR NO KEY UPDATE' IN p.prosrc) < position('UPDATE public.diseno d' IN p.prosrc)
                      AND position('FOR NO KEY UPDATE' IN p.prosrc) < position('diseno_on_contraparte_changed' IN p.prosrc)
                 FROM pg_proc p WHERE p.oid = 'public.diseno_contraparte_choose(uuid, uuid)'::regprocedure),
  'blocker 2: assigning and choosing a contraparte lock the diseño rows first, before any write and before the promesas move');

-- ---------------------------------------------------------------------------
-- 10. Deletions that work today keep working (10)
-- ---------------------------------------------------------------------------
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('ana')),
  'deleting Ana''s profile (who assigned and ended assignments) succeeds');
SELECT ok((SELECT count(*) = 3 FROM public.diseno_contraparte_assignment
            WHERE assigned_by IS NULL AND assigned_by_name = 'Ana Fuentes')
          AND (SELECT count(*) = 3 FROM public.diseno_contraparte_assignment
                WHERE ended_by IS NULL AND ended_by_name = 'Ana Fuentes'),
  '... the rows keep her name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('ines')),
  'deleting Inés''s profile (contraparte of an ended assignment) succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment WHERE id = pg_temp.k('asgN'))
          AND (SELECT count(*) = 3 FROM public.diseno_contraparte_assignment WHERE school_id = 919901),
  '... her access row went with her');
SELECT lives_ok(format('DELETE FROM public.growth_communities WHERE id = %L', pg_temp.k('C1')),
  'deleting Marta''s growth community succeeds');
SELECT is(pg_temp.res('d5'), '-:none', '... Marta now belongs to no community: nobody resolves');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 919901', 'deleting school A succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment WHERE school_id = 919901)
          AND NOT EXISTS (SELECT 1 FROM public.diseno WHERE school_id = 919901)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 919901),
  '... its assignments, diseños and notices went with it');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 919903', 'deleting school C succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment WHERE school_id IN (919901, 919902, 919903)),
  '... no assignment of the three schools is left');

SELECT * FROM finish();
ROLLBACK;
