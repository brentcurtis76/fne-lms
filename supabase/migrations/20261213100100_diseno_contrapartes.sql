-- =============================================================================
-- 20261213100100_diseno_contrapartes.sql — Diseño 2027, release 3, part 2 of 5
-- (the contrapartes).
--
-- WHAT
--   Who the contraparte of a person a cargo is, in the order of the product
--   description (3.2):
--     1. an assignment made by the equipo directivo of the school (or by an
--        FNE admin) for the person a cargo now, if there is one;
--     2. otherwise, for a course, the leader (lider_comunidad) of a growth
--        community the person a cargo belongs to: the only one by itself, or
--        the one the person chose once for the course when there are several;
--        for a school vía, the colleague of the equipo directivo the person
--        chose (a team of one has no colleague: only an assignment helps);
--     3. otherwise nobody: the promesas can be written but not proposed, and
--        the equipo directivo is told once per diseño.
--   Nobody is their own contraparte, and a contraparte always has an active
--   role in the school. A role with no growth community belongs to no
--   community and resolves nobody.
--
--   * public.diseno_contraparte_assignment  one active assignment per school,
--                                           year and person a cargo
--   * diseno_contraparte_resolution, diseno_resolve_contraparte,
--     diseno_contraparte_candidates_of, diseno_a_cargo_person (internal)
--   * the acts diseno_contraparte_assign, diseno_contraparte_choose and
--     diseno_contraparte_waiting (event 21)
--   * the hook diseno_on_contraparte_changed (does nothing yet; the promesa
--     migration gives it a body with the same signature)
--   * the readers diseno_contraparte_view, diseno_contrapartes_school and
--     diseno_contraparte_candidates
--   * the helpers diseno_is_course_contraparte(_for)
--   * new bodies, with the same signatures, of diseno_is_contraparte_of_for,
--     diseno_legado_readers and diseno_notice_check (every earlier branch
--     kept; two entitlements added: contraparte_assignment and
--     directivo_waiting)
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Schools: CASCADE. The person a cargo and the contraparte of an assignment:
--   CASCADE (an access row goes with the person). Who assigned or ended it:
--   SET NULL, with the name kept beside it. Communities are never referenced.
--
-- RIGHTS
--   The new table: row security on, the forced-password-change guard,
--   everything revoked, then SELECT to authenticated under one rule. No role
--   writes it directly; only the definer acts do. Every function: fixed search
--   path, everything revoked, then only the EXECUTE grants named beside it.
--   With a school's switch off every function refuses or answers nothing for
--   it, exactly as for a school that is not the caller's.
--
-- TEST
--   supabase/tests/199-diseno-contrapartes.sql
--
-- Additive only: one new table, its indexes and trigger, functions, a rule,
-- grants and comments. The replaced functions were created by release 2 of
-- this component; their signatures do not change.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The table
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_contraparte_assignment (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year             smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  realizador_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  contraparte_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_by_name text NOT NULL CHECK (char_length(assigned_by_name) BETWEEN 1 AND 200),
  assigned_at      timestamptz NOT NULL DEFAULT now(),
  ended_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ended_by_name    text CHECK (char_length(ended_by_name) BETWEEN 1 AND 200),
  ended_at         timestamptz,
  end_reason       text CHECK (end_reason IN ('replaced', 'removed')),
  active_mark      boolean GENERATED ALWAYS AS (CASE WHEN ended_at IS NULL THEN true END) STORED,
  CONSTRAINT diseno_contraparte_assignment_not_self CHECK (contraparte_id <> realizador_id),
  CONSTRAINT diseno_contraparte_assignment_ended_consistent CHECK (
    (ended_at IS NULL AND end_reason IS NULL AND ended_by_name IS NULL)
    OR (ended_at IS NOT NULL AND end_reason IS NOT NULL AND ended_by_name IS NOT NULL)),
  -- One active assignment per school, year and person a cargo. active_mark is
  -- true on the active row and empty on an ended one; a unique key never
  -- compares empty values, so ended rows never collide. A second active row
  -- is refused with 23505.
  CONSTRAINT diseno_contraparte_assignment_one_active UNIQUE (school_id, year, realizador_id, active_mark)
);

CREATE INDEX diseno_contraparte_assignment_school_idx ON public.diseno_contraparte_assignment (school_id, year);
CREATE INDEX diseno_contraparte_assignment_realizador_idx ON public.diseno_contraparte_assignment (realizador_id);
CREATE INDEX diseno_contraparte_assignment_contraparte_idx ON public.diseno_contraparte_assignment (contraparte_id);
CREATE INDEX diseno_contraparte_assignment_assigned_by_idx ON public.diseno_contraparte_assignment (assigned_by);
CREATE INDEX diseno_contraparte_assignment_ended_by_idx ON public.diseno_contraparte_assignment (ended_by);

-- The identity guard on changes only: a row is removed by the database alone,
-- with its school or with its person a cargo or contraparte (an access row,
-- CASCADE), so the guard must not stand in the way of a removal.
CREATE TRIGGER diseno_contraparte_assignment_identity
  BEFORE UPDATE ON public.diseno_contraparte_assignment
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,school_id,year,realizador_id,contraparte_id,assigned_by_name,assigned_at',
    'assigned_by:profiles');

ALTER TABLE public.diseno_contraparte_assignment ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_contraparte_assignment');

REVOKE ALL ON TABLE public.diseno_contraparte_assignment FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.diseno_contraparte_assignment IS
  'Diseño 2027: the contraparte the equipo directivo of a school (or an FNE admin) named for a person a cargo of a course or school vía of a year. At most one active row per school, year and person; changing or ending it ends the row (nothing is deleted) and a change writes a new one. It comes first when the contraparte of that person''s diseños is worked out. Read by the overseers of the school, the person a cargo and the contraparte named, while the school is switched on.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.school_id IS 'The school. The row goes with it.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.year IS 'The year of the diseños (2027 or later).';
COMMENT ON COLUMN public.diseno_contraparte_assignment.realizador_id IS 'The person a cargo the contraparte is named for. The row goes with that person.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.contraparte_id IS 'The person named contraparte (never the person a cargo). The row goes with that person.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.assigned_by IS 'Who named the contraparte. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.assigned_by_name IS 'The name of who named the contraparte, kept.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.assigned_at IS 'When the contraparte was named.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.ended_by IS 'Who ended the assignment. Empty while it is active, or if that person is removed.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.ended_by_name IS 'The name of who ended it, kept.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.ended_at IS 'When it ended. Empty while it is active.';
COMMENT ON COLUMN public.diseno_contraparte_assignment.end_reason IS 'replaced (another contraparte was named) or removed (ended with nobody named).';
COMMENT ON COLUMN public.diseno_contraparte_assignment.active_mark IS 'Derived from ended_at: true while the row is active, empty once it ended. Never written; it carries the one-active-row key.';

-- -----------------------------------------------------------------------------
-- 2. Internal steps (EXECUTE: nobody)
-- -----------------------------------------------------------------------------
-- The person a cargo of a diseño now (the active assignment of its subject).
CREATE FUNCTION public.diseno_a_cargo_person(p_diseno_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.person_id
    FROM public.diseno d
    JOIN public.diseno_assignment a
      ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
     AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
          OR (d.area IS NOT NULL AND a.area = d.area))
   WHERE d.id = p_diseno_id
     AND a.person_id IS NOT NULL
   LIMIT 1
$$;

COMMENT ON FUNCTION public.diseno_a_cargo_person(uuid) IS
  'Diseño 2027, internal: the person a cargo of a diseño now (the active assignment of its subject), or NULL. Does not look at the switch or at the person''s tie. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_a_cargo_person(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Whom the person a cargo of a diseño may choose (step 2): for a course, every
-- active lider_comunidad at the school of a growth community of the school
-- that the person a cargo belongs to through an active role at the school
-- (matched only on a community that is not empty); for a school vía, every
-- other person with an active equipo_directivo role at the school. Never the
-- person a cargo.
CREATE FUNCTION public.diseno_contraparte_candidates_of(p_diseno_id uuid)
RETURNS TABLE (person_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT x.pid
    FROM (
      SELECT l.user_id AS pid
        FROM public.diseno d
        JOIN public.diseno_assignment a
          ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
         AND a.course_year_id = d.course_year_id
        JOIN public.user_roles m
          ON m.user_id = a.person_id
         AND m.is_active IS TRUE
         AND m.school_id = d.school_id
         AND m.community_id IS NOT NULL
         AND m.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                             'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                             'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
        JOIN public.growth_communities gc
          ON gc.id = m.community_id AND gc.school_id = d.school_id
        JOIN public.user_roles l
          ON l.community_id IS NOT NULL
         AND l.community_id = m.community_id
         AND l.role_type = 'lider_comunidad'::public.user_role_type
         AND l.is_active IS TRUE
         AND l.school_id = d.school_id
       WHERE d.id = p_diseno_id
         AND d.subject_kind = 'course'
         AND d.course_year_id IS NOT NULL
         AND a.person_id IS NOT NULL
         AND l.user_id <> a.person_id
      UNION
      SELECT e.user_id
        FROM public.diseno d
        JOIN public.diseno_assignment a
          ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
         AND a.area = d.area
        JOIN public.user_roles e
          ON e.school_id = d.school_id
         AND e.role_type = 'equipo_directivo'::public.user_role_type
         AND e.is_active IS TRUE
       WHERE d.id = p_diseno_id
         AND d.subject_kind = 'via'
         AND d.area IS NOT NULL
         AND a.person_id IS NOT NULL
         AND e.user_id <> a.person_id) x
   WHERE x.pid IS NOT NULL
$$;

COMMENT ON FUNCTION public.diseno_contraparte_candidates_of(uuid) IS
  'Diseño 2027, internal: the people the person a cargo of a diseño may choose as contraparte now. A course: each active lider_comunidad at the school of a growth community of the school the person a cargo belongs to through an active role at the school; a role with no community belongs to no community. A school vía: each other active equipo directivo of the school. Never the person a cargo. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_contraparte_candidates_of(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The resolution, always one row: who the contraparte is now and how.
--   how = 'assigned'        an active assignment for the person a cargo now,
--                           whose contraparte has an active role at the school
--         'chosen'          the person chosen for the diseño, still a candidate
--         'leader'          a course with exactly one candidate (the leader)
--         'choice_pending'  nobody yet, but there are candidates to choose from
--         'none'            nobody, and nobody to choose (or no person a cargo)
CREATE FUNCTION public.diseno_contraparte_resolution(p_diseno_id uuid)
RETURNS TABLE (contraparte_id uuid, how text, assignment_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_school integer;
  v_year   smallint;
  v_kind   text;
  v_chosen uuid;
  v_cargo  uuid;
  v_cp     uuid;
  v_asg    uuid;
  v_how    text := 'none';
  v_n      integer;
  v_one    uuid;
BEGIN
  SELECT d.school_id, d.year, d.subject_kind, d.chosen_contraparte_id
    INTO v_school, v_year, v_kind, v_chosen
    FROM public.diseno d
   WHERE d.id = p_diseno_id;
  IF v_school IS NOT NULL THEN
    v_cargo := public.diseno_a_cargo_person(p_diseno_id);
  END IF;

  IF v_cargo IS NOT NULL THEN
    -- 1. An assignment for the person a cargo now.
    SELECT ca.contraparte_id, ca.id
      INTO v_cp, v_asg
      FROM public.diseno_contraparte_assignment ca
     WHERE ca.school_id = v_school
       AND ca.year = v_year
       AND ca.realizador_id = v_cargo
       AND ca.ended_at IS NULL
       AND ca.contraparte_id <> v_cargo
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = ca.contraparte_id
                      AND ur.school_id = v_school
                      AND ur.is_active IS TRUE
                      AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                           'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                           'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type))
     LIMIT 1;
    IF v_cp IS NOT NULL THEN
      v_how := 'assigned';
    ELSE
      v_asg := NULL;
      -- 2. The choice made for the diseño, while that person is still a candidate.
      IF v_chosen IS NOT NULL
         AND v_chosen <> v_cargo
         AND EXISTS (SELECT 1 FROM public.diseno_contraparte_candidates_of(p_diseno_id) c WHERE c.person_id = v_chosen) THEN
        v_cp := v_chosen;
        v_how := 'chosen';
      ELSE
        SELECT count(*)::integer, (array_agg(c.person_id))[1]
          INTO v_n, v_one
          FROM public.diseno_contraparte_candidates_of(p_diseno_id) c;
        IF v_kind = 'course' AND v_n = 1 THEN
          v_cp := v_one;
          v_how := 'leader';
        ELSIF v_n > 0 THEN
          v_how := 'choice_pending';
        END IF;
      END IF;
    END IF;
  END IF;

  contraparte_id := v_cp;
  how := v_how;
  assignment_id := v_asg;
  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.diseno_contraparte_resolution(uuid) IS
  'Diseño 2027, internal: who the contraparte of a diseño is now and how, always one row (contraparte_id, how, assignment_id). In order: an active assignment for the person a cargo now whose contraparte has an active role at the school (assigned, with its id); else the person chosen for the diseño while still a candidate (chosen); else, for a course with exactly one candidate, that leader (leader); else nobody: choice_pending when there are candidates to choose from, none otherwise (also with no person a cargo or no diseño). Never the person a cargo. The single-member equipo directivo rule (setting single_directivo_contraparte, fne_named) is the assignment step: a team of one has no candidate. Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_contraparte_resolution(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_resolve_contraparte(p_diseno_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT r.contraparte_id FROM public.diseno_contraparte_resolution(p_diseno_id) r
$$;

COMMENT ON FUNCTION public.diseno_resolve_contraparte(uuid) IS
  'Diseño 2027, internal: the contraparte of a diseño now (diseno_contraparte_resolution), or NULL. Never the person a cargo; always a person with an active role at the school. Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_resolve_contraparte(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The hook the promesa migration fills (row 30 of the state table: open
-- promesas move to the new contraparte). Called by the assign and choose acts
-- for every diseño whose contraparte may have changed.
CREATE FUNCTION public.diseno_on_contraparte_changed(p_diseno_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_contraparte_changed(uuid) IS
  'Diseño 2027, internal hook: called by diseno_contraparte_assign and diseno_contraparte_choose, inside their transaction, for every diseño whose contraparte may have changed. Does nothing in this release part; the promesa migration gives it a body with the same signature. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_on_contraparte_changed(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Helpers (DD 8.1): the internal form and the caller form
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_is_contraparte_of_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno d
     WHERE d.id = p_diseno_id
       AND public.diseno_switch_enabled(d.school_id)
       AND public.diseno_resolve_contraparte(d.id) = p_person
       AND public.diseno_has_school_tie_for(p_person, d.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_contraparte_of_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is a contraparte of a diseño (for reading its legado): the contraparte resolved now for its person a cargo (diseno_resolve_contraparte), with a tie to its school, the school switched on (false for a switched-off school, so its public wrapper diseno_is_contraparte_of answers an off school''s diseño exactly as one that does not exist). A later release adds the contrapartes of its promesas, with the same signature. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_contraparte_of_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_course_contraparte_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno d
     WHERE d.id = p_diseno_id
       AND public.diseno_resolve_contraparte(d.id) = p_person
       AND public.diseno_has_school_tie_for(p_person, d.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_course_contraparte_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is the contraparte resolved now for a diseño (diseno_resolve_contraparte), with a tie to its school; used by the course conversation. Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_course_contraparte_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_course_contraparte(p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_is_course_contraparte_for(auth.uid(), p_diseno_id)
     AND EXISTS (SELECT 1 FROM public.diseno d WHERE d.id = p_diseno_id AND public.diseno_switch_enabled(d.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_course_contraparte(uuid) IS
  'Diseño 2027: whether the caller is the contraparte resolved now for a diseño of a switched-on school. False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_is_course_contraparte(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_course_contraparte(uuid) TO authenticated;

-- Who reads a diseño's legado, for the notice of a new version (event 3): the
-- person a cargo (a_cargo); then the overseers of the school and the
-- contraparte resolved now (legado_reader). A later release adds the
-- collaborators.
CREATE OR REPLACE FUNCTION public.diseno_legado_readers(p_diseno_id uuid)
RETURNS TABLE (person_id uuid, entitlement text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH d AS (
    SELECT x.id, x.school_id, x.year, x.course_year_id, x.area FROM public.diseno x WHERE x.id = p_diseno_id
  ), cargo AS (
    SELECT a.person_id AS pid
      FROM d
      JOIN public.diseno_assignment a
        ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
       AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
            OR (d.area IS NOT NULL AND a.area = d.area))
     WHERE a.person_id IS NOT NULL
  ), overseer AS (
    SELECT ur.user_id AS pid FROM public.user_roles ur
     WHERE ur.role_type = 'admin'::public.user_role_type AND ur.is_active IS TRUE
    UNION
    SELECT ur.user_id FROM public.user_roles ur JOIN d ON ur.school_id = d.school_id
     WHERE ur.role_type = 'equipo_directivo'::public.user_role_type AND ur.is_active IS TRUE
    UNION
    SELECT ca.consultant_id FROM public.consultant_assignments ca JOIN d ON ca.school_id = d.school_id
     WHERE ca.is_active IS TRUE AND (ca.ends_at IS NULL OR ca.ends_at > now())
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = ca.consultant_id
                      AND ur.role_type = 'consultor'::public.user_role_type AND ur.is_active IS TRUE)
  ), cp AS (
    SELECT public.diseno_resolve_contraparte(d.id) AS pid FROM d
  )
  SELECT c.pid, 'a_cargo'::text FROM cargo c
  UNION ALL
  SELECT o.pid, 'legado_reader'::text FROM overseer o
   WHERE o.pid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cargo c WHERE c.pid = o.pid)
  UNION ALL
  SELECT k.pid, 'legado_reader'::text FROM cp k
   WHERE k.pid IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM cargo c WHERE c.pid = k.pid)
     AND NOT EXISTS (SELECT 1 FROM overseer o WHERE o.pid = k.pid)
$$;

COMMENT ON FUNCTION public.diseno_legado_readers(uuid) IS
  'Diseño 2027, internal: the people who read a diseño''s legado, with the entitlement their notice carries: its person a cargo (a_cargo); every active admin, active equipo directivo of the school and assigned consultor of the school (legado_reader); the contraparte resolved now for the diseño, when not already listed (legado_reader). A later release adds the collaborators. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_legado_readers(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Row rule and grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.diseno_contraparte_assignment TO authenticated;

CREATE POLICY diseno_contraparte_assignment_read ON public.diseno_contraparte_assignment
  FOR SELECT TO authenticated
  USING (public.diseno_school_is_on(school_id)
         AND (public.diseno_is_overseer(school_id)
              OR realizador_id = auth.uid()
              OR contraparte_id = auth.uid()));

-- -----------------------------------------------------------------------------
-- 5. The acts (EXECUTE: authenticated; auth.uid() is the actor)
-- -----------------------------------------------------------------------------
-- «Asignar contraparte»: the equipo directivo of the school or an FNE admin
-- names (or, with an empty contraparte, ends) the contraparte of a person a
-- cargo of the school and year. Event 21 to the person and the contraparte;
-- the contraparte whose assignment ends is told of its end.
CREATE FUNCTION public.diseno_contraparte_assign(
  p_school_id      integer,
  p_year           integer,
  p_realizador_id  uuid,
  p_contraparte_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid         uuid := auth.uid();
  v_year        smallint;
  v_old_id      uuid;
  v_old_cp      uuid;
  v_new         uuid;
  v_actor_name  text;
  v_school_name text;
  v_real_name   text;
  v_labels      jsonb;
  v_path        text;
  v_n           integer;
  v_one         uuid;
  v_d           uuid;
BEGIN
  IF v_uid IS NULL OR p_school_id IS NULL
     OR NOT public.diseno_switch_enabled(p_school_id)
     OR NOT (public.diseno_is_fne_admin_for(v_uid)
             OR EXISTS (SELECT 1 FROM public.user_roles ur
                         WHERE ur.user_id = v_uid
                           AND ur.school_id = p_school_id
                           AND ur.role_type = 'equipo_directivo'::public.user_role_type
                           AND ur.is_active IS TRUE)) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_year IS NULL OR NOT (p_year BETWEEN 2027 AND 2100) THEN
    RAISE EXCEPTION 'bad_year' USING ERRCODE = '22023';
  END IF;
  v_year := p_year::smallint;
  IF p_realizador_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.diseno_assignment a
                     WHERE a.school_id = p_school_id
                       AND a.year = v_year
                       AND a.is_active
                       AND a.person_id = p_realizador_id) THEN
    RAISE EXCEPTION 'not_a_cargo' USING ERRCODE = '22023';
  END IF;
  IF p_contraparte_id IS NOT NULL THEN
    IF p_contraparte_id = p_realizador_id THEN
      RAISE EXCEPTION 'own_contraparte' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = p_contraparte_id
                      AND ur.school_id = p_school_id
                      AND ur.is_active IS TRUE
                      AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                           'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                           'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)) THEN
      RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- One writer at a time per school, year and person a cargo.
  PERFORM pg_advisory_xact_lock(hashtext('diseno_contraparte'),
                                hashtext(p_school_id::text || ':' || v_year::text || ':' || p_realizador_id::text));
  -- The lock order every writer of a contraparte or a promesa keeps: the
  -- diseño rows first (in id order), then the promesa rows in id order (the
  -- promesa step below). A proposal of one of these diseños that started
  -- first is waited for and then moved; one that starts later waits and then
  -- resolves the new contraparte.
  PERFORM 1
     FROM public.diseno d
     JOIN public.diseno_assignment a
       ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
      AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
           OR (d.area IS NOT NULL AND a.area = d.area))
    WHERE d.school_id = p_school_id AND d.year = v_year AND a.person_id = p_realizador_id
    ORDER BY d.id
      FOR NO KEY UPDATE OF d;
  SELECT ca.id, ca.contraparte_id INTO v_old_id, v_old_cp
    FROM public.diseno_contraparte_assignment ca
   WHERE ca.school_id = p_school_id AND ca.year = v_year AND ca.realizador_id = p_realizador_id
     AND ca.ended_at IS NULL
   FOR UPDATE;

  -- The same person again: nothing changes. Ending what does not exist: nothing.
  IF v_old_id IS NOT NULL AND v_old_cp = p_contraparte_id THEN
    RETURN v_old_id;
  END IF;
  IF v_old_id IS NULL AND p_contraparte_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_actor_name := left(public.diseno_person_name(v_uid), 200);
  IF v_old_id IS NOT NULL THEN
    UPDATE public.diseno_contraparte_assignment ca
       SET ended_at = now(),
           ended_by = v_uid,
           ended_by_name = v_actor_name,
           end_reason = CASE WHEN p_contraparte_id IS NULL THEN 'removed' ELSE 'replaced' END
     WHERE ca.id = v_old_id;
  END IF;
  IF p_contraparte_id IS NOT NULL THEN
    INSERT INTO public.diseno_contraparte_assignment
      (school_id, year, realizador_id, contraparte_id, assigned_by, assigned_by_name)
    VALUES (p_school_id, v_year, p_realizador_id, p_contraparte_id, v_uid, v_actor_name)
    RETURNING id INTO v_new;
  END IF;

  -- Event 21. The labels of the person's diseños of the school and year; the
  -- path opens that diseño when there is exactly one, else the home.
  SELECT left(s.name, 200) INTO v_school_name FROM public.schools s WHERE s.id = p_school_id;
  v_real_name := left(public.diseno_person_name(p_realizador_id), 200);
  SELECT COALESCE(jsonb_agg(t.subject_label ORDER BY t.subject_label), '[]'::jsonb), count(*)::integer,
         (array_agg(t.id))[1]
    INTO v_labels, v_n, v_one
    FROM (SELECT d.id, d.subject_label
            FROM public.diseno d
            JOIN public.diseno_assignment a
              ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
             AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
                  OR (d.area IS NOT NULL AND a.area = d.area))
           WHERE d.school_id = p_school_id AND d.year = v_year AND a.person_id = p_realizador_id
           ORDER BY d.subject_label
           LIMIT 10) t;
  v_path := CASE WHEN v_n = 1 THEN '/diseno/' || v_one::text ELSE '/diseno' END;

  IF v_old_id IS NOT NULL THEN
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 21::smallint, 'diseno_contraparte', 'cpend:' || v_old_id::text, v_old_cp, 'notice',
      'contraparte_assignment', v_old_id::text,
      jsonb_build_object('kind', 'ended', 'to', 'contraparte', 'realizador_name', v_real_name,
                         'contraparte_name', left(public.diseno_person_name(v_old_cp), 200),
                         'school_name', v_school_name, 'year', v_year, 'subject_labels', v_labels,
                         'path', '/diseno'),
      false);
    IF v_new IS NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p_school_id, 21::smallint, 'diseno_contraparte', 'cpend:' || v_old_id::text, p_realizador_id, 'notice',
        'contraparte_assignment', v_old_id::text,
        jsonb_build_object('kind', 'ended', 'to', 'realizador', 'realizador_name', v_real_name,
                           'contraparte_name', left(public.diseno_person_name(v_old_cp), 200),
                           'school_name', v_school_name, 'year', v_year, 'subject_labels', v_labels,
                           'path', v_path),
        false);
    END IF;
  END IF;
  IF v_new IS NOT NULL THEN
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 21::smallint, 'diseno_contraparte', 'cp:' || v_new::text, p_realizador_id, 'notice_email',
      'contraparte_assignment', v_new::text,
      jsonb_build_object('kind', 'assigned', 'to', 'realizador', 'realizador_name', v_real_name,
                         'contraparte_name', left(public.diseno_person_name(p_contraparte_id), 200),
                         'school_name', v_school_name, 'year', v_year, 'subject_labels', v_labels,
                         'path', v_path),
      false);
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 21::smallint, 'diseno_contraparte', 'cp:' || v_new::text, p_contraparte_id, 'notice_email',
      'contraparte_assignment', v_new::text,
      jsonb_build_object('kind', 'assigned', 'to', 'contraparte', 'realizador_name', v_real_name,
                         'contraparte_name', left(public.diseno_person_name(p_contraparte_id), 200),
                         'school_name', v_school_name, 'year', v_year, 'subject_labels', v_labels,
                         'path', v_path),
      false);
  END IF;

  -- The person's diseños of the school and year: their contraparte may have changed.
  FOR v_d IN
    SELECT d.id
      FROM public.diseno d
      JOIN public.diseno_assignment a
        ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
       AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
            OR (d.area IS NOT NULL AND a.area = d.area))
     WHERE d.school_id = p_school_id AND d.year = v_year AND a.person_id = p_realizador_id
     ORDER BY d.id
  LOOP
    PERFORM public.diseno_on_contraparte_changed(v_d);
  END LOOP;

  RETURN v_new;
END;
$$;

COMMENT ON FUNCTION public.diseno_contraparte_assign(integer, integer, uuid, uuid) IS
  'Diseño 2027 act «Asignar contraparte»: an active equipo directivo of a switched-on school, or an FNE admin (never a consultor), names the contraparte of a person a cargo of a course or school vía of that school and year: the active assignment of that person ends (replaced) and the new one is written; an empty p_contraparte_id ends it (removed) without a new one. Naming the person already named changes nothing and returns the same id; ending when nothing is active returns NULL and writes nothing. Event 21 (diseno_contraparte): to the person a cargo and the new contraparte, notice and email (cp:<new id>); to the contraparte whose assignment ended, a notice of its end (cpend:<old id>), and to the person a cargo too when nobody replaces it; the actor is never told. Then diseno_on_contraparte_changed for each diseño of that person in the school and year. Locks, in the order every writer of a contraparte or a promesa keeps: those diseño rows (FOR NO KEY UPDATE, id order) before anything else is written, then their promesa rows in id order. Returns the new assignment id, or NULL when it only ended one. Errors: P0002 not_found (not signed in, school off or unknown, caller neither equipo directivo of the school nor admin); 22023 bad_year (not 2027 to 2100), not_a_cargo (the person is not the person a cargo of a course or vía of the school and year), own_contraparte (the contraparte is the person a cargo), person_not_eligible (the contraparte has no active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad). Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_contraparte_assign(integer, integer, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contraparte_assign(integer, integer, uuid, uuid) TO authenticated;

-- «Elegir contraparte»: the person a cargo chooses, once per diseño, among
-- the leaders of their communities (course) or the colleagues of the equipo
-- directivo (vía). The choice holds until an assignment exists, and while the
-- person chosen is still a candidate.
CREATE FUNCTION public.diseno_contraparte_choose(p_diseno_id uuid, p_person_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_how    text;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The lock order every writer of a contraparte or a promesa keeps: the
  -- diseño row first, then (the promesa step below) its promesa rows.
  SELECT d.school_id INTO v_school FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE;
  IF v_school IS NULL
     OR NOT public.diseno_switch_enabled(v_school)
     OR NOT public.diseno_is_a_cargo_for(v_uid, p_diseno_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT r.how INTO v_how FROM public.diseno_contraparte_resolution(p_diseno_id) r;
  IF v_how = 'assigned' THEN
    RAISE EXCEPTION 'contraparte_assigned' USING ERRCODE = '55000';
  END IF;
  IF v_how = 'chosen' THEN
    RAISE EXCEPTION 'already_chosen' USING ERRCODE = '55000';
  END IF;
  IF p_person_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.diseno_contraparte_candidates_of(p_diseno_id) c WHERE c.person_id = p_person_id) THEN
    RAISE EXCEPTION 'not_a_candidate' USING ERRCODE = '22023';
  END IF;

  UPDATE public.diseno d
     SET chosen_contraparte_id = p_person_id,
         chosen_at = now()
   WHERE d.id = p_diseno_id;

  PERFORM public.diseno_on_contraparte_changed(p_diseno_id);

  RETURN jsonb_build_object('diseno_id', p_diseno_id,
                            'contraparte_id', p_person_id,
                            'contraparte_name', public.diseno_person_name(p_person_id));
END;
$$;

COMMENT ON FUNCTION public.diseno_contraparte_choose(uuid, uuid) IS
  'Diseño 2027 act «Elegir contraparte»: the person a cargo of a diseño of a switched-on school chooses its contraparte among the candidates (diseno_contraparte_candidates_of: for a course the leaders of their communities, for a school vía the other members of the equipo directivo). Writes diseno.chosen_contraparte_id and chosen_at, then calls diseno_on_contraparte_changed. Locks the diseño row first (FOR NO KEY UPDATE), then its promesa rows in id order. No notice. Returns {"diseno_id", "contraparte_id", "contraparte_name"}. Errors: P0002 not_found (not signed in, no such diseño, school off, caller not its person a cargo now); 55000 contraparte_assigned (an assignment names the contraparte: the choice would not count), already_chosen (the person chosen earlier is still a candidate: the choice is made once); 22023 not_a_candidate (the person is not a candidate, the caller included). Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_contraparte_choose(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contraparte_choose(uuid, uuid) TO authenticated;

-- A person a cargo with no contraparte saved a draft: event 21
-- (sincontraparte:<diseno>) once per diseño to every active equipo directivo
-- of the school. Called by the promesa screens.
CREATE FUNCTION public.diseno_contraparte_waiting(p_diseno_id uuid)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid         uuid := auth.uid();
  v_school      integer;
  v_year        smallint;
  v_label       text;
  v_how         text;
  v_school_name text;
  v_real_name   text;
  v_pid         uuid;
  v_n           integer := 0;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT d.school_id, d.year, d.subject_label INTO v_school, v_year, v_label
    FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL
     OR NOT public.diseno_switch_enabled(v_school)
     OR NOT public.diseno_is_a_cargo_for(v_uid, p_diseno_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT r.how INTO v_how FROM public.diseno_contraparte_resolution(p_diseno_id) r;
  IF v_how IS DISTINCT FROM 'none' THEN
    RETURN 0;
  END IF;

  SELECT left(s.name, 200) INTO v_school_name FROM public.schools s WHERE s.id = v_school;
  v_real_name := left(public.diseno_person_name(v_uid), 200);
  FOR v_pid IN
    SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
     WHERE ur.school_id = v_school
       AND ur.role_type = 'equipo_directivo'::public.user_role_type
       AND ur.is_active IS TRUE
     ORDER BY ur.user_id
  LOOP
    IF public.diseno_notice_enqueue(
         v_school, 21::smallint, 'diseno_contraparte', 'sincontraparte:' || p_diseno_id::text, v_pid, 'notice_email',
         'directivo_waiting', p_diseno_id::text,
         jsonb_build_object('kind', 'waiting', 'to', 'directivo', 'realizador_name', v_real_name,
                            'subject_label', v_label, 'school_name', v_school_name, 'year', v_year,
                            'path', '/diseno/' || p_diseno_id::text),
         false) IS NOT NULL THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN v_n;
END;
$$;

COMMENT ON FUNCTION public.diseno_contraparte_waiting(uuid) IS
  'Diseño 2027: the person a cargo of a diseño of a switched-on school has no contraparte and nobody to choose (resolution none): event 21 (diseno_contraparte, sincontraparte:<diseno>, notice and email, entitlement directivo_waiting) to every active equipo directivo of the school, once per diseño and person (a second call writes nothing; the caller is never told). Writes nothing when a contraparte resolves or a choice is pending. Returns how many rows it wrote. Errors: P0002 not_found (not signed in, no such diseño, school off, caller not its person a cargo now).';

REVOKE ALL ON FUNCTION public.diseno_contraparte_waiting(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contraparte_waiting(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. What the screens read (EXECUTE: authenticated; only what the caller may
--    read now; NULL for anyone else, a school that is off, or a thing that
--    does not exist)
-- -----------------------------------------------------------------------------
-- (a) The contraparte of one diseño, for its person a cargo and its legado
--     readers; the choice to make, for the person a cargo only.
CREATE FUNCTION public.diseno_contraparte_view(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_kind    text;
  v_label   text;
  v_cp      uuid;
  v_how     text;
  v_a_cargo boolean;
  v_choose  boolean;
  v_cands   jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL OR NOT public.diseno_can_read_legado_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  SELECT d.subject_kind, d.subject_label INTO v_kind, v_label FROM public.diseno d WHERE d.id = p_diseno_id;
  SELECT r.contraparte_id, r.how INTO v_cp, v_how FROM public.diseno_contraparte_resolution(p_diseno_id) r;
  v_a_cargo := public.diseno_is_a_cargo_for(v_uid, p_diseno_id);
  v_choose := v_a_cargo AND v_how = 'choice_pending';
  IF v_choose THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('person_id', t.pid, 'name', t.nm) ORDER BY t.nm, t.pid), '[]'::jsonb)
      INTO v_cands
      FROM (SELECT c.person_id AS pid, public.diseno_person_name(c.person_id) AS nm
              FROM public.diseno_contraparte_candidates_of(p_diseno_id) c) t;
  END IF;
  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'subject_kind', v_kind,
    'subject_label', v_label,
    'contraparte_name', CASE WHEN v_cp IS NULL THEN NULL ELSE public.diseno_person_name(v_cp) END,
    'caller_is_contraparte', v_cp IS NOT DISTINCT FROM v_uid,
    'caller_is_a_cargo', v_a_cargo,
    'must_choose', v_choose,
    'candidates', v_cands);
END;
$$;

COMMENT ON FUNCTION public.diseno_contraparte_view(uuid) IS
  'Diseño 2027: the contraparte of one diseño, for a person who may read its legado now (its person a cargo, an overseer of the school, its contraparte): {"diseno_id", "subject_kind", "subject_label", "contraparte_name" (null: nobody yet), "caller_is_contraparte", "caller_is_a_cargo", "must_choose" (true only for the person a cargo, when nobody resolves and there are candidates), "candidates": [{"person_id", "name"}] (only when must_choose; else empty)}. NULL for anybody else, and the same NULL for a diseño that does not exist or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_contraparte_view(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contraparte_view(uuid) TO authenticated;

-- (b) The tab «Contrapartes» of the school board: every person a cargo of a
--     diseño of the school and year, with their subjects, the contraparte of
--     each and how it was resolved, the active assignment and who «waits».
CREATE FUNCTION public.diseno_contrapartes_school(p_school_id integer, p_year integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_year smallint;
  v_res  jsonb;
BEGIN
  IF v_uid IS NULL OR p_school_id IS NULL OR p_year IS NULL OR NOT (p_year BETWEEN 2027 AND 2100)
     OR NOT public.diseno_switch_enabled(p_school_id)
     OR NOT public.diseno_is_overseer_for(v_uid, p_school_id) THEN
    RETURN NULL;
  END IF;
  v_year := p_year::smallint;

  WITH subj AS (
    SELECT d.id AS diseno_id, d.subject_kind, d.subject_label, a.person_id,
           r.contraparte_id AS cp_id, r.how
      FROM public.diseno d
      JOIN public.diseno_assignment a
        ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
       AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
            OR (d.area IS NOT NULL AND a.area = d.area))
      CROSS JOIN LATERAL public.diseno_contraparte_resolution(d.id) r
     WHERE d.school_id = p_school_id AND d.year = v_year AND a.person_id IS NOT NULL
  ), people AS (
    SELECT s.person_id,
           public.diseno_person_name(s.person_id) AS person_name,
           bool_or(s.how = 'none') AS waits,
           jsonb_agg(jsonb_build_object(
             'diseno_id', s.diseno_id,
             'subject_kind', s.subject_kind,
             'subject_label', s.subject_label,
             'contraparte_id', s.cp_id,
             'contraparte_name', CASE WHEN s.cp_id IS NULL THEN NULL ELSE public.diseno_person_name(s.cp_id) END,
             'how', s.how)
             ORDER BY s.subject_kind, s.subject_label, s.diseno_id) AS subjects
      FROM subj s
     GROUP BY s.person_id
  )
  SELECT jsonb_build_object(
           'school_id', p_school_id,
           'year', v_year,
           'people', COALESCE(jsonb_agg(jsonb_build_object(
             'person_id', p.person_id,
             'person_name', p.person_name,
             'waits', p.waits,
             'assignment', (SELECT jsonb_build_object(
                                     'assignment_id', ca.id,
                                     'contraparte_id', ca.contraparte_id,
                                     'contraparte_name', public.diseno_person_name(ca.contraparte_id),
                                     'assigned_by_name', ca.assigned_by_name,
                                     'assigned_at', ca.assigned_at)
                              FROM public.diseno_contraparte_assignment ca
                             WHERE ca.school_id = p_school_id AND ca.year = v_year
                               AND ca.realizador_id = p.person_id AND ca.ended_at IS NULL),
             'subjects', p.subjects)
             ORDER BY p.person_name, p.person_id), '[]'::jsonb))
    INTO v_res
    FROM people p;

  RETURN v_res;
END;
$$;

COMMENT ON FUNCTION public.diseno_contrapartes_school(integer, integer) IS
  'Diseño 2027: the tab «Contrapartes» of the school board, for an overseer (active equipo directivo of the school, assigned consultor of it, FNE admin) of a switched-on school (else NULL): {"school_id", "year", "people": [{"person_id", "person_name", "waits" (some subject resolves nobody and has nobody to choose), "assignment": null or {"assignment_id", "contraparte_id", "contraparte_name", "assigned_by_name", "assigned_at"} (the active one, even when its contraparte no longer has a role at the school), "subjects": [{"diseno_id", "subject_kind", "subject_label", "contraparte_id", "contraparte_name", "how" (assigned, chosen, leader, choice_pending, none)}]}]}: every person a cargo of a diseño of the school and year. No promesa, level or registro.';

REVOKE ALL ON FUNCTION public.diseno_contrapartes_school(integer, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contrapartes_school(integer, integer) TO authenticated;

-- (c) The assigning screen: who may be named contraparte of a person a cargo.
CREATE FUNCTION public.diseno_contraparte_candidates(p_school_id integer, p_year integer, p_realizador_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_res jsonb;
BEGIN
  IF v_uid IS NULL OR p_school_id IS NULL OR p_year IS NULL OR p_realizador_id IS NULL
     OR NOT (p_year BETWEEN 2027 AND 2100) THEN
    RETURN NULL;
  END IF;
  IF NOT public.diseno_switch_enabled(p_school_id)
     OR NOT (public.diseno_is_fne_admin_for(v_uid)
             OR EXISTS (SELECT 1 FROM public.user_roles ur
                         WHERE ur.user_id = v_uid
                           AND ur.school_id = p_school_id
                           AND ur.role_type = 'equipo_directivo'::public.user_role_type
                           AND ur.is_active IS TRUE))
     OR NOT EXISTS (SELECT 1 FROM public.diseno_assignment a
                     WHERE a.school_id = p_school_id AND a.year = p_year::smallint
                       AND a.is_active AND a.person_id = p_realizador_id) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('person_id', t.pid, 'name', t.nm, 'roles', t.roles)
                            ORDER BY t.nm, t.pid), '[]'::jsonb)
    INTO v_res
    FROM (SELECT ur.user_id AS pid,
                 public.diseno_person_name(ur.user_id) AS nm,
                 to_jsonb(array_agg(DISTINCT ur.role_type::text ORDER BY ur.role_type::text)) AS roles
            FROM public.user_roles ur
           WHERE ur.school_id = p_school_id
             AND ur.is_active IS TRUE
             AND ur.user_id <> p_realizador_id
             AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                  'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                  'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
           GROUP BY ur.user_id) t;
  RETURN v_res;
END;
$$;

COMMENT ON FUNCTION public.diseno_contraparte_candidates(integer, integer, uuid) IS
  'Diseño 2027: for the assigning screen, the people who may be named contraparte of a person a cargo of a course or school vía of the school and year: [{"person_id", "name", "roles": [role names]}], each person with an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad, never the person a cargo. For an active equipo directivo of a switched-on school or an FNE admin; NULL for anybody else, a school that is off, or a person who is not a person a cargo of the school and year.';

REVOKE ALL ON FUNCTION public.diseno_contraparte_candidates(integer, integer, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contraparte_candidates(integer, integer, uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. The entitlement check, with two entitlements added (every earlier branch
--    as it was)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_notice_check(p_notice_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
BEGIN
  SELECT n.school_id, n.recipient_id, n.entitlement, n.entitlement_ref, n.occurrence
    INTO r
    FROM public.diseno_notice n
   WHERE n.id = p_notice_id;
  IF NOT FOUND THEN
    RETURN 'lost:no_row';
  END IF;

  IF NOT public.diseno_switch_enabled(r.school_id) THEN
    RETURN 'defer:off';
  END IF;
  IF NOT public.diseno_has_school_tie_for(r.recipient_id, r.school_id) THEN
    RETURN 'defer:no_tie';
  END IF;

  IF r.entitlement = 'school_directivo' THEN
    IF r.entitlement_ref = r.school_id::text
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = r.recipient_id
                      AND ur.school_id = r.school_id
                      AND ur.role_type = 'equipo_directivo'::public.user_role_type
                      AND ur.is_active IS TRUE) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:school_directivo';
  END IF;

  IF r.entitlement = 'informe_person' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_informe i
                 JOIN public.diseno_informe_person ip ON ip.informe_id = i.id
                WHERE i.id::text = r.entitlement_ref
                  AND i.school_id = r.school_id
                  AND i.current_version_no IS NOT NULL
                  AND ip.person_id = r.recipient_id
                  AND ip.active
                  AND public.diseno_can_read_informe_for(r.recipient_id, i.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:informe_person';
  END IF;

  IF r.entitlement = 'fne_loader' THEN
    IF r.entitlement_ref = r.school_id::text
       AND public.diseno_is_fne_loader_for(r.recipient_id, r.school_id) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:fne_loader';
  END IF;

  IF r.entitlement = 'a_cargo' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_is_a_cargo_for(r.recipient_id, d.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:a_cargo';
  END IF;

  IF r.entitlement = 'legado_reader' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_can_read_legado_for(r.recipient_id, d.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:legado_reader';
  END IF;

  -- The person a cargo or the contraparte of the assignment named by the
  -- reference: while it is active for the notice of an assignment (cp:), once
  -- it has ended for the notice of its end (cpend:).
  IF r.entitlement = 'contraparte_assignment' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_contraparte_assignment ca
                WHERE ca.id::text = r.entitlement_ref
                  AND ca.school_id = r.school_id
                  AND (ca.realizador_id = r.recipient_id OR ca.contraparte_id = r.recipient_id)
                  AND ((left(r.occurrence, 3) = 'cp:' AND ca.ended_at IS NULL)
                       OR (left(r.occurrence, 6) = 'cpend:' AND ca.ended_at IS NOT NULL))) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:contraparte_assignment';
  END IF;

  -- An active equipo directivo of the school, while the diseño named by the
  -- reference still has a person a cargo and no contraparte resolves for it.
  IF r.entitlement = 'directivo_waiting' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_a_cargo_person(d.id) IS NOT NULL
                  AND public.diseno_resolve_contraparte(d.id) IS NULL)
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = r.recipient_id
                      AND ur.school_id = r.school_id
                      AND ur.role_type = 'equipo_directivo'::public.user_role_type
                      AND ur.is_active IS TRUE) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:directivo_waiting';
  END IF;

  RETURN 'lost:unknown_kind';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_check(uuid) IS
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Knows school_directivo (an active equipo directivo of the school), informe_person (an active person of the informe named by the reference, while it has a current version and the person may read it: diseno_can_read_informe_for, so before any delivery only while leaver_reads_before_delivery is true), fne_loader (an active admin, or an assigned consultor of the school), a_cargo (the person a cargo now of the diseño named by the reference), legado_reader (reads the legado of that diseño now), contraparte_assignment (the person a cargo or the contraparte of the assignment named by the reference: while it is active for a cp: occurrence, once ended for a cpend: occurrence) and directivo_waiting (an active equipo directivo of the school, while the diseño named by the reference has a person a cargo and no contraparte resolves); an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;
