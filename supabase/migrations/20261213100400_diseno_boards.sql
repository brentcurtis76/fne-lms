-- =============================================================================
-- 20261213100400_diseno_boards.sql — Diseño 2027, release 3, part 5 of 5
-- (the two boards, the rest of the home, and the answer the menu needs).
--
-- WHAT
--   Read-only functions; no table, no row, no trigger:
--
--   * diseno_board_counts(p_school_id, p_year)   the school board
--       («Diseño 2027 del colegio»): per subject of the year and per state,
--       how many promesas, drafts included, as numbers only; for the
--       overseers of a switched-on school only
--   * diseno_community_board(p_year)             «Diseño 2027 de mi
--       comunidad»: per growth community of the caller (one they belong to,
--       lead as lider_comunidad, or lead as lider_generacion of its
--       generation), the courses and vías
--       whose person a cargo belongs to it, their promesas from «Prometida»
--       on as numbers, and the ones the caller may read
--   * diseno_menu()                              which of the three entries
--       «Diseño 2027», «Diseño 2027 de mi comunidad» and «Diseño 2027 del
--       colegio» the caller gets, and the year in their names
--   * diseno_home_more()                         what release 3 adds to the
--       home, next to diseno_home(), which stays release 2's untouched: per
--       diseño a cargo the collaborators, the promesas by state and the
--       contraparte; «Donde colaboro»; «Esperan tu respuesta»
--   * a new body, with the same signature, of diseno_home_has_anything()
--       (also true for an active collaborator and for a contraparte or a
--       provider for whom something waits)
--   * internal steps (EXECUTE: nobody): diseno_communities_for,
--     diseno_a_cargo_name, diseno_home_card_extra, diseno_esperan_any_for,
--     diseno_home_has_anything_for, diseno_menu_for
--
--   diseno_page(p_diseno_id) is not replaced: the course page's header and
--   aside are served by diseno_page, diseno_promesas_of, diseno_people,
--   diseno_contraparte_view and diseno_comments as they stand.
--
-- WHO SEES WHAT
--   A draft's text, hitos and comments never leave through these functions:
--   the school board gives numbers per state only (no promesa id, no text, no
--   práctica, no contraparte); the community board counts and lists only
--   promesas from «Prometida» on, and lists one only when the caller may read
--   it; the home gives numbers of promesas only to the person a cargo and the
--   collaborators, who read the drafts anyway. A switched-off school is
--   answered exactly as a school that is not the caller's.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Nothing new references any row: deleting a person, a community, a course
--   or a school is untouched by this migration.
--
-- RIGHTS
--   Every function: SECURITY DEFINER, fixed search path, everything revoked,
--   then EXECUTE to authenticated for the caller forms and to nobody for the
--   internal steps.
--
-- TEST
--   supabase/tests/202-diseno-boards.sql
--
-- Additive only: new functions and comments. The one replaced function,
-- diseno_home_has_anything(), was created by release 2 of this component; its
-- signature does not change.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Internal steps (EXECUTE: nobody)
-- -----------------------------------------------------------------------------
-- The growth communities of a person now, in switched-on schools, each once:
-- (a) those they belong to: an active role at a school among the six roles
-- of the school tie, whose community is of that same school (the rule of the
-- contrapartes migration and of diseno_person_communities; a role with no
-- community belongs to no community); and (b) those they lead as
-- lider_generacion: the communities of a generation they lead through an
-- active lider_generacion role, of the role's own school (PRD 3.1: a
-- lider_generacion reads «Diseño 2027 de mi comunidad»; the same person
-- diseno_combined_can_ask_for lets ask the community's informe). leads: one
-- of the roles of (a) is lider_comunidad of that community.
CREATE FUNCTION public.diseno_communities_for(p_person uuid)
RETURNS TABLE (community_id uuid, school_id integer, community_name text, leads boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT gc.id, gc.school_id, left(gc.name, 200), bool_or(m.leads)
    FROM (SELECT ur.community_id AS cid, ur.school_id AS sid,
                 (ur.role_type = 'lider_comunidad'::public.user_role_type) AS leads
            FROM public.user_roles ur
           WHERE p_person IS NOT NULL
             AND ur.user_id = p_person
             AND ur.is_active IS TRUE
             AND ur.community_id IS NOT NULL
             AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                  'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                  'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
          UNION ALL
          SELECT g.id, ur.school_id, false
            FROM public.user_roles ur
            JOIN public.growth_communities g ON g.generation_id = ur.generation_id AND g.school_id = ur.school_id
           WHERE p_person IS NOT NULL
             AND ur.user_id = p_person
             AND ur.is_active IS TRUE
             AND ur.role_type = 'lider_generacion'::public.user_role_type
             AND ur.generation_id IS NOT NULL) m
    JOIN public.growth_communities gc ON gc.id = m.cid AND gc.school_id = m.sid
   WHERE public.diseno_switch_enabled(gc.school_id)
   GROUP BY gc.id, gc.school_id, gc.name
$$;

COMMENT ON FUNCTION public.diseno_communities_for(uuid) IS
  'Diseño 2027, internal: the growth communities of a given person now, only in switched-on schools, each once: those they belong to (an active role at a school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad whose community is of that school; a role with no community gives none) and those they lead as lider_generacion (the communities of a generation of an active lider_generacion role of theirs, of that role''s school). leads is true when one of their roles is lider_comunidad of that community (a lider_generacion who only leads it through the generation: false). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_communities_for(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The name of the person a cargo of a diseño now, as kept on the active
-- assignment of its subject (the name diseno_page shows), or NULL.
CREATE FUNCTION public.diseno_a_cargo_name(p_diseno_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.person_name
    FROM public.diseno d
    JOIN public.diseno_assignment a
      ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
     AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
          OR (d.area IS NOT NULL AND a.area = d.area))
   WHERE d.id = p_diseno_id
   LIMIT 1
$$;

COMMENT ON FUNCTION public.diseno_a_cargo_name(uuid) IS
  'Diseño 2027, internal: the name of the person a cargo of a diseño now, as kept on the active assignment of its subject (also after the profile was removed), or NULL when the subject has nobody. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_a_cargo_name(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- What release 3 adds to a card of the home, for a person who reads the
-- diseño's drafts (its person a cargo, an active collaborator): the names of
-- the collaborators now and how many (diseno_is_collaborator_for, as in
-- diseno_people: an active row whose person is still tied to the school and
-- eligible; never the contraparte resolved now, who counts as the contraparte
-- only), the promesas (not deleted) by
-- state as numbers, and the name of the contraparte resolved now. The caller
-- of this step checks who reads.
CREATE FUNCTION public.diseno_home_card_extra(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'colaboradores', COALESCE((SELECT jsonb_agg(c.person_name ORDER BY c.person_name, c.added_at, c.id)
                                 FROM public.diseno_collaborator c
                                WHERE c.diseno_id = p_diseno_id AND c.removed_at IS NULL
                                  AND c.person_id IS DISTINCT FROM public.diseno_resolve_contraparte(p_diseno_id)
                                  AND public.diseno_is_collaborator_for(c.person_id, p_diseno_id)),
                              '[]'::jsonb),
    'colaboradores_count', (SELECT count(*)::integer
                              FROM public.diseno_collaborator c
                             WHERE c.diseno_id = p_diseno_id AND c.removed_at IS NULL
                               AND c.person_id IS DISTINCT FROM public.diseno_resolve_contraparte(p_diseno_id)
                               AND public.diseno_is_collaborator_for(c.person_id, p_diseno_id)),
    'promesas_por_estado', COALESCE((SELECT jsonb_object_agg(g.st, g.n)
                                       FROM (SELECT pr.state AS st, count(*)::integer AS n
                                               FROM public.diseno_promesa pr
                                              WHERE pr.diseno_id = p_diseno_id AND pr.deleted_at IS NULL
                                              GROUP BY pr.state) g), '{}'::jsonb),
    'contraparte_name', (SELECT left(public.diseno_person_name(x.cp), 200)
                           FROM (SELECT public.diseno_resolve_contraparte(p_diseno_id) AS cp) x
                          WHERE x.cp IS NOT NULL))
$$;

COMMENT ON FUNCTION public.diseno_home_card_extra(uuid) IS
  'Diseño 2027, internal: the keys a home card adds in release 3: {"colaboradores": [names of the collaborators now (diseno_is_collaborator_for), by name; never the contraparte resolved now], "colaboradores_count", "promesas_por_estado": {state: number} (promesas not deleted, drafts included), "contraparte_name" (the contraparte resolved now, or null)}. Only for a caller who reads the drafts of the diseño (its person a cargo, an active collaborator); the caller of this step checks it. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_home_card_extra(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Whether something waits for a given person in «Esperan tu respuesta»: the
-- same two cases, with the same conditions, as diseno_esperan_respuesta()
-- (a promesa in «Propuesta» waiting for them as its contraparte, not yet
-- accepted in this round; or a pending condición of theirs), answered with
-- EXISTS so the menu stays cheap.
CREATE FUNCTION public.diseno_esperan_any_for(p_person uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND (
    EXISTS (SELECT 1
              FROM public.diseno_promesa pr
             WHERE pr.contraparte_id = p_person
               AND pr.state = 'propuesta'
               AND pr.deleted_at IS NULL
               AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
               AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
               AND public.diseno_switch_enabled(pr.school_id)
               AND public.diseno_has_school_tie_for(p_person, pr.school_id)
               AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                 JOIN public.diseno_condicion c ON c.terms_id = pr.current_terms_id
                WHERE c.provider_key = p_person
                  AND c.provider_id IS NOT NULL
                  AND c.removed_at IS NULL
                  AND c.answer = 'pending'
                  AND pr.state = 'propuesta'
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)))
$$;

COMMENT ON FUNCTION public.diseno_esperan_any_for(uuid) IS
  'Diseño 2027, internal: whether «Esperan tu respuesta» holds anything for a given person: a promesa in «Propuesta» of a switched-on school waiting for them as its contraparte (not yet accepted in this round), or a pending condición of theirs, while both they and the realizador are tied to the school (the conditions of diseno_esperan_respuesta). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_esperan_any_for(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Whether a given person's home «Diseño 2027» has anything. Release 2's two
-- cases with their predicates unchanged (a diseño a cargo; an informe of
-- theirs they may read), then release 3's: an active collaborator of a
-- diseño; a contraparte or a provider for whom something waits. Each case
-- is exactly a list the home shows, so the menu entry never leads to an
-- empty home (diseno_home() and diseno_home_more() together). Cheap cases
-- first.
CREATE FUNCTION public.diseno_home_has_anything_for(p_person uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_person IS NULL THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1
               FROM public.diseno_assignment a
               JOIN public.diseno d
                 ON d.school_id = a.school_id AND d.year = a.year
                AND ((a.course_year_id IS NOT NULL AND d.course_year_id = a.course_year_id)
                     OR (a.area IS NOT NULL AND d.area = a.area))
              WHERE a.person_id = p_person
                AND a.is_active
                AND public.diseno_switch_enabled(d.school_id)
                AND public.diseno_has_school_tie_for(p_person, d.school_id)) THEN
    RETURN true;
  END IF;
  IF EXISTS (SELECT 1
               FROM public.diseno_informe_person ip
               JOIN public.diseno_informe i ON i.id = ip.informe_id
               JOIN public.diseno_informe_version v ON v.informe_id = i.id AND v.version_no = i.current_version_no
              WHERE ip.person_id = p_person
                AND ip.active
                AND public.diseno_can_read_informe_version_for(p_person, v.id)) THEN
    RETURN true;
  END IF;
  IF EXISTS (SELECT 1
               FROM public.diseno_collaborator c
              WHERE c.person_id = p_person
                AND c.removed_at IS NULL
                AND public.diseno_is_collaborator_for(p_person, c.diseno_id)) THEN
    RETURN true;
  END IF;
  RETURN public.diseno_esperan_any_for(p_person);
END;
$$;

COMMENT ON FUNCTION public.diseno_home_has_anything_for(uuid) IS
  'Diseño 2027, internal: whether a given person''s home «Diseño 2027» has anything: a diseño of a switched-on school a cargo (with the tie), an informe of theirs whose current version they may read, an active collaboration (diseno_is_collaborator_for: school on, tie), or something waiting for them as contraparte or provider (diseno_esperan_any_for). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_home_has_anything_for(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The menu answer for a given person.
CREATE FUNCTION public.diseno_menu_for(p_person uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'diseno', public.diseno_home_has_anything_for(p_person),
    'comunidad', p_person IS NOT NULL AND EXISTS (SELECT 1 FROM public.diseno_communities_for(p_person)),
    'colegio', p_person IS NOT NULL
               AND EXISTS (SELECT 1 FROM public.diseno_school_switch sw
                            WHERE sw.enabled IS TRUE
                              AND public.diseno_is_overseer_for(p_person, sw.school_id)),
    'year', public.diseno_design_year()::integer)
$$;

COMMENT ON FUNCTION public.diseno_menu_for(uuid) IS
  'Diseño 2027, internal: the menu answer for a given person: {"diseno": diseno_home_has_anything_for, "comunidad": they belong to a growth community of a switched-on school or lead it, as its lider_comunidad or as lider_generacion of its generation (diseno_communities_for), "colegio": they oversee at least one switched-on school (an active admin: any school switched on), "year": the design year}. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_menu_for(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. The school board («Diseño 2027 del colegio»), numbers only
-- -----------------------------------------------------------------------------
-- One row per diseño of the school and year and per state its promesas are
-- in (promesas not deleted; drafts counted as a number). A diseño with no
-- promesa gets exactly one row, with state NULL and count 0, so every course
-- and vía of the year is listed. legado_state names the legado as the screen
-- «Legados» does: sin_legado (no informe with a current version to inherit),
-- cargado (loaded, not yet delivered to this diseño), entregado (delivered).
-- Nothing else: no promesa id, no text, no práctica, no contraparte.
CREATE FUNCTION public.diseno_board_counts(p_school_id integer, p_year integer)
RETURNS TABLE (subject_kind text, subject_label text, diseno_id uuid, a_cargo_name text, legado_state text,
               state text, count integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  -- "Not an overseer", "switched off" and "does not exist" give the same
  -- refusal.
  IF v_uid IS NULL OR p_school_id IS NULL OR p_year IS NULL
     OR NOT public.diseno_switch_enabled(p_school_id)
     OR NOT public.diseno_is_overseer_for(v_uid, p_school_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  WITH subj AS (
    SELECT d.id AS did, d.subject_kind AS kind, d.subject_label AS label,
           public.diseno_a_cargo_name(d.id) AS cargo,
           public.diseno_inherited_informe_id(d.school_id, d.year, d.course_year_id, d.area) AS inf
      FROM public.diseno d
     WHERE d.school_id = p_school_id
       AND d.year = p_year
  ), cnt AS (
    SELECT pr.diseno_id AS did, pr.state AS st, count(*)::integer AS n
      FROM public.diseno_promesa pr
     WHERE pr.school_id = p_school_id
       AND pr.year = p_year
       AND pr.deleted_at IS NULL
     GROUP BY pr.diseno_id, pr.state
  )
  SELECT s.kind, s.label, s.did, s.cargo,
         CASE WHEN s.inf IS NULL THEN 'sin_legado'
              WHEN EXISTS (SELECT 1 FROM public.diseno_delivery dl
                            WHERE dl.diseno_id = s.did AND dl.informe_id = s.inf) THEN 'entregado'
              ELSE 'cargado' END,
         c.st,
         COALESCE(c.n, 0)
    FROM subj s
    LEFT JOIN cnt c ON c.did = s.did
   ORDER BY s.kind, s.label, s.did,
            array_position(ARRAY['borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion', 'revocada',
                                 'cumplimiento_declarado', 'cumplida', 'en_reclamo', 'cerrada_con_reparacion']::text[],
                           c.st) NULLS FIRST;
END;
$$;

COMMENT ON FUNCTION public.diseno_board_counts(integer, integer) IS
  'Diseño 2027: the school board «Diseño 2027 del colegio», numbers only. Rows (subject_kind, subject_label, diseno_id, a_cargo_name, legado_state, state, count): one per diseño of the school and year and per state of its promesas (not deleted; drafts counted as a number); a diseño with no promesa has one row with state NULL and count 0. legado_state: sin_legado, cargado or entregado (the words of «Legados»). Ordered by kind, label, diseño and the order of the states. No promesa id, text, práctica or contraparte. Only for an overseer (active admin, active equipo directivo of the school, assigned consultor) of a switched-on school; anybody else, a school that is off and a school that does not exist get the same error P0002 not_found.';

REVOKE ALL ON FUNCTION public.diseno_board_counts(integer, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_board_counts(integer, integer) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. The community board («Diseño 2027 de mi comunidad»)
-- -----------------------------------------------------------------------------
-- For each growth community the caller belongs to or leads (switched-on
-- schools only): the diseños of the year whose person a cargo now belongs to
-- that community, each with its promesas from «Prometida» on as numbers by
-- state, and the ones the caller may read (id, práctica, state, next hito).
-- A draft, a proposal or a returned promesa never shows, not even as a
-- number (decision 29). A final promesa counts for the communities frozen
-- when it closed (a vía's for every community it is listed under, since a
-- vía's audience is the whole school).
CREATE FUNCTION public.diseno_community_board(p_year integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_year integer := COALESCE(p_year, public.diseno_design_year()::integer);
  v_list jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('year', v_year, 'comunidades', '[]'::jsonb);
  END IF;

  WITH com AS (
    SELECT m.community_id AS cid, m.school_id AS sid, m.community_name AS cname, m.leads AS leads,
           left(sc.name, 200) AS sname
      FROM public.diseno_communities_for(v_uid) m
      JOIN public.schools sc ON sc.id = m.school_id
  ), subj AS (
    SELECT c.cid, d.id AS did, d.subject_kind AS kind, d.subject_label AS label, x.cargo
      FROM com c
      JOIN public.diseno d ON d.school_id = c.sid AND d.year = v_year
      CROSS JOIN LATERAL (SELECT public.diseno_a_cargo_person(d.id) AS cargo) x
     WHERE x.cargo IS NOT NULL
       AND c.cid = ANY (public.diseno_person_communities(x.cargo, d.school_id))
  ), prom AS (
    SELECT s.cid, s.did, pr.id AS pid, pr.state AS st, pr.area, pr.practica_name, pr.created_at,
           pr.current_terms_id AS terms_id
      FROM subj s
      JOIN public.diseno_promesa pr ON pr.diseno_id = s.did
     WHERE pr.deleted_at IS NULL
       AND pr.state NOT IN ('borrador', 'propuesta', 'devuelta')
       AND (pr.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
            OR s.kind = 'via'
            OR s.cid = ANY (COALESCE(pr.final_community_ids, '{}'::uuid[])))
  )
  SELECT jsonb_agg(jsonb_build_object(
           'community_id', c.cid,
           'community_name', c.cname,
           'school_id', c.sid,
           'school_name', c.sname,
           'is_leader', c.leads,
           'puede_pedir_informe', public.diseno_combined_can_ask_for(v_uid, c.sid, c.cid),
           'cursos', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                      'diseno_id', CASE WHEN public.diseno_can_read_legado_for(v_uid, s.did) THEN s.did END,
                      'subject_kind', s.kind,
                      'subject_label', s.label,
                      'a_cargo_name', public.diseno_a_cargo_name(s.did),
                      'por_estado', COALESCE((SELECT jsonb_object_agg(g.st, g.n)
                                                FROM (SELECT p.st, count(*)::integer AS n
                                                        FROM prom p
                                                       WHERE p.cid = s.cid AND p.did = s.did
                                                       GROUP BY p.st) g), '{}'::jsonb),
                      'promesas', COALESCE((
                        SELECT jsonb_agg(jsonb_build_object(
                                 'promesa_id', p.pid,
                                 'practica_name', p.practica_name,
                                 'state', p.st,
                                 'proximo_hito', (SELECT jsonb_build_object('nombre', h.nombre, 'fecha_fin', h.fecha_fin)
                                                    FROM public.diseno_hito h
                                                   WHERE h.terms_id = p.terms_id
                                                     AND h.removed_at IS NULL
                                                     AND h.state <> 'cerrado'
                                                   ORDER BY h.fecha_fin NULLS LAST, h.mes_inicio NULLS LAST,
                                                            h.created_at, h.id
                                                   LIMIT 1))
                                 ORDER BY p.area, p.practica_name, p.created_at, p.pid)
                          FROM prom p
                         WHERE p.cid = s.cid AND p.did = s.did
                           AND public.diseno_can_read_promesa_for(v_uid, p.pid)), '[]'::jsonb))
                      ORDER BY s.kind, s.label, s.did)
               FROM subj s
              WHERE s.cid = c.cid), '[]'::jsonb))
           ORDER BY c.sname, c.cname, c.cid)
    INTO v_list
    FROM com c;

  RETURN jsonb_build_object('year', v_year, 'comunidades', COALESCE(v_list, '[]'::jsonb));
END;
$$;

COMMENT ON FUNCTION public.diseno_community_board(integer) IS
  'Diseño 2027: «Diseño 2027 de mi comunidad» for the caller, for a year (default: the design year). {"year", "comunidades": [{"community_id", "community_name", "school_id", "school_name", "is_leader", "puede_pedir_informe" (diseno_combined_can_ask for that community), "cursos": [{"diseno_id" (only when the caller reads its legado, else null), "subject_kind", "subject_label", "a_cargo_name", "por_estado": {state: number} (from «Prometida» on only), "promesas": [{"promesa_id", "practica_name", "state", "proximo_hito": null or {"nombre", "fecha_fin"}}] (only those the caller may read)}]}]}. Communities: those the caller belongs to or leads through an active role (a lider_generacion: every community of their generation in the role''s school; is_leader stays true only for a lider_comunidad of the community), in switched-on schools; courses and vías: those whose person a cargo now belongs to the community. No draft, proposal or returned promesa, not even as a number. {"year", "comunidades": []} for anybody without a community.';

REVOKE ALL ON FUNCTION public.diseno_community_board(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_community_board(integer) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. The rest of the home «Diseño 2027»: diseno_home_more()
-- -----------------------------------------------------------------------------
-- diseno_home() stays release 2's, untouched (its answer and each card's keys
-- are fixed by release 2's test). What release 3 adds to the home comes from
-- this second function, which the screen calls next to it:
--   cursos          per diseño a cargo (the same diseños, in the same order,
--                   as diseno_home()'s mis_cursos): the keys of
--                   diseno_home_card_extra, with diseno_id to join the two
--   donde_colaboro  the diseños of which the caller is an active collaborator
--                   (a whole card, with the name of the person a cargo)
--   esperan         {"promesas": diseno_esperan_respuesta(), "comentarios":
--                   per diseño a cargo, the open comments of others}
-- Every key is always there; the lists are empty when nothing holds.
CREATE FUNCTION public.diseno_home_more()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH cursos AS (
    -- The diseños a cargo exactly as diseno_home() lists them.
    SELECT d.id, left(s.name, 200) AS school_name, d.year, d.subject_kind, d.subject_label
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
  ), colabora AS (
    SELECT d.id, d.school_id, left(s.name, 200) AS school_name, d.year, d.subject_kind, d.subject_label,
           EXISTS (SELECT 1 FROM public.diseno_delivery dl
                    WHERE dl.diseno_id = d.id
                      AND dl.informe_id = public.diseno_inherited_informe_id(d.school_id, d.year, d.course_year_id, d.area))
             AS entregado
      FROM public.diseno_collaborator cl
      JOIN public.diseno d ON d.id = cl.diseno_id
      JOIN public.schools s ON s.id = d.school_id
     WHERE auth.uid() IS NOT NULL
       AND cl.person_id = auth.uid()
       AND cl.removed_at IS NULL
       AND public.diseno_is_collaborator_for(auth.uid(), d.id)
  ), comentarios AS (
    SELECT c.id, c.school_name, c.subject_kind, c.subject_label,
           (SELECT count(*)::integer
              FROM public.diseno_comment cm
             WHERE cm.diseno_id = c.id
               AND cm.deleted_at IS NULL
               AND cm.resolved_at IS NULL
               AND cm.author_id IS DISTINCT FROM auth.uid()
               AND (cm.promesa_id IS NULL
                    OR EXISTS (SELECT 1 FROM public.diseno_promesa pr
                                WHERE pr.id = cm.promesa_id AND pr.diseno_id = c.id AND pr.deleted_at IS NULL)))
             AS n
      FROM cursos c
  )
  SELECT jsonb_build_object(
    'cursos', COALESCE((SELECT jsonb_agg(jsonb_build_object('diseno_id', c.id) || public.diseno_home_card_extra(c.id)
                                         ORDER BY c.school_name, c.year, c.subject_label, c.id)
                          FROM cursos c), '[]'::jsonb),
    'donde_colaboro', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                                   'diseno_id', k.id, 'school_id', k.school_id,
                                                   'school_name', k.school_name, 'year', k.year,
                                                   'subject_kind', k.subject_kind, 'subject_label', k.subject_label,
                                                   'legado_entregado', k.entregado,
                                                   'a_cargo_name', public.diseno_a_cargo_name(k.id))
                                                 || public.diseno_home_card_extra(k.id)
                                                 ORDER BY k.school_name, k.year, k.subject_label, k.id)
                                  FROM colabora k), '[]'::jsonb),
    'esperan', jsonb_build_object(
      'promesas', COALESCE(public.diseno_esperan_respuesta(), '[]'::jsonb),
      'comentarios', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                                'diseno_id', m.id, 'school_name', m.school_name,
                                                'subject_kind', m.subject_kind, 'subject_label', m.subject_label,
                                                'open', m.n)
                                              ORDER BY m.school_name, m.subject_label, m.id)
                                 FROM comentarios m WHERE m.n > 0), '[]'::jsonb)))
$$;

COMMENT ON FUNCTION public.diseno_home_more() IS
  'Diseño 2027: what release 3 adds to the caller''s home, called next to diseno_home() (which stays release 2''s). {"cursos": [{"diseno_id", "colaboradores": [names of the collaborators now (diseno_is_collaborator_for), by name; never the contraparte resolved now], "colaboradores_count", "promesas_por_estado": {state: number} (promesas not deleted, drafts included), "contraparte_name" (the contraparte resolved now, or null)}] (the diseños a cargo, the same and in the same order as diseno_home()''s mis_cursos), "donde_colaboro": [{"diseno_id", "school_id", "school_name", "year", "subject_kind", "subject_label", "legado_entregado", "a_cargo_name", "colaboradores", "colaboradores_count", "promesas_por_estado", "contraparte_name"}] (the diseños of which the caller is an active collaborator), "esperan": {"promesas": diseno_esperan_respuesta(), "comentarios": [{"diseno_id", "school_name", "subject_kind", "subject_label", "open"}] (per diseño a cargo, the comments of others not resolved and not deleted, in threads the person a cargo reads)}}. Only switched-on schools tied to the caller. Every key always present; empty lists for anybody with nothing, for a switched-off school, and for a caller not signed in.';

REVOKE ALL ON FUNCTION public.diseno_home_more() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_home_more() TO authenticated;

-- The menu entry «Diseño 2027» (new body, same signature).
CREATE OR REPLACE FUNCTION public.diseno_home_has_anything()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_home_has_anything_for(auth.uid())
$$;

COMMENT ON FUNCTION public.diseno_home_has_anything() IS
  'Diseño 2027: whether the caller''s home «Diseño 2027» has anything (a diseño a cargo, an informe of theirs they may read, an active collaboration, or something waiting for them as contraparte or provider), for the menu entry. One cheap call; false for anybody else and for ties to switched-off schools only.';

REVOKE ALL ON FUNCTION public.diseno_home_has_anything() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_home_has_anything() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. The menu answer
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_menu()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_menu_for(auth.uid())
$$;

COMMENT ON FUNCTION public.diseno_menu() IS
  'Diseño 2027: which menu entries the caller gets: {"diseno": «Diseño 2027» (diseno_home_has_anything), "comunidad": «Diseño 2027 de mi comunidad» (the caller belongs to a growth community of a switched-on school or leads it, as its lider_comunidad or as lider_generacion of its generation), "colegio": «Diseño 2027 del colegio» (the caller oversees a switched-on school: equipo directivo, assigned consultor; an FNE admin when any school is on), "year": the year for the names}. A person tied only to switched-off schools gets three times false.';

REVOKE ALL ON FUNCTION public.diseno_menu() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_menu() TO authenticated;
