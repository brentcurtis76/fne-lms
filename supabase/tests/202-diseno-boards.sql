-- =============================================================================
-- 202-diseno-boards.sql — Diseño 2027, release 3, part 5:
-- migration 20261213100400_diseno_boards.sql.
--
--   0. catalog: who may execute each of the 11 functions, definer, fixed
--      search path, all STABLE; the school board's columns
--   1. the home before any act: diseno_home() is release 2's untouched, for
--      everybody (against a copy of release 2's body); diseno_home_more()
--      gives empty lists to a person with nothing new; Marta's card (Irene
--      and Bruno as collaborators, the drafts counted, Lucía as contraparte);
--      Irene's «Donde colaboro»; the vía cards with the legado states
--   2. S29: Ana, Sofía and Nora get the 5° A's counts with the drafts
--      counted, and no id, text or name of a promesa; Marta, Lucía, Carla,
--      Hugo and Mario are refused exactly as for a school that does not
--      exist (and so is a switched-off school); the overseers read no draft
--   3. diseno_home_has_anything and diseno_menu for every person, against
--      release 2's answer; the menu entry never leads to an empty home
--   4. Marta proposes: «Esperan tu respuesta» for Lucía (contraparte) and
--      Raúl (provider); the board counts the proposal; the community board
--      shows nothing of it
--   5. Lucía accepts, Raúl answers: «Prometida»; the count moves; the
--      overseers and the community read it; nothing waits any more
--   6. a new draft changes no number on the community board; another
--      community, the outsider of a switched-off school and people with no
--      community get nothing
--  6b. fifth mend of the third reading: a lider_generacion with no community
--      role gets «de mi comunidad» and the communities of the generation
--      they lead (of the role's school, switched on), not another
--      generation's, not a switched-off school's; each community once; the
--      same communities diseno_combined_can_ask_for lets them ask; a leader
--      role of one school that names a generation or a community of another
--      gives nothing at the other
--   7. comments to answer for the person a cargo
--   8. a removed collaborator: false again
--   9. school A switched off: everybody three times false, empty homes (both
--      functions), no board
--  10. deleting a person, a community and the schools succeeds
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(72);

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
-- The caller's identity without leaving the owner's role: release 2's bodies
-- below run as their owner did, with auth.uid() = that person.
CREATE OR REPLACE FUNCTION pg_temp.as_claim(p text) RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  PERFORM set_config('request.jwt.claims',
                     json_build_object('sub', pg_temp.uid(p), 'role', 'authenticated')::text, true);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.keys(j jsonb) RETURNS text AS $$
  SELECT array_to_string(ARRAY(SELECT x FROM jsonb_object_keys(j) AS x ORDER BY x COLLATE "C"), ',');
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.all_ps() RETURNS text[] AS $$
  SELECT ARRAY['ana', 'pablo', 'marta', 'lucia', 'raul', 'carla', 'bruno', 'irene', 'elena', 'diego', 'sofia',
               'nora', 'hugo', 'mario'];
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.all_as(ps text[], v text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT w || ':' || v FROM unnest(ps) WITH ORDINALITY AS t(w, o) ORDER BY o);
$$ LANGUAGE sql;
-- One query run as a person: its single text value, '<null>', or
-- 'ERR:<sqlstate>:<message>'. Always back to the owner afterwards.
CREATE OR REPLACE FUNCTION pg_temp.q(who text, sql text) RETURNS text AS $$
DECLARE
  v text;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    EXECUTE sql INTO v;
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN 'ERR:' || SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN COALESCE(v, '<null>');
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.q_all(ps text[], sql text) RETURNS text[] AS $$
DECLARE
  w   text;
  out text[] := '{}';
BEGIN
  FOREACH w IN ARRAY ps LOOP
    out := out || (w || ':' || pg_temp.q(w, sql));
  END LOOP;
  RETURN out;
END;
$$ LANGUAGE plpgsql;

-- Release 2's diseno_home() and diseno_home_has_anything(), word for word
-- (20261212100100_diseno_disenos.sql), to compare the new answers with.
CREATE OR REPLACE FUNCTION pg_temp.r2_home() RETURNS jsonb AS $$
  WITH cursos AS (
    SELECT d.id, d.school_id, left(s.name, 200) AS school_name, d.year, d.subject_kind, d.subject_label,
           EXISTS (SELECT 1 FROM public.diseno_delivery dl
                    WHERE dl.diseno_id = d.id
                      AND dl.informe_id = public.diseno_inherited_informe_id(d.school_id, d.year, d.course_year_id, d.area))
             AS entregado
      FROM public.diseno_assignment a
      JOIN public.diseno d
        ON d.school_id = a.school_id AND d.year = a.year
       AND ((a.course_year_id IS NOT NULL AND d.course_year_id = a.course_year_id)
            OR (a.area IS NOT NULL AND d.area = a.area))
      JOIN public.schools s ON s.id = d.school_id
     WHERE auth.uid() IS NOT NULL
       AND a.person_id = auth.uid()
       AND a.is_active
       AND public.diseno_switch_enabled(d.school_id)
       AND public.diseno_has_school_tie_for(auth.uid(), d.school_id)
  ), informes AS (
    SELECT i.id, v.id AS version_id, i.school_id, left(s.name, 200) AS school_name, i.subject_label, i.year,
           v.title, v.written_on,
           COALESCE((SELECT jsonb_agg(au.author_name ORDER BY au.author_order)
                       FROM public.diseno_informe_version_author au WHERE au.version_id = v.id), '[]'::jsonb) AS authors
      FROM public.diseno_informe_person ip
      JOIN public.diseno_informe i ON i.id = ip.informe_id
      JOIN public.diseno_informe_version v ON v.informe_id = i.id AND v.version_no = i.current_version_no
      JOIN public.schools s ON s.id = i.school_id
     WHERE auth.uid() IS NOT NULL
       AND ip.person_id = auth.uid()
       AND ip.active
       AND public.diseno_can_read_informe_version_for(auth.uid(), v.id)
  )
  SELECT jsonb_build_object(
    'mis_cursos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                     'diseno_id', c.id, 'school_id', c.school_id, 'school_name', c.school_name,
                                     'year', c.year, 'subject_kind', c.subject_kind, 'subject_label', c.subject_label,
                                     'legado_entregado', c.entregado)
                                   ORDER BY c.school_name, c.year, c.subject_label, c.id)
                              FROM cursos c), '[]'::jsonb),
    'mi_informe', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                     'informe_id', x.id, 'version_id', x.version_id, 'school_id', x.school_id,
                                     'school_name', x.school_name, 'subject_label', x.subject_label, 'year', x.year,
                                     'title', x.title, 'authors', x.authors, 'written_on', x.written_on)
                                   ORDER BY x.year, x.subject_label, x.id)
                              FROM informes x), '[]'::jsonb))
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.r2_has() RETURNS boolean AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1
              FROM public.diseno_assignment a
              JOIN public.diseno d
                ON d.school_id = a.school_id AND d.year = a.year
               AND ((a.course_year_id IS NOT NULL AND d.course_year_id = a.course_year_id)
                    OR (a.area IS NOT NULL AND d.area = a.area))
             WHERE a.person_id = auth.uid()
               AND a.is_active
               AND public.diseno_switch_enabled(d.school_id)
               AND public.diseno_has_school_tie_for(auth.uid(), d.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_informe_person ip
                 JOIN public.diseno_informe i ON i.id = ip.informe_id
                 JOIN public.diseno_informe_version v ON v.informe_id = i.id AND v.version_no = i.current_version_no
                WHERE ip.person_id = auth.uid()
                  AND ip.active
                  AND public.diseno_can_read_informe_version_for(auth.uid(), v.id)))
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.r2(who text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_claim(who);
  v := pg_temp.r2_home();
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.r2h(who text) RETURNS text AS $$
DECLARE
  v boolean;
BEGIN
  PERFORM pg_temp.as_claim(who);
  v := pg_temp.r2_has();
  PERFORM pg_temp.reset_auth();
  RETURN v::text;
END;
$$ LANGUAGE plpgsql;
-- The new readers, as a person.
CREATE OR REPLACE FUNCTION pg_temp.home(who text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_home();
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.more(who text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_home_more();
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
-- diseno_home_more() of a person with nothing new.
CREATE OR REPLACE FUNCTION pg_temp.more_empty() RETURNS jsonb AS $$
  SELECT '{"cursos": [], "donde_colaboro": [], "esperan": {"promesas": [], "comentarios": []}}'::jsonb;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.has(who text) RETURNS text AS $$
DECLARE
  v boolean;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_home_has_anything();
  PERFORM pg_temp.reset_auth();
  RETURN v::text;
END;
$$ LANGUAGE plpgsql;
-- 'diseno/comunidad/colegio/year'.
CREATE OR REPLACE FUNCTION pg_temp.menu(who text) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_menu();
  PERFORM pg_temp.reset_auth();
  RETURN concat_ws('/', v ->> 'diseno', v ->> 'comunidad', v ->> 'colegio', v ->> 'year')
         || CASE WHEN pg_temp.keys(v) = 'colegio,comunidad,diseno,year' THEN '' ELSE '/other keys' END;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.esp_list(who text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_esperan_respuesta();
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
-- The people for whom the internal diseno_esperan_any_for and the committed
-- diseno_esperan_respuesta() disagree (none expected).
CREATE OR REPLACE FUNCTION pg_temp.esp_mismatch() RETURNS text[] AS $$
DECLARE
  w   text;
  a   boolean;
  b   boolean;
  out text[] := '{}';
BEGIN
  FOREACH w IN ARRAY pg_temp.all_ps() LOOP
    a := public.diseno_esperan_any_for(pg_temp.uid(w));
    b := pg_temp.esp_list(w) <> '[]'::jsonb;
    IF a IS DISTINCT FROM b THEN
      out := out || (w || ':' || COALESCE(a::text, 'null') || '/' || COALESCE(b::text, 'null'));
    END IF;
  END LOOP;
  RETURN out;
END;
$$ LANGUAGE plpgsql;
-- Whether a person's home (diseno_home and diseno_home_more together) shows
-- anything at all.
CREATE OR REPLACE FUNCTION pg_temp.shows(who text) RETURNS boolean AS $$
  SELECT jsonb_array_length(h -> 'mis_cursos') > 0 OR jsonb_array_length(h -> 'mi_informe') > 0
      OR jsonb_array_length(m -> 'cursos') > 0 OR jsonb_array_length(m -> 'donde_colaboro') > 0
      OR jsonb_array_length(m -> 'esperan' -> 'promesas') > 0 OR jsonb_array_length(m -> 'esperan' -> 'comentarios') > 0
    FROM (SELECT pg_temp.home(who) AS h, pg_temp.more(who) AS m) z;
$$ LANGUAGE sql;
-- A home card: 'label|legado_entregado|collaborators|count|by state|contraparte|a cargo'.
CREATE OR REPLACE FUNCTION pg_temp.card(c jsonb) RETURNS text AS $$
  SELECT concat_ws('|', c ->> 'subject_label', c ->> 'legado_entregado', c -> 'colaboradores',
                   c ->> 'colaboradores_count', c -> 'promesas_por_estado', COALESCE(c ->> 'contraparte_name', '-'),
                   COALESCE(c ->> 'a_cargo_name', '-'));
$$ LANGUAGE sql;
-- The first card of mis_cursos (diseno_home) with the first entry of cursos
-- (diseno_home_more) laid over it, as one card; 'ids differ' when the two are
-- not the same diseño.
CREATE OR REPLACE FUNCTION pg_temp.mcard(who text) RETURNS text AS $$
  SELECT CASE WHEN (h -> 'mis_cursos' -> 0 ->> 'diseno_id') IS NOT DISTINCT FROM (m -> 'cursos' -> 0 ->> 'diseno_id')
              THEN pg_temp.card((h -> 'mis_cursos' -> 0) || (m -> 'cursos' -> 0))
              ELSE 'ids differ' END
    FROM (SELECT pg_temp.home(who) AS h, pg_temp.more(who) AS m) z;
$$ LANGUAGE sql;
-- «Esperan tu respuesta» of a home: '<as>:<promesa>,...|<diseño>=<open>,...',
-- or '<none>' when both of its lists are empty.
CREATE OR REPLACE FUNCTION pg_temp.esp(who text) RETURNS text AS $$
DECLARE
  h jsonb := pg_temp.more(who);
BEGIN
  IF h -> 'esperan' = '{"promesas": [], "comentarios": []}'::jsonb THEN
    RETURN '<none>';
  END IF;
  RETURN COALESCE((SELECT string_agg((x ->> 'as') || ':' || COALESCE(kk.name, '?'), ',' ORDER BY o)
                     FROM jsonb_array_elements(h -> 'esperan' -> 'promesas') WITH ORDINALITY AS t(x, o)
                     LEFT JOIN k kk ON kk.id = (x ->> 'promesa_id')::uuid), '')
         || '|'
         || COALESCE((SELECT string_agg(COALESCE(kk.name, '?') || '=' || (x ->> 'open'), ',' ORDER BY o)
                        FROM jsonb_array_elements(h -> 'esperan' -> 'comentarios') WITH ORDINALITY AS t(x, o)
                        LEFT JOIN k kk ON kk.id = (x ->> 'diseno_id')::uuid), '');
END;
$$ LANGUAGE plpgsql;
-- The school board as a person sees it: rows 'kind|label|diseño|a cargo|legado|state|count' joined by ';',
-- or 'ERR:<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.board(who text, school integer DEFAULT 920201) RETURNS text AS $$
DECLARE
  v text;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    SELECT COALESCE(string_agg(concat_ws('|', b.kind, b.label, COALESCE(kk.name, '?'), COALESCE(b.cargo, '-'),
                                         b.legado, COALESCE(b.st, '-'), b.n::text), ';' ORDER BY b.o), '')
      INTO v
      FROM public.diseno_board_counts(school, 2027) WITH ORDINALITY AS b(kind, label, did, cargo, legado, st, n, o)
      LEFT JOIN k kk ON kk.id = b.did;
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN 'ERR:' || SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
-- The board's whole answer as text (every column of every row).
CREATE OR REPLACE FUNCTION pg_temp.board_raw(who text) RETURNS text AS $$
  SELECT pg_temp.q(who, 'SELECT string_agg(to_jsonb(b)::text, '' '') FROM public.diseno_board_counts(920201, 2027) b');
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.board_rest() RETURNS text AS $$
  SELECT ';course|6 BASICO B|d6|Elena Paz|sin_legado|-|0;via|Liderazgo|dL|Ana Fuentes|entregado|-|0'
         || ';via|Propósito|dP|Pablo Rey|cargado|-|0';
$$ LANGUAGE sql;
-- The community board as a person sees it:
-- '<community>[is_leader,puede_pedir_informe]{label/a cargo/diseño or -/by state/<promesa>@state@hito@date,...;...}'.
CREATE OR REPLACE FUNCTION pg_temp.cbraw(who text, yr integer DEFAULT NULL) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_community_board(yr);
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.cbt(v jsonb) RETURNS text AS $$
  SELECT COALESCE(string_agg(
           COALESCE(kc.name, '?') || '[' || (c ->> 'is_leader') || ',' || (c ->> 'puede_pedir_informe') || ']{'
           || COALESCE((SELECT string_agg(concat_ws('/', s ->> 'subject_label', COALESCE(s ->> 'a_cargo_name', '-'),
                                                    COALESCE(kd.name, '-'), s -> 'por_estado',
                                                    COALESCE((SELECT string_agg(concat_ws('@', COALESCE(kp.name, '?'), p ->> 'state',
                                                                                          COALESCE(p -> 'proximo_hito' ->> 'nombre', '-'),
                                                                                          COALESCE(p -> 'proximo_hito' ->> 'fecha_fin', '-')),
                                                                                ',' ORDER BY po)
                                                                FROM jsonb_array_elements(s -> 'promesas') WITH ORDINALITY AS t2(p, po)
                                                                LEFT JOIN k kp ON kp.id = (p ->> 'promesa_id')::uuid), '')),
                                          ';' ORDER BY so)
                          FROM jsonb_array_elements(c -> 'cursos') WITH ORDINALITY AS t1(s, so)
                          LEFT JOIN k kd ON kd.id = (s ->> 'diseno_id')::uuid), '')
           || '}', ' ' ORDER BY co), '')
    FROM jsonb_array_elements(v -> 'comunidades') WITH ORDINALITY AS t0(c, co)
    LEFT JOIN k kc ON kc.id = (c ->> 'community_id')::uuid;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.cb(who text) RETURNS text AS $$
  SELECT pg_temp.cbt(pg_temp.cbraw(who));
$$ LANGUAGE sql;
-- Writing a promesa (the committed function): 'saved' or '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.save_x(who text, pk text, f jsonb) RETURNS text AS $$
DECLARE
  v uuid;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_save(pg_temp.k('d5'), NULL, NULL, f);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  INSERT INTO k VALUES (pk, v);
  RETURN 'saved';
END;
$$ LANGUAGE plpgsql;
-- An act on a promesa with the expectations the page would send now (the
-- promesa's revision too, when the table carries one).
CREATE OR REPLACE FUNCTION pg_temp.act(who text, pk text, a text, pl jsonb DEFAULT '{}'::jsonb) RETURNS text AS $$
DECLARE
  r record;
  v jsonb;
BEGIN
  SELECT p.state, p.proposal_round, p.current_terms_id, to_jsonb(p) -> 'revision' AS rev
    INTO r FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  IF r.rev IS NOT NULL AND jsonb_typeof(r.rev) <> 'null' THEN
    pl := pl || jsonb_build_object('expected_revision', r.rev);
  END IF;
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_act(pg_temp.k(pk), a, r.state, r.proposal_round, r.current_terms_id, pl);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'state=' || (v ->> 'state');
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.full_fields(pkey text, conds jsonb) RETURNS jsonb AS $$
  SELECT jsonb_build_object(
    'practica_key', pkey, 'nivel_partida', 1, 'nivel_prometido', 3, 'fecha', '2027-11-30',
    'evidencia', 'Las rúbricas aplicadas y lo que dicen los estudiantes',
    'hitos', jsonb_build_array(jsonb_build_object('nombre', 'Primera aplicación', 'mes_inicio', '2027-04',
                                                  'fecha_fin', '2027-05-31', 'evidencia', 'Trabajos revisados')),
    'condiciones', conds);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.cid(pk text, who text) RETURNS uuid AS $$
  SELECT c.id FROM public.diseno_condicion c JOIN public.diseno_promesa p ON p.current_terms_id = c.terms_id
   WHERE p.id = pg_temp.k(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
-- «Agregar personas», «Quitar», a comment in «Conversación del curso» and
-- «Resuelto» on the 5° A (the committed functions).
CREATE OR REPLACE FUNCTION pg_temp.add(who text, people text[]) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_collaborators_add(pg_temp.k('d5'),
                                         ARRAY(SELECT pg_temp.uid(x) FROM unnest(people) WITH ORDINALITY AS t(x, o) ORDER BY o));
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'added=' || jsonb_array_length(v -> 'added')::text;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.rm(who text, person text) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_collaborator_remove(pg_temp.k('d5'), pg_temp.uid(person));
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'removal=' || (v ->> 'removal');
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.cw(who text, ck text, body text) RETURNS text AS $$
DECLARE
  v uuid;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_comment_write(pg_temp.k('d5'), NULL::uuid, NULL::text, NULL::uuid, body, NULL::uuid);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  INSERT INTO k VALUES (ck, v);
  RETURN 'written';
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.resolve(who text, ck text) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_comment_resolve(pg_temp.k(ck));
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'resolved';
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 0. Catalog (13)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_communities_for(uuid)',         false),
  ('public.diseno_a_cargo_name(uuid)',            false),
  ('public.diseno_home_card_extra(uuid)',         false),
  ('public.diseno_esperan_any_for(uuid)',         false),
  ('public.diseno_home_has_anything_for(uuid)',   false),
  ('public.diseno_menu_for(uuid)',                false),
  ('public.diseno_board_counts(integer, integer)', true),
  ('public.diseno_community_board(integer)',      true),
  ('public.diseno_home_more()',                   true),
  ('public.diseno_home_has_anything()',           true),
  ('public.diseno_menu()',                        true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND NOT has_function_privilege('service_role', f.sig, 'EXECUTE')
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure)
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER, search path pinned, EXECUTE authenticated=%s and nobody else', f.sig, f.auth_x))
FROM fn f ORDER BY f.sig;
SELECT ok((SELECT bool_and(p.provolatile = 's') AND count(*) = 11
             FROM fn f JOIN pg_proc p ON p.oid = f.sig::regprocedure),
  'every function of the migration is STABLE: it reads and never writes');
SELECT is(pg_get_function_result('public.diseno_board_counts(integer, integer)'::regprocedure),
  'TABLE(subject_kind text, subject_label text, diseno_id uuid, a_cargo_name text, legado_state text, state text, count integer)',
  'the school board answers these seven columns and nothing else');

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (920201) on, school B (920202) off.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27e_' || p, 'd27e-' || p || '@example.test')
FROM unnest(pg_temp.all_ps()) p;
INSERT INTO public.profiles (id, name, email)
SELECT pg_temp.uid(p), n, 'd27e-' || p || '@example.test' FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('lucia', 'Lucía Mena'),
  ('raul', 'Raúl Pinto'), ('carla', 'Carla Núñez'), ('bruno', 'Bruno Lagos'), ('irene', 'Irene Soto'),
  ('elena', 'Elena Paz'), ('diego', 'Diego Lara'), ('sofia', 'Sofía Bravo'), ('nora', 'Nora Vidal'),
  ('hugo', 'Hugo Sáez'), ('mario', 'Mario Gil')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email;
INSERT INTO public.schools (id, name) VALUES
  (920201, 'D27E Colegio Los Aromos (pgTAP 202)'),
  (920202, 'D27E Escuela El Maitén (pgTAP 202)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (920201, true), (920202, false);
-- A database made from structure alone has none of the rows a migration wrote. This file reads the settings at
-- their built defaults (20261211100000) and acts on promesas, which read the state table diseno_transition
-- (20261213100200); so it writes those rows as the migrations do, each only when it is missing. On a database
-- built from the migrations the rows are there and these statements write nothing.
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
INSERT INTO public.diseno_transition (from_state, actor_kind, act, to_state, to_state_else, release, row_no, inferred) VALUES
  ('borrador',               'realizador',  'proponer',               'propuesta',              NULL,               3, 1,  false),
  ('borrador',               'realizador',  'eliminar',               'borrador',               NULL,               3, 2,  false),
  ('borrador',               'realizador',  'editar',                 'borrador',               NULL,               3, 3,  false),
  ('devuelta',               'realizador',  'editar',                 'devuelta',               NULL,               3, 3,  false),
  ('propuesta',              'contraparte', 'aceptar',                'prometida',              'propuesta',        3, 4,  false),
  ('propuesta',              'contraparte', 'devolver',               'devuelta',               NULL,               3, 5,  false),
  ('propuesta',              'provider',    'cuenta_conmigo',         'prometida',              'propuesta',        3, 6,  false),
  ('propuesta',              'provider',    'no_puedo',               'devuelta',               NULL,               3, 7,  false),
  ('propuesta',              'realizador',  'retirar',                'borrador',               NULL,               3, 8,  false),
  ('devuelta',               'realizador',  'proponer',               'propuesta',              NULL,               3, 9,  false),
  ('devuelta',               'realizador',  'retirar',                'borrador',               NULL,               3, 10, true),
  ('prometida',              'realizador',  'revocar',                'revocada',               NULL,               3, 11, false),
  ('en_renegociacion',       'realizador',  'revocar',                'revocada',               NULL,               3, 11, true),
  ('prometida',              'realizador',  'renegociar',             'en_renegociacion',       NULL,               4, 12, false),
  ('en_renegociacion',       'contraparte', 'aceptar_renegociacion',  'prometida',              'en_renegociacion', 4, 13, false),
  ('en_renegociacion',       'provider',    'cuenta_conmigo',         'prometida',              'en_renegociacion', 4, 14, false),
  ('en_renegociacion',       'provider',    'no_puedo',               'prometida',              NULL,               4, 15, false),
  ('en_renegociacion',       'contraparte', 'rechazar_renegociacion', 'prometida',              NULL,               4, 16, false),
  ('en_renegociacion',       'realizador',  'retirar_renegociacion',  'prometida',              NULL,               4, 17, true),
  ('prometida',              'realizador',  'declarar_cumplimiento',  'cumplimiento_declarado', NULL,               4, 18, false),
  ('prometida',              'contraparte', 'abrir_reclamo',          'en_reclamo',             NULL,               4, 19, false),
  ('en_renegociacion',       'contraparte', 'abrir_reclamo',          'en_reclamo',             NULL,               4, 19, true),
  ('cumplimiento_declarado', 'contraparte', 'declarar_satisfaccion',  'cumplida',               NULL,               4, 20, false),
  ('cumplimiento_declarado', 'contraparte', 'abrir_reclamo',          'en_reclamo',             NULL,               4, 21, false),
  ('en_reclamo',             'realizador',  'proponer_reparacion',    'en_reclamo',             NULL,               4, 22, false),
  ('en_reclamo',             'contraparte', 'aceptar_reparacion',     'cerrada_con_reparacion', NULL,               4, 23, false),
  ('en_reclamo',             'contraparte', 'devolver_reparacion',    'en_reclamo',             NULL,               4, 24, false),
  ('cerrada_con_reparacion', 'realizador',  'nueva_promesa',          'cerrada_con_reparacion', NULL,               4, 25, false),
  ('prometida',              'realizador',  'avance',                 'prometida',              NULL,               4, 26, false),
  ('prometida',              'realizador',  'declarar_hito',          'prometida',              NULL,               4, 26, false),
  ('prometida',              'realizador',  'alerta_condicion',       'prometida',              NULL,               4, 26, false),
  ('prometida',              'realizador',  'dicha_ante_claustro',    'prometida',              NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'avance',                 'en_renegociacion',       NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'declarar_hito',          'en_renegociacion',       NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'alerta_condicion',       'en_renegociacion',       NULL,               4, 26, false),
  ('en_renegociacion',       'realizador',  'dicha_ante_claustro',    'en_renegociacion',       NULL,               4, 26, false),
  ('prometida',              'contraparte', 'hito_satisfaccion',      'prometida',              NULL,               4, 27, false),
  ('prometida',              'contraparte', 'hito_devolver',          'prometida',              NULL,               4, 27, false),
  ('prometida',              'contraparte', 'responder_avance',       'prometida',              NULL,               4, 27, false),
  ('en_renegociacion',       'contraparte', 'hito_satisfaccion',      'en_renegociacion',       NULL,               4, 27, false),
  ('en_renegociacion',       'contraparte', 'hito_devolver',          'en_renegociacion',       NULL,               4, 27, false),
  ('en_renegociacion',       'contraparte', 'responder_avance',       'en_renegociacion',       NULL,               4, 27, false),
  ('prometida',              'provider',    'responder_alerta',       'prometida',              NULL,               4, 28, false),
  ('en_renegociacion',       'provider',    'responder_alerta',       'en_renegociacion',       NULL,               4, 28, false),
  ('borrador',               'system',      'cambio_a_cargo',         'borrador',               NULL,               4, 29, true),
  ('propuesta',              'system',      'cambio_a_cargo',         'propuesta',              NULL,               4, 29, true),
  ('devuelta',               'system',      'cambio_a_cargo',         'devuelta',               NULL,               4, 29, true),
  ('prometida',              'system',      'cambio_a_cargo',         'prometida',              NULL,               4, 29, true),
  ('en_renegociacion',       'system',      'cambio_a_cargo',         'en_renegociacion',       NULL,               4, 29, true),
  ('cumplimiento_declarado', 'system',      'cambio_a_cargo',         'cumplimiento_declarado', NULL,               4, 29, true),
  ('en_reclamo',             'system',      'cambio_a_cargo',         'en_reclamo',             NULL,               4, 29, true),
  ('borrador',               'system',      'cambio_contraparte',     'borrador',               NULL,               3, 30, true),
  ('propuesta',              'system',      'cambio_contraparte',     'propuesta',              NULL,               3, 30, true),
  ('devuelta',               'system',      'cambio_contraparte',     'devuelta',               NULL,               3, 30, true),
  ('prometida',              'system',      'cambio_contraparte',     'prometida',              NULL,               3, 30, true),
  ('en_renegociacion',       'system',      'cambio_contraparte',     'en_renegociacion',       NULL,               3, 30, true),
  ('cumplimiento_declarado', 'system',      'cambio_contraparte',     'cumplimiento_declarado', NULL,               3, 30, true),
  ('en_reclamo',             'system',      'cambio_contraparte',     'en_reclamo',             NULL,               3, 30, true)
ON CONFLICT (from_state, actor_kind, act) DO NOTHING;
INSERT INTO k VALUES
  ('C1', '20200000-0000-4000-8000-0000000000c1'), ('C2', '20200000-0000-4000-8000-0000000000c2'),
  ('CB', '20200000-0000-4000-8000-0000000000cb'),
  ('m1', '20200000-0000-4000-8000-0000000001a1'), ('m2', '20200000-0000-4000-8000-0000000001a2'),
  ('m3', '20200000-0000-4000-8000-0000000001a3'),
  ('TE', '20200000-0000-4000-8000-0000000002e1'), ('SE', '20200000-0000-4000-8000-0000000003e1'),
  ('sA', '20200000-0000-4000-8000-0000000270a0'), ('sB', '20200000-0000-4000-8000-0000000270b0'),
  ('cy5', '20200000-0000-4000-8000-0000000275a0'), ('cy6', '20200000-0000-4000-8000-0000000276b0'),
  ('cyB', '20200000-0000-4000-8000-0000000275f0'),
  ('d5', '20200000-0000-4000-8000-000000000d05'), ('d6', '20200000-0000-4000-8000-000000000d06'),
  ('dL', '20200000-0000-4000-8000-000000000d11'), ('dP', '20200000-0000-4000-8000-000000000d12'),
  ('dB', '20200000-0000-4000-8000-000000000db5'),
  ('IL', '20200000-0000-4000-8000-0000000004a1'), ('IP', '20200000-0000-4000-8000-0000000004a2');
-- C1: Marta, Raúl, Carla, Bruno, Irene, led by Lucía. C2: Diego. CB (school
-- B, off): Hugo. The equipo directivo and Elena have no community.
INSERT INTO public.growth_communities (id, school_id, name) VALUES
  (pg_temp.k('C1'), 920201, 'D27E Comunidad Uno (pgTAP 202)'),
  (pg_temp.k('C2'), 920201, 'D27E Comunidad Dos (pgTAP 202)'),
  (pg_temp.k('CB'), 920202, 'D27E Comunidad Maitén (pgTAP 202)');
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, pg_temp.k(c), true FROM (VALUES
  ('ana',   'equipo_directivo', 920201,        NULL),
  ('pablo', 'equipo_directivo', 920201,        NULL),
  ('marta', 'docente',          920201,        'C1'),
  ('lucia', 'lider_comunidad',  920201,        'C1'),
  ('raul',  'docente',          920201,        'C1'),
  ('carla', 'docente',          920201,        'C1'),
  ('bruno', 'docente',          920201,        'C1'),
  ('irene', 'docente',          920201,        'C1'),
  ('elena', 'docente',          920201,        NULL),
  ('diego', 'docente',          920201,        'C2'),
  ('sofia', 'consultor',        NULL::integer, NULL),
  ('nora',  'admin',            NULL::integer, NULL),
  ('hugo',  'docente',          920202,        'CB'),
  ('mario', 'consultor',        NULL::integer, NULL)) v(p, r, s, c);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 920201, true, 'monitoring'),
  (pg_temp.uid('mario'), 920202, true, 'monitoring');

-- The rubric of the 5° A (three prácticas), fixed as the basis of its diseño.
CREATE OR REPLACE FUNCTION pg_temp.md(m text, nm text, ord integer) RETURNS jsonb AS $$
  SELECT jsonb_build_object('id', pg_temp.k(m), 'name', nm, 'display_order', ord,
                            'indicators', jsonb_build_array(jsonb_build_object(
                              'id', gen_random_uuid(), 'name', 'Criterios claros', 'category', 'profundidad',
                              'display_order', 1, 'level_2_descriptor', btrim(nm) || ' nivel 2')));
$$ LANGUAGE sql;
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (920290, 'Grade 202 quinto', 920290);
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  (pg_temp.k('TE'), 'evaluacion', '202.1', 'D27E Evaluación (pgTAP 202)', 'published', 920290);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('SE'), pg_temp.k('TE'), '202.1', jsonb_build_object('objectives', jsonb_build_array(
     jsonb_build_object('id', gen_random_uuid(), 'name', 'Diseño de la evaluación', 'display_order', 1,
                        'modules', jsonb_build_array(pg_temp.md('m1', 'Construcción de rúbricas', 1),
                                                     pg_temp.md('m2', 'Retroalimentación oportuna', 2),
                                                     pg_temp.md('m3', 'Autoevaluación', 3))))),
   '2026-02-01T12:00:00Z');

-- 2027, confirmed. School A: 5 BASICO A (Marta), 6 BASICO B (Elena), the vías
-- Liderazgo (Ana) and Propósito (Pablo). School B (off): 5 BASICO A (Hugo).
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  (pg_temp.k('sA'), 920201, 2027, 300, ARRAY['5_basico', '6_basico'], '{"5_basico": 1, "6_basico": 1}', 'semestral', 3,
   true, 'confirmed', '{}', now()),
  (pg_temp.k('sB'), 920202, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2,
   true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
VALUES
  (pg_temp.k('cy5'), pg_temp.k('sA'), 920201, 2027, '5_basico', '5 BASICO A', 920290, 'opens'),
  (pg_temp.k('cy6'), pg_temp.k('sA'), 920201, 2027, '6_basico', '6 BASICO B', 920290, 'opens'),
  (pg_temp.k('cyB'), pg_temp.k('sB'), 920202, 2027, '5_basico', '5 BASICO A', 920290, 'opens');
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT pg_temp.k(sy), s, 2027, pg_temp.k(cy), a, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('sA', 920201, 'cy5', NULL,        'marta', 'Marta Ríos'),
  ('sA', 920201, 'cy6', NULL,        'elena', 'Elena Paz'),
  ('sA', 920201, NULL,  'liderazgo', 'ana',   'Ana Fuentes'),
  ('sA', 920201, NULL,  'proposito', 'pablo', 'Pablo Rey'),
  ('sB', 920202, 'cyB', NULL,        'hugo',  'Hugo Sáez')) v(sy, s, cy, a, p, n);
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  (pg_temp.k('d5'), 920201, 2027, 'course', pg_temp.k('cy5'), NULL,        '5 BASICO A', 'job'),
  (pg_temp.k('d6'), 920201, 2027, 'course', pg_temp.k('cy6'), NULL,        '6 BASICO B', 'job'),
  (pg_temp.k('dL'), 920201, 2027, 'via',    NULL,             'liderazgo', 'Liderazgo',  'job'),
  (pg_temp.k('dP'), 920201, 2027, 'via',    NULL,             'proposito', 'Propósito',  'job'),
  (pg_temp.k('dB'), 920202, 2027, 'course', pg_temp.k('cyB'), NULL,        '5 BASICO A', 'job');
INSERT INTO public.diseno_ruta_basis (diseno_id, school_id, area, template_snapshot_id, basis) VALUES
  (pg_temp.k('d5'), 920201, 'evaluacion', pg_temp.k('SE'), 'published');
-- The 2026 legados of the two vías (only what the legado state reads: an
-- informe with a current version): Liderazgo's delivered to Ana, Propósito's
-- loaded and not delivered. The courses have none.
INSERT INTO public.diseno_informe (id, school_id, year, subject_kind, area, subject_label, current_version_no) VALUES
  (pg_temp.k('IL'), 920201, 2026, 'via', 'liderazgo', 'Liderazgo', 1),
  (pg_temp.k('IP'), 920201, 2026, 'via', 'proposito', 'Propósito', 1);
INSERT INTO public.diseno_delivery (diseno_id, informe_id, school_id, person_id, person_key, person_name, step) VALUES
  (pg_temp.k('dL'), pg_temp.k('IL'), 920201, pg_temp.uid('ana'), pg_temp.uid('ana'), 'Ana Fuentes', 'job');

-- Marta's two drafts (P1 with a condición for Raúl, P2 without) and her two
-- collaborators, through the committed functions.
CREATE TEMP TABLE setup (step text PRIMARY KEY, result text) ON COMMIT DROP;
INSERT INTO setup VALUES
  ('P1', pg_temp.save_x('marta', 'P1', pg_temp.full_fields('evaluacion:construccion de rubricas',
           jsonb_build_array(jsonb_build_object('texto', 'Dos horas de planificación conjunta',
                                                'provider_id', pg_temp.uid('raul'))))));
INSERT INTO setup VALUES
  ('P2', pg_temp.save_x('marta', 'P2', pg_temp.full_fields('evaluacion:retroalimentacion oportuna', '[]'::jsonb)));
INSERT INTO setup VALUES ('add', pg_temp.add('marta', ARRAY['irene', 'bruno']));

-- ---------------------------------------------------------------------------
-- 1. The home before any act (7)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[(SELECT string_agg(s.step || '=' || s.result, ',' ORDER BY s.step COLLATE "C") FROM setup s),
                (SELECT count(*)::text || ':' || COALESCE(bool_and(p.state = 'borrador')::text, 'null')
                   FROM public.diseno_promesa p WHERE p.diseno_id = pg_temp.k('d5')),
                COALESCE((public.diseno_resolve_contraparte(pg_temp.k('d5')) = pg_temp.uid('lucia'))::text, 'null'),
                (SELECT COALESCE(string_agg(c.person_name, ',' ORDER BY c.person_name COLLATE "C"), '')
                   FROM public.diseno_collaborator c WHERE c.diseno_id = pg_temp.k('d5') AND c.removed_at IS NULL),
                COALESCE((public.diseno_inherited_informe_id(920201, 2027::smallint, NULL::uuid, 'liderazgo')
                          = pg_temp.k('IL'))::text, 'null'),
                COALESCE((public.diseno_inherited_informe_id(920201, 2027::smallint, NULL::uuid, 'proposito')
                          = pg_temp.k('IP'))::text, 'null'),
                (public.diseno_inherited_informe_id(920201, 2027::smallint, pg_temp.k('cy5'), NULL::text) IS NULL)::text],
  ARRAY['P1=saved,P2=saved,add=added=2', '2:true', 'true', 'Bruno Lagos,Irene Soto', 'true', 'true', 'true'],
  'fixtures: Marta''s two drafts, Irene and Bruno her collaborators, Lucía the contraparte of the 5° A; the vías have a legado, the courses none');
SELECT is(ARRAY(SELECT p || ':' || (pg_temp.home(p) = pg_temp.r2(p))::text
                  FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  pg_temp.all_as(pg_temp.all_ps(), 'true'),
  'for everybody, diseno_home() is release 2''s: its whole answer equals release 2''s body, every key and value');
SELECT is(ARRAY(SELECT p || ':' || (pg_temp.more(p) = pg_temp.more_empty())::text
                  FROM unnest(ARRAY['lucia', 'raul', 'carla', 'diego', 'sofia', 'nora', 'hugo', 'mario'])
                       WITH ORDINALITY AS t(p, o)
                 ORDER BY o),
  pg_temp.all_as(ARRAY['lucia', 'raul', 'carla', 'diego', 'sofia', 'nora', 'hugo', 'mario'], 'true'),
  'diseno_home_more(): a person with nothing new gets its three keys with empty lists, and no other key');
SELECT is(ARRAY[pg_temp.keys(m), jsonb_array_length(m -> 'cursos')::text,
                ((m -> 'cursos' -> 0 ->> 'diseno_id') = pg_temp.k('d6')::text)::text,
                ((m -> 'cursos' -> 0) - 'diseno_id')::text,
                jsonb_array_length(m -> 'donde_colaboro')::text, (m -> 'esperan')::text],
  ARRAY['cursos,donde_colaboro,esperan', '1', 'true',
        '{"colaboradores": [], "choice_pending": false, "contraparte_name": null, "colaboradores_count": 0, "promesas_por_estado": {}}',
        '0', '{"promesas": [], "comentarios": []}'],
  'Elena (her 6° B, nothing new): one entry for her diseño, no pending choice; nothing else')
FROM (SELECT pg_temp.more('elena') AS m) z;
SELECT is(ARRAY[pg_temp.keys(m), jsonb_array_length(m -> 'cursos')::text, pg_temp.keys(m -> 'cursos' -> 0),
                pg_temp.mcard('marta'), jsonb_array_length(m -> 'donde_colaboro')::text, pg_temp.esp('marta')],
  ARRAY['cursos,donde_colaboro,esperan', '1', 'choice_pending,colaboradores,colaboradores_count,contraparte_name,diseno_id,promesas_por_estado',
        '5 BASICO A|false|["Bruno Lagos", "Irene Soto"]|2|{"borrador": 2}|Lucía Mena|-', '0', '<none>'],
  'Marta''s card: Irene and Bruno as collaborators, her two drafts counted, Lucía as contraparte; nothing waits for her')
FROM (SELECT pg_temp.more('marta') AS m) z;
SELECT is(ARRAY[jsonb_array_length(m -> 'cursos')::text, jsonb_array_length(m -> 'donde_colaboro')::text,
                pg_temp.card(m -> 'donde_colaboro' -> 0),
                ((m -> 'donde_colaboro' -> 0 ->> 'diseno_id') = pg_temp.k('d5')::text)::text,
                pg_temp.keys(m -> 'donde_colaboro' -> 0), (pg_temp.home('irene') = pg_temp.r2('irene'))::text],
  ARRAY['0', '1',
        '5 BASICO A|false|["Bruno Lagos", "Irene Soto"]|2|{"borrador": 2}|Lucía Mena|Marta Ríos', 'true',
        'a_cargo_name,choice_pending,colaboradores,colaboradores_count,contraparte_name,diseno_id,legado_entregado,promesas_por_estado,school_id,school_name,subject_kind,subject_label,year',
        'true'],
  'Irene: «Donde colaboro» holds the 5° A with Marta''s name, the same card; her diseno_home() is release 2''s')
FROM (SELECT pg_temp.more('irene') AS m) z;
SELECT is(ARRAY[pg_temp.mcard('ana'), pg_temp.mcard('pablo')],
  ARRAY['Liderazgo|true|[]|0|{}|-|-', 'Propósito|false|[]|0|{}|-|-'],
  'the vía cards: Liderazgo''s legado delivered, Propósito''s not; no contraparte chosen yet');

-- ---------------------------------------------------------------------------
-- 2. S29: the school board, numbers only (4)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.board('ana'), pg_temp.board('sofia'), pg_temp.board('nora')],
  ARRAY['course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|2' || pg_temp.board_rest(),
        'course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|2' || pg_temp.board_rest(),
        'course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|2' || pg_temp.board_rest()],
  'S29: Ana, Sofía and Nora see the 5° A''s two drafts as a number; every course and vía is listed, with its person a cargo and its legado');
SELECT ok(r LIKE '%Marta Ríos%'
          AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY[pg_temp.k('P1')::text, pg_temp.k('P2')::text, 'rúbricas',
                                                     'Retroalimentación', 'Dos horas', 'Primera aplicación',
                                                     'Trabajos revisados', 'Lucía', 'Raúl', 'Irene', 'evaluacion']) x
                           WHERE strpos(r, x) > 0),
  'S29: the answer holds no promesa id, práctica, text, hito, contraparte, provider or collaborator')
FROM (SELECT pg_temp.board_raw('ana') AS r) z;
SELECT is(ARRAY[pg_temp.board('marta'), pg_temp.board('lucia'), pg_temp.board('carla'), pg_temp.board('hugo'),
                pg_temp.board('mario'), pg_temp.board('ana', 920299), pg_temp.board('nora', 920202),
                pg_temp.board('mario', 920202)],
  ARRAY['ERR:P0002:not_found', 'ERR:P0002:not_found', 'ERR:P0002:not_found', 'ERR:P0002:not_found',
        'ERR:P0002:not_found', 'ERR:P0002:not_found', 'ERR:P0002:not_found', 'ERR:P0002:not_found'],
  'S29: Marta, Lucía, Carla, Hugo and Mario are refused exactly as for a school that does not exist; a switched-off school too, even for its overseers');
SELECT is(pg_temp.q_all(ARRAY['ana', 'sofia', 'nora'], format(
            'SELECT concat_ws(''|'', public.diseno_can_read_promesa(%1$L)::text, (public.diseno_promesa_view(%1$L) IS NULL)::text,
                              (SELECT count(*) FROM public.diseno_promesa WHERE diseno_id = %2$L)::text,
                              (SELECT count(*) FROM public.diseno_hito WHERE promesa_id = %1$L)::text)',
            pg_temp.k('P1'), pg_temp.k('d5'))),
  pg_temp.all_as(ARRAY['ana', 'sofia', 'nora'], 'false|true|0|0'),
  'S29: none of them reads a draft, its hitos or its page');

-- ---------------------------------------------------------------------------
-- 3. The menu entry and the menu, per person (4)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY(SELECT p || ':' || pg_temp.r2h(p) || ':' || pg_temp.has(p)
                  FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  ARRAY['ana:true:true', 'pablo:true:true', 'marta:true:true', 'lucia:false:false', 'raul:false:false',
        'carla:false:false', 'bruno:false:true', 'irene:false:true', 'elena:true:true', 'diego:false:false',
        'sofia:false:false', 'nora:false:false', 'hugo:false:false', 'mario:false:false'],
  'diseno_home_has_anything (release 2 : now): every true stays true, the collaborators Irene and Bruno are added, nobody else changes');
SELECT is(ARRAY(SELECT p || ':' || (pg_temp.has(p)::boolean = pg_temp.shows(p))::text
                  FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  pg_temp.all_as(pg_temp.all_ps(), 'true'),
  'the entry «Diseño 2027» shows exactly when the home shows something');
SELECT is(ARRAY(SELECT p || ':' || pg_temp.menu(p) FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  ARRAY['ana:true/false/true/2027', 'pablo:true/false/true/2027', 'marta:true/true/false/2027',
        'lucia:false/true/false/2027', 'raul:false/true/false/2027', 'carla:false/true/false/2027',
        'bruno:true/true/false/2027', 'irene:true/true/false/2027', 'elena:true/false/false/2027',
        'diego:false/true/false/2027', 'sofia:false/false/true/2027', 'nora:false/false/true/2027',
        'hugo:false/false/false/2027', 'mario:false/false/false/2027'],
  'diseno_menu (diseno/comunidad/colegio/year): community people get «de mi comunidad», overseers «del colegio»; Hugo and Mario, tied only to the switched-off school, nothing');
SELECT is(pg_temp.esp_mismatch(), '{}'::text[], 'the menu''s cheap test of «Esperan tu respuesta» agrees with the reader, for everybody (nothing waits)');

-- ---------------------------------------------------------------------------
-- 4. Marta proposes P1 (6)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'P1', 'proponer'), 'state=propuesta', 'Marta proposes P1 (Lucía resolves as contraparte)');
SELECT is(ARRAY[pg_temp.esp('lucia'), pg_temp.esp('raul'), pg_temp.esp('marta'), pg_temp.esp('carla')],
  ARRAY['contraparte:P1|', 'provider:P1|', '<none>', '<none>'],
  '«Esperan tu respuesta»: Lucía as contraparte and Raúl as provider of his condición; not Marta, not Carla');
SELECT is(ARRAY[pg_temp.has('lucia'), pg_temp.has('raul'), pg_temp.menu('lucia'), pg_temp.menu('raul')],
  ARRAY['true', 'true', 'true/true/false/2027', 'true/true/false/2027'],
  '... so «Diseño 2027» now shows for the contraparte and the provider');
SELECT is(pg_temp.board('ana'),
  'course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|1;course|5 BASICO A|d5|Marta Ríos|sin_legado|propuesta|1'
  || pg_temp.board_rest(),
  'the school board counts one draft and one proposal');
SELECT is(ARRAY[pg_temp.cb('lucia'), pg_temp.cb('carla')],
  ARRAY['C1[true,true]{5 BASICO A/Marta Ríos/d5/{}/}', 'C1[false,false]{5 BASICO A/Marta Ríos/-/{}/}'],
  'the community board lists the 5° A and shows nothing of the proposal, not even as a number (Lucía reads its diseño, Carla does not)');
SELECT is(pg_temp.esp_mismatch(), '{}'::text[], '... the cheap test agrees with the reader for everybody');

-- ---------------------------------------------------------------------------
-- 5. Lucía accepts, Raúl answers: «Prometida» (9)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('lucia', 'P1', 'aceptar'), 'state=propuesta', 'Lucía accepts; Raúl has not answered');
SELECT is(pg_temp.act('raul', 'P1', 'cuenta_conmigo', jsonb_build_object('condicion_id', pg_temp.cid('P1', 'raul'))),
  'state=prometida', 'Raúl answers «Cuenta conmigo»: P1 is «Prometida»');
SELECT is(ARRAY[pg_temp.has('lucia'), pg_temp.has('raul'), pg_temp.esp('lucia'), pg_temp.esp('raul')],
  ARRAY['false', 'false', '<none>', '<none>'],
  'nothing waits any more: «Esperan tu respuesta» is gone and so is their entry');
SELECT is(pg_temp.q_all(ARRAY['lucia', 'raul', 'carla', 'hugo'], 'SELECT public.diseno_return_to_panel()::text'),
  ARRAY['lucia:true', 'raul:true', 'carla:false', 'hugo:false'],
  'S38: only the two responders qualify for the neutral destination after their final answers');
SELECT is(ARRAY[pg_temp.board('ana'), pg_temp.board('sofia'), pg_temp.board('nora')],
  ARRAY['course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|1;course|5 BASICO A|d5|Marta Ríos|sin_legado|prometida|1'
          || pg_temp.board_rest(),
        'course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|1;course|5 BASICO A|d5|Marta Ríos|sin_legado|prometida|1'
          || pg_temp.board_rest(),
        'course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|1;course|5 BASICO A|d5|Marta Ríos|sin_legado|prometida|1'
          || pg_temp.board_rest()],
  'S29: the count moves to «Prometida»');
SELECT is(pg_temp.q_all(ARRAY['ana', 'sofia', 'nora'], format(
            'SELECT concat_ws(''|'', public.diseno_can_read_promesa(%1$L)::text, (public.diseno_promesa_view(%1$L) IS NULL)::text,
                              (SELECT count(*) FROM public.diseno_promesa WHERE diseno_id = %2$L)::text,
                              (SELECT count(*) FROM public.diseno_hito WHERE promesa_id = %1$L)::text)',
            pg_temp.k('P1'), pg_temp.k('d5'))),
  pg_temp.all_as(ARRAY['ana', 'sofia', 'nora'], 'true|false|1|1'),
  'S29: the moment it is «Prometida» they read it (and still not the other draft)');
SELECT is(ARRAY[pg_temp.cb('lucia'), pg_temp.cb('carla')],
  ARRAY['C1[true,true]{5 BASICO A/Marta Ríos/d5/{"prometida": 1}/P1@prometida@Primera aplicación@2027-05-31}',
        'C1[false,false]{5 BASICO A/Marta Ríos/-/{"prometida": 1}/P1@prometida@Primera aplicación@2027-05-31}'],
  'S10: Lucía and Carla see Marta''s promesa from «Prometida» on, with its next hito; only the leader may ask the community''s informe');
SELECT is(pg_temp.mcard('marta'),
  '5 BASICO A|false|["Bruno Lagos", "Irene Soto"]|2|{"borrador": 1, "prometida": 1}|Lucía Mena|-',
  'Marta''s card counts her promesas by state');
SELECT is(pg_temp.esp_mismatch(), '{}'::text[], '... the cheap test agrees with the reader for everybody');

-- ---------------------------------------------------------------------------
-- 6. A draft changes no number on the community board (5)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.save_x('marta', 'P3', pg_temp.full_fields('evaluacion:autoevaluacion', '[]'::jsonb)), 'saved',
  'Marta writes a third draft');
SELECT is(ARRAY[pg_temp.cb('lucia'), pg_temp.cb('carla')],
  ARRAY['C1[true,true]{5 BASICO A/Marta Ríos/d5/{"prometida": 1}/P1@prometida@Primera aplicación@2027-05-31}',
        'C1[false,false]{5 BASICO A/Marta Ríos/-/{"prometida": 1}/P1@prometida@Primera aplicación@2027-05-31}'],
  'decision 29: the new draft changes no number on the community board');
SELECT is(pg_temp.board('ana'),
  'course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|2;course|5 BASICO A|d5|Marta Ríos|sin_legado|prometida|1'
  || pg_temp.board_rest(),
  '... while the school board counts it');
SELECT is(ARRAY[pg_temp.cb('diego'), pg_temp.cb('hugo'), pg_temp.cb('ana'), pg_temp.cb('sofia'), pg_temp.cb('nora'),
                pg_temp.cb('elena'), pg_temp.cbraw('hugo')::text, pg_temp.cbraw('carla', 2028) ->> 'year'],
  ARRAY['C2[false,false]{}', '', '', '', '', '', '{"year": 2027, "comunidades": []}', '2028'],
  'Diego (another community) gets his own community with nothing of the 5° A; Hugo (switched-off school) and people with no community get an empty answer');
SELECT ok(strpos(r, pg_temp.k('P1')::text) > 0
          AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY[pg_temp.k('P2')::text, pg_temp.k('P3')::text, 'Dos horas',
                                                     'Las rúbricas aplicadas', 'Trabajos revisados', 'Retroalimentación',
                                                     'Autoevaluación', 'borrador']) x
                           WHERE strpos(r, x) > 0)
          AND pg_temp.cbt(pg_temp.cbraw('carla', 2028)) = 'C1[false,false]{}',
  'Carla''s answer holds no draft, no condición, no evidence and no hito evidence; another year lists no course')
FROM (SELECT pg_temp.cbraw('carla')::text AS r) z;

-- ---------------------------------------------------------------------------
-- 6b. Fifth mend of the third reading: the generation's leader (4)
-- ---------------------------------------------------------------------------
-- Two more schools with generations: C (920203, on) with generations GA and
-- GX, D (920204, off) with generation GB; one community per generation.
-- Gema leads GA (at C) and GB (at D) and has no community role; Olga leads
-- only GB (at D); Teresa leads GA and teaches in its community CGA.
INSERT INTO ids SELECT p, tests.create_supabase_user('d27e_' || p, 'd27e-' || p || '@example.test')
FROM unnest(ARRAY['gema', 'olga', 'tere']) p;
INSERT INTO public.profiles (id, name, email)
SELECT pg_temp.uid(p), n, 'd27e-' || p || '@example.test' FROM (VALUES
  ('gema', 'Gema Ortiz'), ('olga', 'Olga Pino'), ('tere', 'Teresa Vega')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email;
INSERT INTO public.schools (id, name) VALUES
  (920203, 'D27E Colegio Los Boldos (pgTAP 202)'),
  (920204, 'D27E Escuela El Quillay (pgTAP 202)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (920203, true), (920204, false);
INSERT INTO k VALUES
  ('GA', '20200000-0000-4000-8000-0000000006a1'), ('GX', '20200000-0000-4000-8000-0000000006a2'),
  ('GB', '20200000-0000-4000-8000-0000000006b1'),
  ('CGA', '20200000-0000-4000-8000-0000000007a1'), ('CGX', '20200000-0000-4000-8000-0000000007a2'),
  ('CGB', '20200000-0000-4000-8000-0000000007b1');
INSERT INTO public.generations (id, school_id, name) VALUES
  (pg_temp.k('GA'), 920203, 'D27E Generación Tractor (pgTAP 202)'),
  (pg_temp.k('GX'), 920203, 'D27E Generación Innova (pgTAP 202)'),
  (pg_temp.k('GB'), 920204, 'D27E Generación Quillay (pgTAP 202)');
INSERT INTO public.growth_communities (id, generation_id, school_id, name) VALUES
  (pg_temp.k('CGA'), pg_temp.k('GA'), 920203, 'D27E Comunidad Boldos Norte (pgTAP 202)'),
  (pg_temp.k('CGX'), pg_temp.k('GX'), 920203, 'D27E Comunidad Boldos Sur (pgTAP 202)'),
  (pg_temp.k('CGB'), pg_temp.k('GB'), 920204, 'D27E Comunidad Quillay (pgTAP 202)');
INSERT INTO public.user_roles (user_id, role_type, school_id, generation_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, pg_temp.k(g), pg_temp.k(c), true FROM (VALUES
  ('gema', 'lider_generacion', 920203, 'GA',      NULL::text),
  ('gema', 'lider_generacion', 920204, 'GB',      NULL),
  ('olga', 'lider_generacion', 920204, 'GB',      NULL),
  ('tere', 'lider_generacion', 920203, 'GA',      NULL),
  ('tere', 'docente',          920203, NULL,      'CGA')) v(p, r, s, g, c);
SELECT is(ARRAY[pg_temp.menu('gema'), pg_temp.menu('olga'), pg_temp.menu('tere')],
  ARRAY['false/true/false/2027', 'false/false/false/2027', 'false/true/false/2027'],
  'fifth mend: Gema, who only leads generations, gets «de mi comunidad»; Olga, who leads only a generation of a switched-off school, does not');
SELECT is(ARRAY[pg_temp.cb('gema'), pg_temp.cb('olga'), pg_temp.cb('tere')],
  ARRAY['CGA[false,true]{}', '', 'CGA[false,true]{}'],
  '... her board lists the community of the generation she leads at the switched-on school (not another generation''s, not the switched-off school''s), as no lider_comunidad, able to ask its informe; Teresa, who also belongs to it, gets it once');
SELECT ok(public.diseno_combined_can_ask_for(pg_temp.uid('gema'), 920203, pg_temp.k('CGA'))
          AND NOT public.diseno_combined_can_ask_for(pg_temp.uid('gema'), 920203, pg_temp.k('CGX'))
          AND NOT public.diseno_combined_can_ask_for(pg_temp.uid('gema'), 920204, pg_temp.k('CGB'))
          AND NOT public.diseno_combined_can_ask_for(pg_temp.uid('olga'), 920204, pg_temp.k('CGB'))
          AND ARRAY(SELECT c.community_id || ':' || c.leads FROM public.diseno_communities_for(pg_temp.uid('gema')) c)
              = ARRAY[pg_temp.k('CGA') || ':false']
          AND NOT EXISTS (SELECT 1 FROM public.diseno_communities_for(pg_temp.uid('olga')))
          AND ARRAY(SELECT c.community_id || ':' || c.leads FROM public.diseno_communities_for(pg_temp.uid('tere')) c)
              = ARRAY[pg_temp.k('CGA') || ':false'],
  '... exactly the communities diseno_combined_can_ask_for lets them ask, each once, none led as lider_comunidad');
-- A leader role counts only at its own school: Rosa teaches at C (her tie to
-- C) and holds, at school D, a lider_generacion role that names C's
-- generation GA and a lider_comunidad role that names C's community CGX.
INSERT INTO ids SELECT 'rosa', tests.create_supabase_user('d27e_rosa', 'd27e-rosa@example.test');
INSERT INTO public.profiles (id, name, email) VALUES (pg_temp.uid('rosa'), 'Rosa Medina', 'd27e-rosa@example.test')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email;
INSERT INTO public.user_roles (user_id, role_type, school_id, generation_id, community_id, is_active) VALUES
  (pg_temp.uid('rosa'), 'docente',          920203, NULL,           NULL,            true),
  (pg_temp.uid('rosa'), 'lider_generacion', 920204, pg_temp.k('GA'), NULL,            true),
  (pg_temp.uid('rosa'), 'lider_comunidad',  920204, NULL,           pg_temp.k('CGX'), true);
SELECT ok(public.diseno_has_school_tie_for(pg_temp.uid('rosa'), 920203)
          AND NOT public.diseno_combined_can_ask_for(pg_temp.uid('rosa'), 920203, pg_temp.k('CGA'))
          AND NOT public.diseno_combined_can_ask_for(pg_temp.uid('rosa'), 920203, pg_temp.k('CGX'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_communities_for(pg_temp.uid('rosa'))),
  '... a leader role scoped to school D that names a generation or a community of school C gives nothing at C: Rosa, tied to C, may ask neither CGA nor CGX, and leads no community');
-- School C goes off again: the later sections count switched-on schools.
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 920203;

-- ---------------------------------------------------------------------------
-- 7. Comments to answer, for the person a cargo (6)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.cw('irene', 'ci', '¿Revisamos juntas la rúbrica?'), 'written', 'Irene writes in «Conversación del curso»');
SELECT is(ARRAY[pg_temp.esp('marta'), pg_temp.esp('irene'), pg_temp.has('marta')], ARRAY['|d5=1', '<none>', 'true'],
  '«Esperan tu respuesta» for Marta: one comment of another to answer in the 5° A; nothing for Irene');
SELECT is(pg_temp.cw('marta', 'cm', 'Sí, el jueves.'), 'written', 'Marta answers in the same thread');
SELECT is(pg_temp.esp('marta'), '|d5=1', '... her own comment does not count');
SELECT is(pg_temp.resolve('marta', 'ci'), 'resolved', 'Marta marks Irene''s comment «Resuelto»');
SELECT is(ARRAY[pg_temp.esp('marta'), (pg_temp.more('marta') -> 'esperan')::text],
  ARRAY['<none>', '{"promesas": [], "comentarios": []}'],
  '... nothing waits: both lists of «Esperan tu respuesta» are empty again');

-- ---------------------------------------------------------------------------
-- 8. A removed collaborator (3)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.rm('marta', 'bruno'), 'removal=removed', 'Marta removes Bruno');
SELECT is(ARRAY[pg_temp.has('bruno'), pg_temp.menu('bruno'),
                (pg_temp.home('bruno') = '{"mis_cursos": [], "mi_informe": []}'::jsonb
                 AND pg_temp.more('bruno') = pg_temp.more_empty())::text],
  ARRAY['false', 'false/true/false/2027', 'true'],
  'Bruno: false again; both parts of his home are empty; he keeps «de mi comunidad»');
SELECT is(ARRAY[pg_temp.mcard('marta'), pg_temp.card(pg_temp.more('irene') -> 'donde_colaboro' -> 0)],
  ARRAY['5 BASICO A|false|["Irene Soto"]|1|{"borrador": 2, "prometida": 1}|Lucía Mena|-',
        '5 BASICO A|false|["Irene Soto"]|1|{"borrador": 2, "prometida": 1}|Lucía Mena|Marta Ríos'],
  'the cards list Irene only');

-- ---------------------------------------------------------------------------
-- 9. School A switched off (5)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 920201;
SELECT is(pg_temp.q_all(ARRAY['lucia', 'raul'], 'SELECT public.diseno_return_to_panel()::text'),
  ARRAY['lucia:false', 'raul:false'], 'S72: past answers in a switched-off school give no destination');
SELECT is(ARRAY(SELECT p || ':' || pg_temp.menu(p) FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  ARRAY(SELECT p || ':false/false/'
               || CASE WHEN p = 'nora' THEN (EXISTS (SELECT 1 FROM public.diseno_school_switch WHERE enabled))::text
                       ELSE 'false' END
               || '/2027'
          FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  'school A off: every one of them gets three times false (an FNE admin keeps «del colegio» only while some school is on)');
SELECT is(ARRAY(SELECT p || ':' || (pg_temp.home(p) = '{"mis_cursos": [], "mi_informe": []}'::jsonb
                                    AND pg_temp.more(p) = pg_temp.more_empty())::text
                  FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  pg_temp.all_as(pg_temp.all_ps(), 'true'),
  '... every home is empty: diseno_home() and diseno_home_more() alike');
SELECT is(ARRAY[pg_temp.board('ana'), pg_temp.board('sofia'), pg_temp.board('nora')],
  ARRAY['ERR:P0002:not_found', 'ERR:P0002:not_found', 'ERR:P0002:not_found'],
  '... the school board refuses its overseers as for a school that does not exist');
SELECT is(ARRAY(SELECT p || ':' || pg_temp.cb(p) FROM unnest(pg_temp.all_ps()) WITH ORDINALITY AS t(p, o) ORDER BY o),
  pg_temp.all_as(pg_temp.all_ps(), ''),
  '... and no community board has a row');
UPDATE public.diseno_school_switch SET enabled = true WHERE school_id = 920201;

-- ---------------------------------------------------------------------------
-- 10. Deletions that work today keep working (6)
-- ---------------------------------------------------------------------------
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')),
  'deleting Marta''s profile (the person a cargo, with promesas, collaborators and comments) succeeds');
-- Switching school A on again (section 9) ran release 1's ground hook, which
-- delivered Propósito's 2026 legado to Pablo, its person a cargo now: from
-- here on its legado is «entregado», as the screen «Legados» names it.
SELECT is(ARRAY[pg_temp.board('ana'), pg_temp.cb('lucia'), pg_temp.menu('marta'),
                (SELECT string_agg(dl.person_name, ',' ORDER BY dl.person_name COLLATE "C")
                   FROM public.diseno_delivery dl WHERE dl.diseno_id = pg_temp.k('dP') AND dl.informe_id = pg_temp.k('IP'))],
  ARRAY['course|5 BASICO A|d5|Marta Ríos|sin_legado|borrador|2;course|5 BASICO A|d5|Marta Ríos|sin_legado|prometida|1'
          || ';course|6 BASICO B|d6|Elena Paz|sin_legado|-|0;via|Liderazgo|dL|Ana Fuentes|entregado|-|0'
          || ';via|Propósito|dP|Pablo Rey|entregado|-|0',
        'C1[true,true]{}', 'false/false/false/2027', 'Pablo Rey'],
  '... the school board keeps her name and the counts (Propósito''s legado now delivered to Pablo by the switch-on); the community board no longer lists a course without a person');
SELECT lives_ok(format('DELETE FROM public.growth_communities WHERE id = %L', pg_temp.k('C1')),
  'deleting the community of the 5° A succeeds');
SELECT is(ARRAY[pg_temp.menu('lucia'), pg_temp.menu('carla'), pg_temp.cb('lucia'), pg_temp.cb('carla')],
  ARRAY['false/false/false/2027', 'false/false/false/2027', '', ''],
  '... its people no longer belong to a community');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920201', 'deleting school A succeeds');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920202', 'deleting school B succeeds');

SELECT * FROM finish();
ROLLBACK;
