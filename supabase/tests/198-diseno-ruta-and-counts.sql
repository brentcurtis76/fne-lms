-- =============================================================================
-- 198-diseno-ruta-and-counts.sql — Diseño 2027, release 3, part 1: migration
-- 20261213100000_diseno_ruta_and_counts.sql.
--
--   0. catalog: the two tables, row security, rules, grants, references,
--      keys, who may execute each of the 14 functions, fixed search paths,
--      the result columns of the levels and the counts; the migration wrote
--      no rows
--   1. the key of a práctica (lower case, accents folded, spaces collapsed)
--   2. the ruta basis release 2 fixed when each diseño opened
--   3. the ruta (S5b, S6b DB half): Marta (a cargo), Ana (overseer) and Sofía
--      (consultor) read the 5° A's map, Carla, Diego, Hugo and Mario get
--      nothing; two modules with one key in a snapshot are left out and only
--      Nora (admin) gets them as «sin correspondencia»; the 1° C (no
--      registros) gets the prácticas of the rubric published for its grade
--      and no level; a vía without a basis gets it fixed once on the first
--      read; the diseño of a school vía shows that vía only
--   4. the levels: newest completed 2026 registro, floor(score / 25 + 0.5),
--      a registro assigned in 2027 ignored; the same readers; the setting
--      ruta_level_readers = a_cargo_only narrows them to the person a cargo
--   5. the map and the alias: only an admin writes them; a map row brings a
--      colliding module into the ruta and the levels; an alias joins a
--      renamed práctica; their refusals
--   6. diseno_practica_in_ruta (internal, for the promesa functions)
--   7. the combined counts (S18 DB half): Lucía gets her community's rows; a
--      práctica with fewer than three registros from three people is
--      protected with every count NULL; the difference rule hides one row
--      against the school row and one against another community (and each
--      shows once the difference is gone); a registro completed by an admin
--      with no verified contributor, one answered by a non-assignee and one
--      assigned in 2027 count nowhere; no name, course, registro id or score
--      in any column; Diego, Hugo, Mario and Carla get nothing; the threshold
--      comes from the settings; the communities a person may ask for
--   8. school A switched off: every function answers nothing
--   9. today's rubric, registro, result, community and role tables carry no
--      trigger or rule of this migration; deleting a registro, a community and
--      the person who wrote map and alias rows still works
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(106);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE TEMP TABLE k (name text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON k TO anon, authenticated, service_role;
-- What each signed-in person got back (written by them, read as postgres).
CREATE TEMP TABLE rj (name text PRIMARY KEY, j jsonb) ON COMMIT DROP;
GRANT SELECT, INSERT ON rj TO authenticated;
CREATE TEMP TABLE lvl (who text, practica_key text, nivel smallint, registered_month date) ON COMMIT DROP;
GRANT SELECT, INSERT ON lvl TO authenticated;
CREATE TEMP TABLE cc (who text, area text, proceso_name text, practica_name text, practica_key text, protected boolean,
                      n0 integer, n1 integer, n2 integer, n3 integer, n4 integer) ON COMMIT DROP;
GRANT SELECT, INSERT ON cc TO authenticated;
CREATE TEMP TABLE cm (who text, community_id uuid, community_name text) ON COMMIT DROP;
GRANT SELECT, INSERT ON cm TO authenticated;
CREATE TEMP TABLE ask (who text, a boolean) ON COMMIT DROP;
GRANT SELECT, INSERT ON ask TO authenticated;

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
  PERFORM tests.authenticate_as('d27r_' || p);
END;
$$ LANGUAGE plpgsql;
-- The keys of a JSON object, in byte order.
CREATE OR REPLACE FUNCTION pg_temp.keys(j jsonb) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM jsonb_object_keys(j) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;
-- A text array sorted in byte order.
CREATE OR REPLACE FUNCTION pg_temp.srt(a text[]) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM unnest(a) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;
-- The práctica keys of a stored ruta, in the ruta's order.
CREATE OR REPLACE FUNCTION pg_temp.pkeys(n text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x.p ->> 'practica_key'
                 FROM rj, jsonb_array_elements(rj.j -> 'practicas') WITH ORDINALITY AS x(p, o)
                WHERE rj.name = n ORDER BY x.o);
$$ LANGUAGE sql;
-- The vías of a stored ruta as area:basis, in the ruta's order.
CREATE OR REPLACE FUNCTION pg_temp.vias(n text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT (x.v ->> 'area') || ':' || COALESCE(x.v ->> 'basis', '-')
                 FROM rj, jsonb_array_elements(rj.j -> 'vias') WITH ORDINALITY AS x(v, o)
                WHERE rj.name = n ORDER BY x.o);
$$ LANGUAGE sql;
-- One práctica of a stored ruta, by module.
CREATE OR REPLACE FUNCTION pg_temp.prac(n text, m text) RETURNS jsonb AS $$
  SELECT x.p FROM rj, jsonb_array_elements(rj.j -> 'practicas') AS x(p)
   WHERE rj.name = n AND x.p ->> 'module_id' = pg_temp.k(m)::text;
$$ LANGUAGE sql;
-- The levels a person got, as key:nivel:month, sorted.
CREATE OR REPLACE FUNCTION pg_temp.lv(w text) RETURNS text[] AS $$
  SELECT pg_temp.srt(ARRAY(SELECT format('%s:%s:%s', practica_key, nivel, registered_month) FROM lvl
                             WHERE who = w));
$$ LANGUAGE sql;
-- The counts a person got, as key|protected|n0|n1|n2|n3|n4, sorted.
CREATE OR REPLACE FUNCTION pg_temp.cn(w text) RETURNS text[] AS $$
  SELECT pg_temp.srt(ARRAY(SELECT format('%s|%s|%s|%s|%s|%s|%s', practica_key, protected, n0, n1, n2, n3, n4) FROM cc
                             WHERE who = w));
$$ LANGUAGE sql;
-- A rubric module with one rubric indicator (five level texts) and the
-- expected level per year a registro must never show.
CREATE OR REPLACE FUNCTION pg_temp.md(m text, nm text, ord integer) RETURNS jsonb AS $$
  SELECT jsonb_build_object(
    'id', pg_temp.k(m), 'name', nm, 'display_order', ord,
    'indicators', jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(), 'name', 'Criterios claros', 'category', 'profundidad', 'display_order', 1,
      'level_0_descriptor', btrim(nm) || ' nivel 0', 'level_1_descriptor', btrim(nm) || ' nivel 1',
      'level_2_descriptor', btrim(nm) || ' nivel 2', 'level_3_descriptor', btrim(nm) || ' nivel 3',
      'level_4_descriptor', btrim(nm) || ' nivel 4', 'expectations', jsonb_build_object('2', 3))));
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.obj(nm text, ord integer, mods jsonb) RETURNS jsonb AS $$
  SELECT jsonb_build_object('id', gen_random_uuid(), 'name', nm, 'display_order', ord, 'modules', mods);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.sc(m text, s numeric) RETURNS jsonb AS $$
  SELECT jsonb_build_object('moduleId', pg_temp.k(m), 'moduleName', m, 'moduleScore', s, 'moduleWeight', 1,
                            'indicators', '[]'::jsonb);
$$ LANGUAGE sql;
-- A completed registro of school A with its result row.
CREATE OR REPLACE FUNCTION pg_temp.reg(i text, snap text, course uuid, assigned timestamptz, done timestamptz,
                                       scores jsonb) RETURNS void AS $$
  INSERT INTO public.assessment_instances
    (id, template_snapshot_id, school_id, course_structure_id, transformation_year, status, assigned_at, completed_at)
  VALUES (pg_temp.k(i), pg_temp.k(snap), 919801, course, 2, 'completed', assigned, done);
  INSERT INTO public.assessment_instance_results (instance_id, module_scores, calculated_at)
  VALUES (pg_temp.k(i), scores, done + interval '1 hour');
$$ LANGUAGE sql;
-- An assignee of a registro, and (when answered) one answer by a person.
CREATE OR REPLACE FUNCTION pg_temp.assignee(i text, who text) RETURNS void AS $$
  INSERT INTO public.assessment_instance_assignees (instance_id, user_id) VALUES (pg_temp.k(i), pg_temp.uid(who));
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.answer(i text, who text) RETURNS void AS $$
  INSERT INTO public.assessment_responses (instance_id, indicator_id, profundity_level, responded_by)
  VALUES (pg_temp.k(i), gen_random_uuid(), 2, pg_temp.uid(who));
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- Identifiers (invented)
-- ---------------------------------------------------------------------------
INSERT INTO k VALUES
  ('gen', '19800000-0000-4000-8000-000000000001'),
  ('CL',  '19800000-0000-4000-8000-0000000000c1'), ('CO', '19800000-0000-4000-8000-0000000000c2'),
  ('ctx', '19800000-0000-4000-8000-0000000000a0'), ('5A', '19800000-0000-4000-8000-0000000005a0'),
  ('TE1', '19800000-0000-4000-8000-00000000e001'), ('TE2', '19800000-0000-4000-8000-00000000e002'),
  ('TA5', '19800000-0000-4000-8000-00000000a005'), ('TA1', '19800000-0000-4000-8000-00000000a001'),
  ('TL',  '19800000-0000-4000-8000-00000000b001'), ('TEG1', '19800000-0000-4000-8000-00000000e011'),
  ('S1',  '19800000-0000-4000-8000-0000000f0001'), ('S2', '19800000-0000-4000-8000-0000000f0002'),
  ('S2b', '19800000-0000-4000-8000-0000000f0003'), ('SA', '19800000-0000-4000-8000-0000000f0005'),
  ('SA1', '19800000-0000-4000-8000-0000000f0006'), ('SL', '19800000-0000-4000-8000-0000000f0007'),
  ('SEG1', '19800000-0000-4000-8000-0000000f0008'), ('SEG1b', '19800000-0000-4000-8000-0000000f0009'),
  ('m1', '19800000-0000-4000-8000-0000000d0011'), ('m2', '19800000-0000-4000-8000-0000000d0012'),
  ('m3', '19800000-0000-4000-8000-0000000d0013'), ('m4', '19800000-0000-4000-8000-0000000d0014'),
  ('n1', '19800000-0000-4000-8000-0000000d0021'), ('n2', '19800000-0000-4000-8000-0000000d0022'),
  ('n3', '19800000-0000-4000-8000-0000000d0023'), ('n4', '19800000-0000-4000-8000-0000000d0024'),
  ('a1', '19800000-0000-4000-8000-0000000d0051'), ('a2', '19800000-0000-4000-8000-0000000d0052'),
  ('a3', '19800000-0000-4000-8000-0000000d0053'), ('a4', '19800000-0000-4000-8000-0000000d0054'),
  ('b1', '19800000-0000-4000-8000-0000000d0061'), ('b2', '19800000-0000-4000-8000-0000000d0062'),
  ('l1', '19800000-0000-4000-8000-0000000d0071'), ('g1', '19800000-0000-4000-8000-0000000d0081'),
  ('g2', '19800000-0000-4000-8000-0000000d0082'),
  ('i51', '19800000-0000-4000-8000-000000000151'), ('i52', '19800000-0000-4000-8000-000000000152'),
  ('i53', '19800000-0000-4000-8000-000000000153'),
  ('r1', '19800000-0000-4000-8000-000000000201'), ('r2', '19800000-0000-4000-8000-000000000202'),
  ('r3', '19800000-0000-4000-8000-000000000203'), ('r4', '19800000-0000-4000-8000-000000000204'),
  ('r6', '19800000-0000-4000-8000-000000000206'), ('r7', '19800000-0000-4000-8000-000000000207'),
  ('r8', '19800000-0000-4000-8000-000000000208'), ('r9', '19800000-0000-4000-8000-000000000209'),
  ('r11', '19800000-0000-4000-8000-000000000211'),
  ('x1', '19800000-0000-4000-8000-000000000301'), ('x2', '19800000-0000-4000-8000-000000000302'),
  ('yA', '19800000-0000-4000-8000-0000000270a0'),
  ('5A27', '19800000-0000-4000-8000-0000000275a0'), ('1C27', '19800000-0000-4000-8000-0000000271c0');

-- ---------------------------------------------------------------------------
-- 0. Catalog (28)
-- ---------------------------------------------------------------------------
SELECT ok((SELECT count(*) = 0 FROM public.diseno_practica_map) AND (SELECT count(*) = 0 FROM public.diseno_practica_alias),
  'the migration wrote no rows');
CREATE TEMP TABLE tb (t text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO tb VALUES ('diseno_practica_alias'), ('diseno_practica_map');
SELECT has_table('public'::name, t::name, format('the table %s exists', t)) FROM tb ORDER BY t;
SELECT tests.rls_enabled('public', t) FROM tb ORDER BY t;
SELECT is(
  ARRAY(SELECT format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text)
          FROM pg_policy WHERE polrelid = ('public.' || tb.t)::regclass ORDER BY 1),
  ARRAY(SELECT x FROM unnest(ARRAY[tb.t || '_read:r:t:{authenticated}', 'forced_password_change_guard:*:f:{authenticated}']) x
         ORDER BY 1),
  format('%s: one SELECT rule for authenticated (reference data) and the forced-password-change guard', tb.t))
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
  'no role writes the two tables directly; anon and service_role hold nothing');
SELECT is(
  ARRAY(SELECT f FROM (
          SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)::text AS f
            FROM pg_constraint c
            JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
           WHERE c.contype = 'f' AND c.conrelid IN (SELECT ('public.' || t)::regclass FROM tb)) fk
         ORDER BY f COLLATE "C"),
  ARRAY['diseno_practica_alias.created_by>profiles:n', 'diseno_practica_alias.updated_by>profiles:n',
        'diseno_practica_map.created_by>profiles:n', 'diseno_practica_map.updated_by>profiles:n'],
  'the only references are people, SET NULL (snapshots and modules are plain copies)');
SELECT ok(
  pg_temp.srt(ARRAY(SELECT format('%s:%s:%s', c.conrelid::regclass, c.contype,
                      (SELECT string_agg(a.attname, ',' ORDER BY k2.ord)
                         FROM unnest(c.conkey) WITH ORDINALITY AS k2(attnum, ord)
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k2.attnum))
          FROM pg_constraint c
         WHERE c.conrelid IN (SELECT ('public.' || t)::regclass FROM tb) AND c.contype IN ('p', 'u')))
    = ARRAY['diseno_practica_alias:p:alias_key', 'diseno_practica_map:p:template_snapshot_id,module_id']
  AND (SELECT count(*) FROM pg_index i WHERE i.indisunique AND i.indrelid IN (SELECT ('public.' || t)::regclass FROM tb)) = 2,
  'keys: one map row per snapshot and module, one alias per key, declared in the tables; no other unique key');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean, definer boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_practica_key(text, text)',                        true,  true,  false),
  ('public.diseno_snapshot_practicas(uuid)',                        false, false, true),
  ('public.diseno_ruta_areas(uuid)',                                false, false, true),
  ('public.diseno_ruta_basis_fix(uuid)',                            false, false, true),
  ('public.diseno_ruta_rows(uuid)',                                 false, false, true),
  ('public.diseno_ruta(uuid)',                                      true,  false, true),
  ('public.diseno_ruta_levels(uuid)',                               true,  false, true),
  ('public.diseno_practica_in_ruta(uuid, text)',                    false, false, true),
  ('public.diseno_combined_can_ask_for(uuid, integer, uuid)',       false, false, true),
  ('public.diseno_combined_can_ask(integer, uuid)',                 true,  false, true),
  ('public.diseno_combined_counts(integer, integer, uuid)',         true,  false, true),
  ('public.diseno_combined_communities(integer)',                   true,  false, true),
  ('public.diseno_practica_map_set(uuid, uuid, text)',              true,  false, true),
  ('public.diseno_practica_alias_set(text, text)',                  true,  false, true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND has_function_privilege('service_role', f.sig, 'EXECUTE') = f.svc_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure) = f.definer
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: definer=%s, search path pinned, EXECUTE authenticated=%s service_role=%s and nobody else',
         f.sig, f.definer, f.auth_x, f.svc_x))
FROM fn f ORDER BY f.sig;
SELECT is(pg_get_function_result('public.diseno_combined_counts(integer, integer, uuid)'::regprocedure),
  'TABLE(area text, proceso_name text, practica_name text, practica_key text, protected boolean, n0 integer, n1 integer, n2 integer, n3 integer, n4 integer)',
  'the counts carry the vía, the names, the key, protected and five counts: nothing else');
SELECT is(pg_get_function_result('public.diseno_ruta_levels(uuid)'::regprocedure),
  'TABLE(practica_key text, nivel smallint, registered_month date)',
  'only the level and the month leave diseno_ruta_levels');

-- ---------------------------------------------------------------------------
-- 1. The key of a práctica (4)
-- ---------------------------------------------------------------------------
SELECT is(public.diseno_practica_key('evaluacion', '  Construcción  de   RÚBRICAS '), 'evaluacion:construccion de rubricas',
  'the key: lower case, accents folded, spaces collapsed and trimmed');
SELECT is(public.diseno_practica_key('familias', 'Participación' || chr(160) || 'de las  FAMILIAS'),
  'familias:participacion de las familias', 'a no-break space counts as a space');
SELECT ok(public.diseno_practica_key('evaluacion', '   ') IS NULL AND public.diseno_practica_key(NULL, 'x') IS NULL
          AND public.diseno_practica_key('evaluacion', NULL) IS NULL,
  'no key for an empty name or vía');

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (919801) on, school B (919802) off; the
-- switch rows are written before any role exists.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27r_' || p, 'd27r-' || p || '@example.test')
FROM unnest(ARRAY['marta', 'tomas', 'elena', 'irene', 'bruno', 'lucia', 'raul', 'carla', 'diego', 'ana', 'pablo',
                  'sofia', 'mario', 'nora', 'hugo']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('marta', 'Marta Ríos'), ('tomas', 'Tomás Vera'), ('elena', 'Elena Paz'), ('irene', 'Irene Soto'),
  ('bruno', 'Bruno Lagos'), ('lucia', 'Lucía Mena'), ('raul', 'Raúl Pinto'), ('carla', 'Carla Núñez'),
  ('diego', 'Diego Lara'), ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('sofia', 'Sofía Bravo'),
  ('mario', 'Mario Gil'), ('nora', 'Nora Vidal'), ('hugo', 'Hugo Sáez')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

SELECT pg_temp.as_user('marta');
SELECT is(public.diseno_practica_key('aprendizaje', 'Ñuble Ü'), 'aprendizaje:nuble u',
  'a signed-in person may compute a key (it reveals nothing)');
SELECT pg_temp.reset_auth();

INSERT INTO public.schools (id, name) VALUES
  (919801, 'D27R Colegio Los Aromos (pgTAP 198)'),
  (919802, 'D27R Escuela El Maitén (pgTAP 198)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919801, true), (919802, false);
-- A database made from structure alone has none of the rows a migration wrote. This file reads the settings
-- ruta_level_readers, combined_min_registros and combined_min_people at their built defaults (20261211100000)
-- and changes two of them for a check, so it writes the nine setting rows as that migration does, each only when
-- it is missing. On a database built from the migrations the rows are there and this writes nothing.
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
INSERT INTO public.generations (id, school_id, name) VALUES (pg_temp.k('gen'), 919801, 'D27R Generación (pgTAP 198)');
INSERT INTO public.growth_communities (id, generation_id, school_id, name) VALUES
  (pg_temp.k('CL'), pg_temp.k('gen'), 919801, 'D27R Comunidad Aromos Norte'),
  (pg_temp.k('CO'), pg_temp.k('gen'), 919801, 'D27R Comunidad Aromos Sur');
-- Lucía's community (Norte): Marta, Tomás, Carla, Raúl, Bruno, Irene. The
-- other community (Sur): Diego, Elena, Irene. Pablo and Ana: no community.
INSERT INTO public.user_roles (user_id, role_type, school_id, generation_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, g, c, true FROM (VALUES
  ('ana',   'equipo_directivo', 919801, NULL::uuid, NULL::uuid),
  ('pablo', 'equipo_directivo', 919801, NULL, NULL),
  ('marta', 'docente',          919801, NULL, pg_temp.k('CL')),
  ('tomas', 'docente',          919801, NULL, pg_temp.k('CL')),
  ('carla', 'docente',          919801, NULL, pg_temp.k('CL')),
  ('raul',  'docente',          919801, NULL, pg_temp.k('CL')),
  ('bruno', 'docente',          919801, NULL, pg_temp.k('CL')),
  ('bruno', 'lider_generacion', 919801, pg_temp.k('gen'), NULL),
  ('irene', 'docente',          919801, NULL, pg_temp.k('CL')),
  ('irene', 'docente',          919801, NULL, pg_temp.k('CO')),
  ('lucia', 'lider_comunidad',  919801, NULL, pg_temp.k('CL')),
  ('diego', 'docente',          919801, NULL, pg_temp.k('CO')),
  ('elena', 'docente',          919801, NULL, pg_temp.k('CO')),
  ('sofia', 'consultor',        NULL::integer, NULL, NULL),
  ('mario', 'consultor',        NULL::integer, NULL, NULL),
  ('nora',  'admin',            NULL::integer, NULL, NULL),
  ('hugo',  'docente',          919802, NULL, NULL)) v(p, r, s, g, c);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 919801, true, 'monitoring'),
  (pg_temp.uid('mario'), 919802, true, 'monitoring');

INSERT INTO public.ab_grades (id, name, sort_order) VALUES
  (919895, 'Grade 198 quinto', 919895), (919891, 'Grade 198 primero', 919891);

-- 2026: the 5 BASICO A of school A.
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, subjects_per_level, implementation_year_2026, period_system)
VALUES (pg_temp.k('ctx'), 919801, 300, ARRAY['5_basico'], '{"5_basico": 1}', NULL, 2, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name)
VALUES (pg_temp.k('5A'), 919801, pg_temp.k('ctx'), '5_basico', 919895, '5 BASICO A');

-- The rubrics. Evaluación of the 5th grade in two versions (TE1, then TE2,
-- whose snapshot renames «Retroalimentación oportuna»); in both, two modules
-- whose names give one key («Autoevaluación»). Aprendizaje of the 5th grade
-- (the counts), Aprendizaje of the 1st grade (a flat, older snapshot),
-- Liderazgo (a school vía, no grade).
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  (pg_temp.k('TE1'), 'evaluacion',  '198.1', 'D27R Evaluación v1 (pgTAP 198)', 'published', 919895),
  (pg_temp.k('TE2'), 'evaluacion',  '198.2', 'D27R Evaluación v2 (pgTAP 198)', 'published', 919895),
  (pg_temp.k('TA5'), 'aprendizaje', '198.1', 'D27R Aprendizaje quinto (pgTAP 198)', 'published', 919895),
  (pg_temp.k('TA1'), 'aprendizaje', '198.1', 'D27R Aprendizaje primero (pgTAP 198)', 'published', 919891),
  (pg_temp.k('TL'),  'liderazgo',   '198.1', 'D27R Liderazgo (pgTAP 198)', 'published', NULL);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('S1'), pg_temp.k('TE1'), '198.1', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Diseño de la evaluación', 1,
                  jsonb_build_array(pg_temp.md('m1', 'Construcción  de rúbricas ', 1),
                                    pg_temp.md('m2', 'Retroalimentación oportuna', 2))),
      pg_temp.obj('Evaluación para el aprendizaje', 2,
                  jsonb_build_array(pg_temp.md('m3', 'Autoevaluación', 1), pg_temp.md('m4', '  AUTOEVALUACION ', 2))))),
   '2026-02-01T12:00:00Z'),
  (pg_temp.k('S2'), pg_temp.k('TE2'), '198.2', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Diseño de la evaluación', 1,
                  jsonb_build_array(
                    jsonb_set(pg_temp.md('n1', 'Construcción de Rúbricas', 1), '{indicators}',
                              (pg_temp.md('n1', 'Construcción de Rúbricas', 1) -> 'indicators')
                              || jsonb_build_array(jsonb_build_object(
                                   'id', gen_random_uuid(), 'name', 'Frecuencia de uso', 'category', 'frecuencia',
                                   'display_order', 2, 'level_2_descriptor', 'texto que no es de la rúbrica'))),
                    pg_temp.md('n2', 'Retroalimentación a tiempo', 2))),
      pg_temp.obj('Evaluación para el aprendizaje', 2,
                  jsonb_build_array(pg_temp.md('n3', 'Autoevaluación', 1), pg_temp.md('n4', 'Autoevaluacion', 2))))),
   '2026-08-01T12:00:00Z'),
  (pg_temp.k('S2b'), pg_temp.k('TE2'), '198.3', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Diseño de la evaluación', 1,
                  jsonb_build_array(pg_temp.md('n1', 'Construcción de Rúbricas', 1),
                                    pg_temp.md('n2', 'Retroalimentación a tiempo', 2))))),
   '2026-12-01T12:00:00Z'),
  (pg_temp.k('SA'), pg_temp.k('TA5'), '198.1', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Planificación', 1,
                  jsonb_build_array(pg_temp.md('a1', 'Planificación compartida', 1),
                                    pg_temp.md('a2', 'Metas de aprendizaje', 2))),
      pg_temp.obj('Clima de aula', 2,
                  jsonb_build_array(pg_temp.md('a3', 'Evaluación formativa', 1),
                                    pg_temp.md('a4', 'Trabajo colaborativo', 2))))),
   '2026-02-01T12:00:00Z'),
  (pg_temp.k('SA1'), pg_temp.k('TA1'), '198.1', jsonb_build_object('modules', jsonb_build_array(
      pg_temp.md('b1', 'Juego y exploración', 1), pg_temp.md('b2', 'Lectura compartida', 2))),
   '2026-02-01T12:00:00Z'),
  (pg_temp.k('SL'), pg_temp.k('TL'), '198.1', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Conducción', 1, jsonb_build_array(pg_temp.md('l1', 'Visión compartida', 1))))),
   '2026-02-01T12:00:00Z');

-- The 5 BASICO A's registros: Evaluación v1 (May), v2 (October, the newest
-- of 2026), and one assigned in 2027. Nobody is their assignee here, so they
-- never enter the counts.
SELECT pg_temp.reg('i51', 'S1', pg_temp.k('5A'), '2026-03-10T12:00:00Z', '2026-05-10T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('m1', 30), pg_temp.sc('m2', 62.5), pg_temp.sc('m3', 10), pg_temp.sc('m4', 90)));
SELECT pg_temp.reg('i52', 'S2', pg_temp.k('5A'), '2026-07-01T12:00:00Z', '2026-10-20T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('n1', 87), pg_temp.sc('n2', 40)));
SELECT pg_temp.reg('i53', 'S2b', pg_temp.k('5A'), '2027-01-10T12:00:00Z', '2027-03-01T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('n1', 100), pg_temp.sc('n2', 100)));

-- The registros of Aprendizaje of school A in 2026 (no course: only the
-- counts read them). a1 Planificación compartida, a2 Metas de aprendizaje,
-- a3 Evaluación formativa, a4 Trabajo colaborativo.
SELECT pg_temp.reg('r1', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-01T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('a1', 10), pg_temp.sc('a2', 50), pg_temp.sc('a3', 70), pg_temp.sc('a4', 30)));
SELECT pg_temp.reg('r2', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-02T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('a1', 40), pg_temp.sc('a2', 60), pg_temp.sc('a3', 70), pg_temp.sc('a4', 30)));
SELECT pg_temp.reg('r3', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-03T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('a1', 60), pg_temp.sc('a3', 70), pg_temp.sc('a4', 30)));
SELECT pg_temp.reg('r4', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-04T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('a1', 90), pg_temp.sc('a4', 30)));
SELECT pg_temp.reg('r6', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-05T12:00:00Z', jsonb_build_array(pg_temp.sc('a3', 70)));
SELECT pg_temp.reg('r7', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-06T12:00:00Z', jsonb_build_array(pg_temp.sc('a3', 70)));
SELECT pg_temp.reg('r8', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-07T12:00:00Z', jsonb_build_array(pg_temp.sc('a3', 70)));
SELECT pg_temp.reg('r9', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-08T12:00:00Z', jsonb_build_array(pg_temp.sc('a4', 30)));
SELECT pg_temp.reg('r11', 'SA', NULL, '2027-03-01T12:00:00Z', '2027-04-01T12:00:00Z', jsonb_build_array(pg_temp.sc('a2', 50)));
SELECT pg_temp.reg('x1', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-09T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('a1', 50), pg_temp.sc('a2', 50)));
SELECT pg_temp.reg('x2', 'SA', NULL, '2026-04-01T12:00:00Z', '2026-06-10T12:00:00Z',
                   jsonb_build_array(pg_temp.sc('a1', 50), pg_temp.sc('a2', 50)));
SELECT pg_temp.assignee(i, w), pg_temp.answer(i, w) FROM (VALUES
  ('r1', 'marta'), ('r2', 'tomas'), ('r3', 'carla'), ('r4', 'raul'), ('r6', 'diego'), ('r7', 'elena'),
  ('r8', 'irene'), ('r9', 'pablo'), ('r11', 'carla'), ('x2', 'lucia')) v(i, w);
-- x1: completed by an admin; its assignee Bruno never answered it.
SELECT pg_temp.assignee('x1', 'bruno');
-- x2: Lucía answered it, and so did Nora, who is not its assignee.
SELECT pg_temp.answer('x2', 'nora');

-- 2027 of school A, confirmed: 5 BASICO A (Marta), the new 1 BASICO C
-- (Diego), the vía Liderazgo (Ana); the diseños opened by release 2's step.
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES (pg_temp.k('yA'), 919801, 2027, 300, ARRAY['1_basico', '5_basico'], '{"1_basico": 1, "5_basico": 1}',
        'semestral', 3, true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition,
   legacy_course_key, legacy_course_id, legacy_label)
VALUES
  (pg_temp.k('5A27'), pg_temp.k('yA'), 919801, 2027, '5_basico', '5 BASICO A', 919895, 'continues',
   pg_temp.k('5A'), pg_temp.k('5A'), '5 BASICO A'),
  (pg_temp.k('1C27'), pg_temp.k('yA'), 919801, 2027, '1_basico', '1 BASICO C', 919891, 'opens', NULL, NULL, NULL);
INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
VALUES
  (pg_temp.k('yA'), 919801, 2027, pg_temp.k('5A27'), NULL, pg_temp.uid('marta'), pg_temp.uid('marta'), 'Marta Ríos'),
  (pg_temp.k('yA'), 919801, 2027, pg_temp.k('1C27'), NULL, pg_temp.uid('diego'), pg_temp.uid('diego'), 'Diego Lara'),
  (pg_temp.k('yA'), 919801, 2027, NULL, 'liderazgo', pg_temp.uid('ana'), pg_temp.uid('ana'), 'Ana Fuentes');
INSERT INTO k SELECT 'd5', public.diseno_ensure_diseno(919801, 2027::smallint, pg_temp.k('5A27'), NULL, 'job');
INSERT INTO k SELECT 'd1C', public.diseno_ensure_diseno(919801, 2027::smallint, pg_temp.k('1C27'), NULL, 'job');
INSERT INTO k SELECT 'dLid', public.diseno_ensure_diseno(919801, 2027::smallint, NULL, 'liderazgo', 'job');

-- ---------------------------------------------------------------------------
-- 2. The basis release 2 fixed at opening (1)
-- ---------------------------------------------------------------------------
SELECT is(
  pg_temp.srt(ARRAY(SELECT format('%s:%s:%s:%s', kd.name, b.area, b.basis, ks.name)
                      FROM public.diseno_ruta_basis b
                      JOIN k kd ON kd.id = b.diseno_id
                      JOIN k ks ON ks.id = b.template_snapshot_id
                     WHERE b.school_id = 919801)),
  pg_temp.srt(ARRAY['d1C:aprendizaje:published:SA1', 'd5:aprendizaje:published:SA', 'd5:evaluacion:registro:S2',
                    'dLid:liderazgo:published:SL']),
  'release 2 fixed each vía at opening: the 5 BASICO A''s newest 2026 registro (Evaluación v2), else the rubric published for the grade; no row for a vía with neither');

-- ---------------------------------------------------------------------------
-- 3. The ruta (18)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('marta');
INSERT INTO rj VALUES ('marta', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.as_user('ana');
INSERT INTO rj VALUES ('ana', public.diseno_ruta(pg_temp.k('d5')));
INSERT INTO rj VALUES ('ana_lid', public.diseno_ruta(pg_temp.k('dLid')));
SELECT pg_temp.as_user('sofia');
INSERT INTO rj VALUES ('sofia', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.as_user('nora');
INSERT INTO rj VALUES ('nora', public.diseno_ruta(pg_temp.k('d5')));
INSERT INTO rj VALUES ('nora_none', public.diseno_ruta('19800000-0000-4000-8000-00000000dead'));
SELECT pg_temp.as_user('carla');
INSERT INTO rj VALUES ('carla', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.as_user('diego');
INSERT INTO rj VALUES ('diego_5A', public.diseno_ruta(pg_temp.k('d5')));
INSERT INTO rj VALUES ('diego_1C', public.diseno_ruta(pg_temp.k('d1C')));
INSERT INTO lvl SELECT 'diego_1C', * FROM public.diseno_ruta_levels(pg_temp.k('d1C'));
SELECT pg_temp.as_user('hugo');
INSERT INTO rj VALUES ('hugo', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.as_user('mario');
INSERT INTO rj VALUES ('mario', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.reset_auth();

SELECT is(pg_temp.vias('marta'),
  ARRAY['personalizacion:-', 'aprendizaje:published', 'evaluacion:registro', 'trabajo_docente:-', 'familias:-'],
  'S5b: Marta''s ruta of the 5 BASICO A has the five vías answered per course, each with the basis fixed for it');
SELECT is(pg_temp.pkeys('marta'),
  ARRAY['aprendizaje:planificacion compartida', 'aprendizaje:metas de aprendizaje', 'aprendizaje:evaluacion formativa',
        'aprendizaje:trabajo colaborativo', 'evaluacion:construccion de rubricas', 'evaluacion:retroalimentacion a tiempo'],
  '... its prácticas in the rubric''s order; the two modules that share a key in Evaluación v2 are left out');
SELECT is(pg_temp.prac('marta', 'n1') - 'niveles',
  jsonb_build_object('practica_key', 'evaluacion:construccion de rubricas', 'module_id', pg_temp.k('n1'),
                     'area', 'evaluacion', 'via_name', 'Evaluación', 'proceso_name', 'Diseño de la evaluación',
                     'practica_name', 'Construcción de Rúbricas'),
  '... a práctica carries its key, module, vía, proceso and name');
SELECT is(pg_temp.prac('marta', 'n1') -> 'niveles',
  (SELECT jsonb_agg(jsonb_build_object('nivel', n, 'descriptores', jsonb_build_array(jsonb_build_object(
                      'indicador', 'Criterios claros', 'texto', 'Construcción de Rúbricas nivel ' || n))) ORDER BY n)
     FROM generate_series(0, 4) n),
  '... and the rubric''s text of each of the five levels (rubric indicators only)');
SELECT ok(pg_temp.keys((SELECT j FROM rj WHERE name = 'marta'))
            = ARRAY['area', 'diseno_id', 'practicas', 'sin_correspondencia', 'subject_kind', 'vias']
          AND NOT EXISTS (SELECT 1 FROM rj, jsonb_array_elements(rj.j -> 'practicas') p
                           WHERE rj.name = 'marta'
                             AND pg_temp.keys(p) <> ARRAY['area', 'module_id', 'niveles', 'practica_key', 'practica_name',
                                                          'proceso_name', 'via_name'])
          AND (SELECT j -> 'sin_correspondencia' = 'null'::jsonb AND j ->> 'subject_kind' = 'course'
                 FROM rj WHERE name = 'marta'),
  '... exactly these fields; «sin correspondencia» is null for her');
SELECT ok((SELECT j::text FROM rj WHERE name = 'marta') !~* 'moduleScore|expectations|no es de la r'
          AND NOT EXISTS (SELECT 1 FROM rj, k WHERE rj.name = 'marta' AND k.name IN ('i51', 'i52', 'i53')
                                                AND position(k.id::text IN rj.j::text) > 0),
  '... no level, score, expected level, registro id or text of another kind of indicator in the ruta');
SELECT is(
  pg_temp.srt(ARRAY(SELECT format('%s:%s:%s', s ->> 'module_id', s ->> 'derived_key', s ->> 'template_snapshot_id')
                      FROM rj, jsonb_array_elements(rj.j -> 'sin_correspondencia') s WHERE rj.name = 'nora')),
  pg_temp.srt(ARRAY[format('%s:evaluacion:autoevaluacion:%s', pg_temp.k('n3'), pg_temp.k('S2')),
                    format('%s:evaluacion:autoevaluacion:%s', pg_temp.k('n4'), pg_temp.k('S2'))]),
  'Nora (admin) gets the two modules left out as «sin correspondencia», with the snapshot and module to map');
SELECT ok((SELECT j -> 'practicas' FROM rj WHERE name = 'ana') = (SELECT j -> 'practicas' FROM rj WHERE name = 'marta')
          AND (SELECT j -> 'sin_correspondencia' = 'null'::jsonb FROM rj WHERE name = 'ana'),
  'Ana (equipo directivo) reads the same ruta, without «sin correspondencia»');
SELECT ok((SELECT j -> 'practicas' FROM rj WHERE name = 'sofia') = (SELECT j -> 'practicas' FROM rj WHERE name = 'marta'),
  'Sofía (consultor of school A) reads the same ruta');
SELECT ok((SELECT bool_and(j IS NULL) FROM rj WHERE name IN ('carla', 'diego_5A', 'hugo', 'mario'))
          AND (SELECT count(*) = 4 FROM rj WHERE name IN ('carla', 'diego_5A', 'hugo', 'mario')),
  'Carla (same community), Diego (another course), Hugo (school B) and Mario (consultor of B) get nothing');
SELECT ok((SELECT j IS NULL FROM rj WHERE name = 'nora_none'),
  'a diseño that does not exist: the same nothing');
SELECT ok(pg_temp.vias('diego_1C') = ARRAY['personalizacion:-', 'aprendizaje:published', 'evaluacion:-', 'trabajo_docente:-', 'familias:-']
          AND pg_temp.pkeys('diego_1C') = ARRAY['aprendizaje:juego y exploracion', 'aprendizaje:lectura compartida']
          AND (SELECT bool_and(p -> 'proceso_name' = 'null'::jsonb)
                 FROM rj, jsonb_array_elements(rj.j -> 'practicas') p WHERE rj.name = 'diego_1C'),
  'S6b: Diego''s 1 BASICO C (no registros) shows the prácticas of the rubric published for its grade (an older flat rubric: no proceso)');
SELECT ok(NOT EXISTS (SELECT 1 FROM lvl WHERE who = 'diego_1C'),
  '... and no level');
-- A rubric of Evaluación for the 1st grade is published after the 1 BASICO C
-- opened: its vía had no basis.
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  (pg_temp.k('TEG1'), 'evaluacion', '198.1', 'D27R Evaluación primero (pgTAP 198)', 'published', 919891);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('SEG1'), pg_temp.k('TEG1'), '198.1', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Evaluación inicial', 1, jsonb_build_array(pg_temp.md('g1', 'Observación de pares', 1))))),
   '2026-11-01T12:00:00Z');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_ruta_basis WHERE diseno_id = pg_temp.k('d1C') AND area = 'evaluacion'),
  'before the next read the vía Evaluación of the 1 BASICO C has no basis');
SELECT pg_temp.as_user('diego');
INSERT INTO rj VALUES ('diego_1C_2', public.diseno_ruta(pg_temp.k('d1C')));
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.vias('diego_1C_2') = ARRAY['personalizacion:-', 'aprendizaje:published', 'evaluacion:published', 'trabajo_docente:-', 'familias:-']
          AND pg_temp.pkeys('diego_1C_2') = ARRAY['aprendizaje:juego y exploracion', 'aprendizaje:lectura compartida',
                                                  'evaluacion:observacion de pares']
          AND (SELECT template_snapshot_id = pg_temp.k('SEG1') AND basis = 'published'
                 FROM public.diseno_ruta_basis WHERE diseno_id = pg_temp.k('d1C') AND area = 'evaluacion'),
  'the first read fixes it once, by release 2''s rule (the rubric published for the grade)');
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('SEG1b'), pg_temp.k('TEG1'), '198.2', jsonb_build_object('objectives', jsonb_build_array(
      pg_temp.obj('Evaluación inicial', 1, jsonb_build_array(pg_temp.md('g2', 'Otra práctica', 1))))),
   '2026-12-05T12:00:00Z');
SELECT pg_temp.as_user('diego');
INSERT INTO rj VALUES ('diego_1C_3', public.diseno_ruta(pg_temp.k('d1C')));
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.pkeys('diego_1C_3') = pg_temp.pkeys('diego_1C_2')
          AND (SELECT count(*) = 1 AND bool_and(template_snapshot_id = pg_temp.k('SEG1'))
                 FROM public.diseno_ruta_basis WHERE diseno_id = pg_temp.k('d1C') AND area = 'evaluacion'),
  '... and a newer version published later does not change it');
SELECT ok(pg_temp.vias('ana_lid') = ARRAY['liderazgo:published'] AND pg_temp.pkeys('ana_lid') = ARRAY['liderazgo:vision compartida']
          AND (SELECT j ->> 'subject_kind' = 'via' AND j ->> 'area' = 'liderazgo' FROM rj WHERE name = 'ana_lid'),
  'the diseño of a school vía (Liderazgo, Ana) shows that vía only');
SELECT ok(public.diseno_practica_in_ruta(pg_temp.k('d5'), 'evaluacion:autoevaluacion') IS NULL,
  'a key left out of the ruta is not a práctica of it');

-- ---------------------------------------------------------------------------
-- 4. The levels (4)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('marta');
INSERT INTO lvl SELECT 'marta', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('ana');
INSERT INTO lvl SELECT 'ana', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('sofia');
INSERT INTO lvl SELECT 'sofia', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('carla');
INSERT INTO lvl SELECT 'carla', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('diego');
INSERT INTO lvl SELECT 'diego', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('hugo');
INSERT INTO lvl SELECT 'hugo', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('mario');
INSERT INTO lvl SELECT 'mario', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.lv('marta'),
  pg_temp.srt(ARRAY['evaluacion:construccion de rubricas:3:2026-10-01',
                    'evaluacion:retroalimentacion a tiempo:2:2026-10-01',
                    'evaluacion:retroalimentacion oportuna:3:2026-05-01']),
  'Marta: per key, floor(score / 25 + 0.5) of the newest completed 2026 registro (87 -> 3 over May''s 30; 62.5 -> 3; 40 -> 2) and its month; the registro assigned in 2027 (100) is ignored; the colliding modules give no level');
SELECT ok(pg_temp.lv('ana') = pg_temp.lv('marta') AND pg_temp.lv('sofia') = pg_temp.lv('marta'),
  'Ana and Sofía, who read the legado, get the same levels');
SELECT ok(NOT EXISTS (SELECT 1 FROM lvl WHERE who IN ('carla', 'diego', 'hugo', 'mario')),
  'Carla, Diego, Hugo and Mario get no level');
UPDATE public.diseno_setting SET value = '"a_cargo_only"'::jsonb WHERE key = 'ruta_level_readers';
SELECT pg_temp.as_user('ana');
INSERT INTO lvl SELECT 'ana_ac', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('marta');
INSERT INTO lvl SELECT 'marta_ac', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.reset_auth();
UPDATE public.diseno_setting SET value = '"legado_readers"'::jsonb WHERE key = 'ruta_level_readers';
SELECT ok(NOT EXISTS (SELECT 1 FROM lvl WHERE who = 'ana_ac') AND pg_temp.lv('marta_ac') = pg_temp.lv('marta'),
  'with ruta_level_readers = a_cargo_only only the person a cargo gets the levels');

-- ---------------------------------------------------------------------------
-- 5. The map and the alias (25)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('marta');
SELECT throws_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), pg_temp.k('n4'),
                        'evaluacion:autoevaluacion entre pares'), 'P0002', 'not_found', 'Marta cannot write a map row');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion a tiempo', 'evaluacion:retroalimentacion oportuna')$$,
  'P0002', 'not_found', 'Marta cannot write an alias');
SELECT pg_temp.as_user('ana');
SELECT throws_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), pg_temp.k('n4'),
                        'evaluacion:autoevaluacion entre pares'), 'P0002', 'not_found', 'Ana (equipo directivo) cannot write a map row');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion a tiempo', 'evaluacion:retroalimentacion oportuna')$$,
  'P0002', 'not_found', 'Ana cannot write an alias');
SELECT pg_temp.as_user('sofia');
SELECT throws_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), pg_temp.k('n4'),
                        'evaluacion:autoevaluacion entre pares'), 'P0002', 'not_found', 'Sofía (consultor) cannot write a map row');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion a tiempo', 'evaluacion:retroalimentacion oportuna')$$,
  'P0002', 'not_found', 'Sofía cannot write an alias');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 0 FROM public.diseno_practica_map) AND (SELECT count(*) = 0 FROM public.diseno_practica_alias),
  '... nothing was written');
SELECT pg_temp.as_user('nora');
SELECT throws_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), gen_random_uuid(),
                        'evaluacion:autoevaluacion'), '22023', 'unknown_module', 'a module that is not in the snapshot is refused');
SELECT throws_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), pg_temp.k('n4'),
                        'aprendizaje:autoevaluacion'), '22023', 'invalid_practica_key', 'a key of another vía is refused');
SELECT throws_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), pg_temp.k('n4'),
                        'evaluacion:Autoevaluación'), '22023', 'invalid_practica_key', 'a key not in its normal form is refused');
SELECT lives_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L)', pg_temp.k('S2'), pg_temp.k('n4'),
                       'evaluacion:autoevaluacion entre pares'), 'Nora (admin) maps one of the two colliding modules');
SELECT pg_temp.as_user('marta');
INSERT INTO rj VALUES ('marta_m1', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.as_user('nora');
INSERT INTO rj VALUES ('nora_m1', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.pkeys('marta_m1'),
  ARRAY['aprendizaje:planificacion compartida', 'aprendizaje:metas de aprendizaje', 'aprendizaje:evaluacion formativa',
        'aprendizaje:trabajo colaborativo', 'evaluacion:construccion de rubricas', 'evaluacion:retroalimentacion a tiempo',
        'evaluacion:autoevaluacion entre pares'],
  'the mapped module enters the ruta under its map key; the other stays out (a colliding name gives no key)');
SELECT is(ARRAY(SELECT s ->> 'module_id' FROM rj, jsonb_array_elements(rj.j -> 'sin_correspondencia') s WHERE rj.name = 'nora_m1'),
  ARRAY[pg_temp.k('n3')::text], '... and is the only one left «sin correspondencia»');
SELECT pg_temp.as_user('nora');
SELECT lives_ok(format('SELECT public.diseno_practica_map_set(%L, %L, %L), public.diseno_practica_map_set(%L, %L, %L), public.diseno_practica_map_set(%L, %L, %L)',
                       pg_temp.k('S2'), pg_temp.k('n3'), 'evaluacion:autoevaluacion',
                       pg_temp.k('S1'), pg_temp.k('m3'), 'evaluacion:autoevaluacion',
                       pg_temp.k('S1'), pg_temp.k('m4'), 'evaluacion:autoevaluacion entre pares'),
  'Nora maps the other module, and the two of Evaluación v1');
SELECT pg_temp.as_user('marta');
INSERT INTO rj VALUES ('marta_m2', public.diseno_ruta(pg_temp.k('d5')));
INSERT INTO lvl SELECT 'marta_m2', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('nora');
INSERT INTO rj VALUES ('nora_m2', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.pkeys('marta_m2')
            = ARRAY['aprendizaje:planificacion compartida', 'aprendizaje:metas de aprendizaje', 'aprendizaje:evaluacion formativa',
                    'aprendizaje:trabajo colaborativo', 'evaluacion:construccion de rubricas', 'evaluacion:retroalimentacion a tiempo',
                    'evaluacion:autoevaluacion', 'evaluacion:autoevaluacion entre pares']
          AND (SELECT j -> 'sin_correspondencia' = '[]'::jsonb FROM rj WHERE name = 'nora_m2'),
  'both modules are in the ruta once each has a map row; nothing is left «sin correspondencia»');
SELECT is(pg_temp.lv('marta_m2'),
  pg_temp.srt(ARRAY['evaluacion:autoevaluacion:0:2026-05-01', 'evaluacion:autoevaluacion entre pares:4:2026-05-01',
                    'evaluacion:construccion de rubricas:3:2026-10-01', 'evaluacion:retroalimentacion a tiempo:2:2026-10-01',
                    'evaluacion:retroalimentacion oportuna:3:2026-05-01']),
  '... and in the levels (10 -> 0, 90 -> 4)');
SELECT ok((SELECT count(*) = 4 AND bool_and(created_by = pg_temp.uid('nora') AND created_by_name = 'Nora Vidal'
                                             AND updated_by IS NULL AND updated_at IS NULL)
             FROM public.diseno_practica_map),
  'each map row keeps who wrote it and when');
SELECT pg_temp.as_user('nora');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion', 'evaluacion:retroalimentacion')$$,
  '22023', 'invalid_alias', 'an alias of itself is refused');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion', 'aprendizaje:retroalimentacion')$$,
  '22023', 'invalid_practica_key', 'an alias across vías is refused');
SELECT lives_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion a tiempo', 'evaluacion:retroalimentacion oportuna')$$,
  'Nora joins the renamed práctica of Evaluación v2 to its earlier key');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion rapida', 'evaluacion:retroalimentacion a tiempo')$$,
  '22023', 'invalid_alias', 'an alias onto a key that is itself an alias is refused (one step only)');
SELECT throws_ok($$SELECT public.diseno_practica_alias_set('evaluacion:retroalimentacion oportuna', 'evaluacion:otra cosa')$$,
  '22023', 'invalid_alias', 'a key other aliases point to cannot become an alias');
-- Blocker 8 (second reader): alias writes are serialized. A concurrent pair
-- cannot run in pgTAP; the structure is proved instead: one transaction
-- advisory lock is taken before the alias graph is read, so a second write
-- waits and then sees the first (the sequential halves are the two cases
-- just above).
SELECT ok((SELECT position('pg_advisory_xact_lock(hashtext(''diseno_practica_alias''), 0)' IN p.prosrc) > 0
                  AND position('pg_advisory_xact_lock(hashtext(''diseno_practica_alias''), 0)' IN p.prosrc)
                      < position('WHERE a.alias_key = v_canon' IN p.prosrc)
                  AND position('WHERE a.alias_key = v_canon' IN p.prosrc)
                      < position('INSERT INTO public.diseno_practica_alias' IN p.prosrc)
             FROM pg_proc p WHERE p.oid = 'public.diseno_practica_alias_set(text, text)'::regprocedure),
  'blocker 8: diseno_practica_alias_set takes one advisory transaction lock before it checks the alias graph and writes');
SELECT pg_temp.as_user('marta');
INSERT INTO rj VALUES ('marta_a', public.diseno_ruta(pg_temp.k('d5')));
INSERT INTO lvl SELECT 'marta_a', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.reset_auth();
SELECT ok(pg_temp.prac('marta_a', 'n2') ->> 'practica_key' = 'evaluacion:retroalimentacion oportuna'
          AND NOT ('evaluacion:retroalimentacion a tiempo' = ANY (pg_temp.pkeys('marta_a'))),
  'the alias joins the renamed práctica: in the ruta it carries the earlier key');
SELECT is(pg_temp.lv('marta_a'),
  pg_temp.srt(ARRAY['evaluacion:autoevaluacion:0:2026-05-01', 'evaluacion:autoevaluacion entre pares:4:2026-05-01',
                    'evaluacion:construccion de rubricas:3:2026-10-01', 'evaluacion:retroalimentacion oportuna:2:2026-10-01']),
  '... and in the levels both versions are one práctica, read from the newest registro (October: 40 -> 2)');

-- ---------------------------------------------------------------------------
-- 6. diseno_practica_in_ruta (5)
-- ---------------------------------------------------------------------------
SELECT is(public.diseno_practica_in_ruta(pg_temp.k('d5'), 'evaluacion:construccion de rubricas'),
  jsonb_build_object('module_id', pg_temp.k('n1'), 'area', 'evaluacion', 'via_name', 'Evaluación',
                     'proceso_name', 'Diseño de la evaluación', 'practica_name', 'Construcción de Rúbricas'),
  'a práctica of the 5 BASICO A''s ruta: its module and the names a promesa freezes');
SELECT is(public.diseno_practica_in_ruta(pg_temp.k('d5'), 'evaluacion:retroalimentacion oportuna') ->> 'module_id',
  pg_temp.k('n2')::text, 'a renamed práctica is found by its key');
SELECT is(public.diseno_practica_in_ruta(pg_temp.k('d5'), 'evaluacion:autoevaluacion') ->> 'module_id',
  pg_temp.k('n3')::text, 'a mapped module is found by its map key');
SELECT ok(public.diseno_practica_in_ruta(pg_temp.k('d5'), 'evaluacion:retroalimentacion a tiempo') IS NULL
          AND public.diseno_practica_in_ruta(pg_temp.k('d5'), 'liderazgo:vision compartida') IS NULL
          AND public.diseno_practica_in_ruta(pg_temp.k('d1C'), 'aprendizaje:planificacion compartida') IS NULL
          AND public.diseno_practica_in_ruta('19800000-0000-4000-8000-00000000dead', 'evaluacion:construccion de rubricas') IS NULL
          AND public.diseno_practica_in_ruta(pg_temp.k('d5'), NULL) IS NULL,
  'NULL for an alias key, a práctica of another vía or of another grade''s rubric, a diseño that does not exist, no key');
SELECT is(public.diseno_practica_in_ruta(pg_temp.k('dLid'), 'liderazgo:vision compartida') ->> 'module_id',
  pg_temp.k('l1')::text, 'the school vía''s práctica is a práctica of its diseño');

-- ---------------------------------------------------------------------------
-- 7. The combined counts (13)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('lucia');
INSERT INTO cc SELECT 'lucia_cl', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
INSERT INTO cc SELECT 'lucia_co', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CO'));
INSERT INTO cc SELECT 'lucia_school', * FROM public.diseno_combined_counts(919801, 2026, NULL);
INSERT INTO cm SELECT 'lucia', * FROM public.diseno_combined_communities(919801);
INSERT INTO ask VALUES ('lucia_cl', public.diseno_combined_can_ask(919801, pg_temp.k('CL'))),
                       ('lucia_co', public.diseno_combined_can_ask(919801, pg_temp.k('CO'))),
                       ('lucia_school', public.diseno_combined_can_ask(919801, NULL));
SELECT pg_temp.as_user('ana');
INSERT INTO cc SELECT 'ana_school', * FROM public.diseno_combined_counts(919801, 2026, NULL);
INSERT INTO cc SELECT 'ana_co', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CO'));
INSERT INTO cm SELECT 'ana', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.as_user('sofia');
INSERT INTO cc SELECT 'sofia_school', * FROM public.diseno_combined_counts(919801, 2026, NULL);
SELECT pg_temp.as_user('bruno');
INSERT INTO cc SELECT 'bruno_co', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CO'));
INSERT INTO cm SELECT 'bruno', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.as_user('diego');
INSERT INTO cc SELECT 'diego_co', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CO'));
INSERT INTO cc SELECT 'diego_school', * FROM public.diseno_combined_counts(919801, 2026, NULL);
INSERT INTO cm SELECT 'diego', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.as_user('carla');
INSERT INTO cc SELECT 'carla_cl', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
INSERT INTO cm SELECT 'carla', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.as_user('hugo');
INSERT INTO cc SELECT 'hugo_cl', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
INSERT INTO cc SELECT 'hugo_school', * FROM public.diseno_combined_counts(919801, 2026, NULL);
INSERT INTO cm SELECT 'hugo', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.as_user('mario');
INSERT INTO cc SELECT 'mario_cl', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
INSERT INTO cc SELECT 'mario_school', * FROM public.diseno_combined_counts(919801, 2026, NULL);
INSERT INTO cm SELECT 'mario', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.reset_auth();

SELECT is(pg_temp.cn('lucia_cl'),
  ARRAY['aprendizaje:evaluacion formativa|t|||||', 'aprendizaje:metas de aprendizaje|t|||||',
        'aprendizaje:planificacion compartida|f|1|0|2|0|1', 'aprendizaje:trabajo colaborativo|t|||||'],
  'S18: Lucía gets her community''s rows: Planificación compartida shown (4 registros from 4 people); Metas de aprendizaje (2 registros) protected with every count NULL; Trabajo colaborativo hidden against the school row (one registro outside); Evaluación formativa hidden by the difference rule');
SELECT is((SELECT format('%s|%s|%s', area, proceso_name, practica_name) FROM cc
            WHERE who = 'lucia_cl' AND practica_key = 'aprendizaje:planificacion compartida'),
  'aprendizaje|Planificación|Planificación compartida', '... each row names its vía, proceso and práctica');
SELECT ok(NOT EXISTS (SELECT 1 FROM cc, public.profiles p
                       WHERE p.id IN (SELECT id FROM ids) AND position(p.name IN cc::text) > 0)
          AND NOT EXISTS (SELECT 1 FROM cc WHERE cc::text ~* 'basico')
          AND NOT EXISTS (SELECT 1 FROM cc, k WHERE k.name ~ '^(i5|r|x)[0-9]' AND position(k.id::text IN cc::text) > 0)
          AND NOT EXISTS (SELECT 1 FROM cc WHERE GREATEST(n0, n1, n2, n3, n4) > 8),
  'no name, course, registro id or score in any column of any answer');
SELECT is(pg_temp.cn('ana_school'),
  ARRAY['aprendizaje:evaluacion formativa|f|0|0|0|6|0', 'aprendizaje:metas de aprendizaje|t|||||',
        'aprendizaje:planificacion compartida|f|1|0|2|0|1', 'aprendizaje:trabajo colaborativo|f|0|5|0|0|0'],
  'Ana gets the school row: the registro completed by an admin with no verified contributor, the one answered by a non-assignee and the one assigned in 2027 count nowhere (Metas de aprendizaje stays at 2 registros)');
SELECT is(pg_temp.cn('ana_co'),
  ARRAY['aprendizaje:evaluacion formativa|t|||||', 'aprendizaje:metas de aprendizaje|t|||||',
        'aprendizaje:planificacion compartida|t|||||', 'aprendizaje:trabajo colaborativo|t|||||'],
  'the other community: Evaluación formativa (3 registros from 3 people) is hidden against Lucía''s community (2 registros in one and not the other)');
-- Irene leaves Lucía's community for a moment: the two communities no longer
-- differ by 1 or 2 registros in Evaluación formativa.
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('irene') AND community_id = pg_temp.k('CL');
SELECT pg_temp.as_user('ana');
INSERT INTO cc SELECT 'ana_co_2', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CO'));
SELECT pg_temp.reset_auth();
UPDATE public.user_roles SET is_active = true WHERE user_id = pg_temp.uid('irene') AND community_id = pg_temp.k('CL');
SELECT is((SELECT format('%s|%s|%s|%s|%s|%s', protected, n0, n1, n2, n3, n4) FROM cc
            WHERE who = 'ana_co_2' AND practica_key = 'aprendizaje:evaluacion formativa'),
  'f|0|0|0|3|0', '... and is shown once that difference is gone');
-- Pablo joins Lucía's community for a moment: Trabajo colaborativo has no
-- registro outside it any more.
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
VALUES (pg_temp.uid('pablo'), 'docente', 919801, pg_temp.k('CL'), true);
SELECT pg_temp.as_user('lucia');
INSERT INTO cc SELECT 'lucia_cl_2', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
SELECT pg_temp.reset_auth();
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('pablo') AND community_id = pg_temp.k('CL');
SELECT is((SELECT format('%s|%s|%s|%s|%s|%s', protected, n0, n1, n2, n3, n4) FROM cc
            WHERE who = 'lucia_cl_2' AND practica_key = 'aprendizaje:trabajo colaborativo'),
  'f|0|5|0|0|0', 'Trabajo colaborativo is shown to Lucía once no registro of the school lies outside her community');
SELECT ok(ARRAY(SELECT community_name FROM cm WHERE who = 'lucia' ORDER BY community_name COLLATE "C") = ARRAY['D27R Comunidad Aromos Norte']
          AND ARRAY(SELECT community_name FROM cm WHERE who = 'ana' ORDER BY community_name COLLATE "C")
                = ARRAY['D27R Comunidad Aromos Norte', 'D27R Comunidad Aromos Sur']
          AND ARRAY(SELECT community_name FROM cm WHERE who = 'bruno' ORDER BY community_name COLLATE "C")
                = ARRAY['D27R Comunidad Aromos Norte', 'D27R Comunidad Aromos Sur']
          AND NOT EXISTS (SELECT 1 FROM cm WHERE who IN ('diego', 'carla', 'hugo', 'mario')),
  'the communities one may ask for: Lucía her own; Ana (overseer) and Bruno (líder de generación) both; Diego, Carla, Hugo and Mario none');
SELECT is(pg_temp.cn('bruno_co'), pg_temp.cn('ana_co'), 'Bruno, líder de generación, gets the other community''s rows');
SELECT ok(NOT EXISTS (SELECT 1 FROM cc WHERE who IN ('lucia_co', 'lucia_school', 'diego_co', 'diego_school', 'carla_cl',
                                                     'hugo_cl', 'hugo_school', 'mario_cl', 'mario_school')),
  'Diego, Carla, Hugo and Mario get nothing; Lucía gets nothing for the other community or the school');
SELECT is(pg_temp.cn('sofia_school'), pg_temp.cn('ana_school'), 'Sofía (consultor of school A) gets the school row');
UPDATE public.diseno_setting SET value = '5'::jsonb WHERE key = 'combined_min_registros';
SELECT pg_temp.as_user('lucia');
INSERT INTO cc SELECT 'lucia_cl_5', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
SELECT pg_temp.reset_auth();
UPDATE public.diseno_setting SET value = '3'::jsonb WHERE key = 'combined_min_registros';
SELECT is((SELECT format('%s|%s', protected, n0) FROM cc WHERE who = 'lucia_cl_5' AND practica_key = 'aprendizaje:planificacion compartida'),
  't|', 'the threshold comes from the settings: at 5, Planificación compartida (4 registros) is protected');
SELECT ok((SELECT a FROM ask WHERE who = 'lucia_cl') AND NOT (SELECT a FROM ask WHERE who = 'lucia_co')
          AND NOT (SELECT a FROM ask WHERE who = 'lucia_school'),
  'diseno_combined_can_ask answers about the caller: Lucía her community only');

-- ---------------------------------------------------------------------------
-- 8. School A switched off (3)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919801;
SELECT pg_temp.as_user('marta');
INSERT INTO rj VALUES ('off_marta', public.diseno_ruta(pg_temp.k('d5')));
INSERT INTO lvl SELECT 'off_marta', * FROM public.diseno_ruta_levels(pg_temp.k('d5'));
SELECT pg_temp.as_user('nora');
INSERT INTO rj VALUES ('off_nora', public.diseno_ruta(pg_temp.k('d5')));
SELECT pg_temp.as_user('diego');
INSERT INTO rj VALUES ('off_diego', public.diseno_ruta(pg_temp.k('d1C')));
SELECT pg_temp.as_user('ana');
INSERT INTO cc SELECT 'off_ana', * FROM public.diseno_combined_counts(919801, 2026, NULL);
INSERT INTO cc SELECT 'off_ana', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
INSERT INTO cm SELECT 'off_ana', * FROM public.diseno_combined_communities(919801);
INSERT INTO ask VALUES ('off_ana', public.diseno_combined_can_ask(919801, NULL));
SELECT pg_temp.as_user('lucia');
INSERT INTO cc SELECT 'off_lucia', * FROM public.diseno_combined_counts(919801, 2026, pg_temp.k('CL'));
INSERT INTO cm SELECT 'off_lucia', * FROM public.diseno_combined_communities(919801);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bool_and(j IS NULL) AND count(*) = 3 FROM rj WHERE name IN ('off_marta', 'off_nora', 'off_diego'))
          AND NOT EXISTS (SELECT 1 FROM lvl WHERE who = 'off_marta'),
  'school A off: no ruta for Marta, Nora or Diego, no level');
SELECT ok(NOT EXISTS (SELECT 1 FROM cc WHERE who IN ('off_ana', 'off_lucia'))
          AND NOT EXISTS (SELECT 1 FROM cm WHERE who IN ('off_ana', 'off_lucia'))
          AND NOT (SELECT a FROM ask WHERE who = 'off_ana'),
  'school A off: no counts and no communities for Ana or Lucía');
SELECT ok(public.diseno_practica_in_ruta(pg_temp.k('d5'), 'evaluacion:construccion de rubricas') IS NULL,
  'school A off: no práctica of its diseños for the promesa functions');

-- ---------------------------------------------------------------------------
-- 9. Today's tables untouched; deletions that work today keep working (5)
-- ---------------------------------------------------------------------------
SELECT ok(NOT EXISTS (
            SELECT 1 FROM pg_trigger tg JOIN pg_proc p ON p.oid = tg.tgfoid
             WHERE tg.tgrelid IN ('public.assessment_instances'::regclass, 'public.assessment_instance_results'::regclass,
                                  'public.assessment_instance_assignees'::regclass, 'public.assessment_responses'::regclass,
                                  'public.assessment_templates'::regclass, 'public.assessment_template_snapshots'::regclass,
                                  'public.growth_communities'::regclass, 'public.generations'::regclass,
                                  'public.user_roles'::regclass, 'public.school_via_instance_links'::regclass)
               AND p.proname LIKE 'diseno%')
          AND NOT EXISTS (
            SELECT 1 FROM pg_policy pl
             WHERE pl.polrelid IN ('public.assessment_instances'::regclass, 'public.assessment_instance_results'::regclass,
                                   'public.assessment_instance_assignees'::regclass, 'public.assessment_responses'::regclass,
                                   'public.assessment_templates'::regclass, 'public.assessment_template_snapshots'::regclass,
                                   'public.growth_communities'::regclass, 'public.generations'::regclass,
                                   'public.user_roles'::regclass, 'public.school_via_instance_links'::regclass)
               AND pl.polname LIKE 'diseno%'),
  'today''s rubric, registro, result, community and role tables carry no trigger and no rule of this component');
SELECT lives_ok(format('DELETE FROM public.assessment_instances WHERE id = %L', pg_temp.k('i51')),
  'a registro read by the ruta can still be deleted');
SELECT lives_ok(format('DELETE FROM public.growth_communities WHERE id = %L', pg_temp.k('CO')),
  'a community read by the counts can still be deleted');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('nora')),
  'deleting the profile of the admin who wrote the map and alias rows succeeds');
SELECT ok((SELECT count(*) = 4 AND bool_and(created_by IS NULL AND created_by_name = 'Nora Vidal') FROM public.diseno_practica_map)
          AND (SELECT count(*) = 1 AND bool_and(created_by IS NULL AND created_by_name = 'Nora Vidal') FROM public.diseno_practica_alias),
  '... the rows stay, with her name kept');

SELECT * FROM finish();
ROLLBACK;
