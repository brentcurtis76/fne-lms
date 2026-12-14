-- =============================================================================
-- 20261212100100_diseno_disenos.sql — Diseño 2027, release 2, part 2 of 2.
--
-- WHAT
--   The diseño of a subject (a course or a school vía) for a year, and the
--   delivery of its legado (the informe of the year before):
--   * public.diseno             ONE per subject and year, opened by the one
--                                repeatable step diseno_ensure_diseno
--   * public.diseno_delivery    the legado reached this person a cargo
--   * public.diseno_ruta_basis  the rubric version each vía of the diseño is
--                                read against, fixed when the diseño opens
--   the helpers diseno_is_a_cargo(_for), diseno_is_collaborator(_for) and
--   diseno_is_contraparte_of(_for) (both answer false until later releases),
--   diseno_can_read_legado(_for), diseno_legado_readers, the step
--   diseno_ensure_diseno, new SELECT rules on the year tables (added beside
--   the rules of release 1, which stay as they are), the readers the screens
--   call (diseno_home, diseno_home_has_anything, diseno_page,
--   diseno_legados_school, diseno_contexto_legados), and new bodies, with the
--   same signatures, of five functions created earlier by this component:
--   diseno_on_ground_change, diseno_on_informe_loaded,
--   diseno_can_read_informe_for, diseno_sweep (which also writes the notice
--   of an informe to a person who may read it now and was never told) and
--   diseno_notice_check.
--
-- EXACTLY ONCE
--   Every caller (a confirmation, a later assignment, an informe loading,
--   switching a school on, the hourly sweep) ends in diseno_ensure_diseno with
--   the same keys. It locks the subject's rows in the order the ground writers
--   use, then an advisory lock per subject; a second diseño, a second delivery
--   or a second notice cannot be written (unique keys and the ledger's key).
--   This migration writes no rows: the assignments confirmed before it are
--   caught up by the replaced sweep.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Schools: CASCADE. People: SET NULL, with a key and a name kept beside the
--   link. A diseño follows its course of the year.
--
-- RIGHTS
--   Every table: row security on, the forced-password-change guard, everything
--   revoked, then SELECT to authenticated under a rule that names who reads.
--   Every function: fixed search path, everything revoked, then only the
--   EXECUTE grants named beside it. With a school's switch off every function
--   answers nothing for it, exactly as for a school that is not the caller's.
--
-- TEST
--   supabase/tests/197-diseno-disenos.sql
--
-- Additive only: new tables, indexes, triggers on these new tables, functions,
-- rules, grants and comments. The replaced functions were created by release 1
-- and part 1 of this component; their signatures do not change.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id             integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year                  smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  subject_kind          text NOT NULL CHECK (subject_kind IN ('course', 'via')),
  course_year_id        uuid REFERENCES public.diseno_course_year(id) ON DELETE CASCADE,
  area                  text REFERENCES public.ab_via_assignment_rules(area),
  subject_label         text NOT NULL CHECK (char_length(subject_label) BETWEEN 1 AND 200),
  opened_at             timestamptz NOT NULL DEFAULT now(),
  opened_by_step        text NOT NULL CHECK (opened_by_step IN ('confirmation', 'assignment', 'informe', 'switch', 'job')),
  chosen_contraparte_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  chosen_at             timestamptz,
  CONSTRAINT diseno_one_subject CHECK (
    (subject_kind = 'course' AND course_year_id IS NOT NULL AND area IS NULL)
    OR (subject_kind = 'via' AND course_year_id IS NULL AND area IS NOT NULL)),
  CONSTRAINT diseno_course_once UNIQUE (course_year_id),
  -- One diseño per school vía and year. school_id and year are never empty;
  -- a unique key never compares empty values, so course diseños (no vía)
  -- never collide. A second vía diseño is refused with 23505.
  CONSTRAINT diseno_via_once UNIQUE (school_id, year, area)
);

CREATE INDEX diseno_school_idx ON public.diseno (school_id, year);
CREATE INDEX diseno_chosen_contraparte_idx ON public.diseno (chosen_contraparte_id);

CREATE TRIGGER diseno_identity
  BEFORE UPDATE OR DELETE ON public.diseno
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=school_id,year,subject_kind,course_year_id,area,opened_at,opened_by_step');

CREATE TABLE public.diseno_delivery (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diseno_id    uuid NOT NULL REFERENCES public.diseno(id) ON DELETE CASCADE,
  informe_id   uuid NOT NULL REFERENCES public.diseno_informe(id) ON DELETE CASCADE,
  school_id    integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  person_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  person_key   uuid NOT NULL,
  person_name  text NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT now(),
  step         text NOT NULL CHECK (step IN ('confirmation', 'assignment', 'informe', 'switch', 'job')),
  CONSTRAINT diseno_delivery_once UNIQUE (diseno_id, informe_id, person_key),
  CONSTRAINT diseno_delivery_live_link CHECK (person_id IS NULL OR person_id = person_key)
);

CREATE INDEX diseno_delivery_informe_idx ON public.diseno_delivery (informe_id);
CREATE INDEX diseno_delivery_school_idx ON public.diseno_delivery (school_id);
CREATE INDEX diseno_delivery_person_idx ON public.diseno_delivery (person_id);

CREATE TRIGGER diseno_delivery_identity
  BEFORE UPDATE OR DELETE ON public.diseno_delivery
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=diseno_id,informe_id,school_id,person_key,person_name,delivered_at,step',
    'person_id:profiles');

CREATE TABLE public.diseno_ruta_basis (
  diseno_id            uuid NOT NULL REFERENCES public.diseno(id) ON DELETE CASCADE,
  school_id            integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  area                 text NOT NULL REFERENCES public.ab_via_assignment_rules(area),
  template_snapshot_id uuid NOT NULL,
  basis                text NOT NULL CHECK (basis IN ('registro', 'published')),
  fixed_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (diseno_id, area)
);

CREATE INDEX diseno_ruta_basis_school_idx ON public.diseno_ruta_basis (school_id);

CREATE TRIGGER diseno_ruta_basis_identity
  BEFORE UPDATE OR DELETE ON public.diseno_ruta_basis
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=diseno_id,school_id,area,template_snapshot_id,basis,fixed_at');

ALTER TABLE public.diseno ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_ruta_basis ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno');
SELECT public.apply_forced_password_change_guard('public', 'diseno_delivery');
SELECT public.apply_forced_password_change_guard('public', 'diseno_ruta_basis');

REVOKE ALL ON TABLE public.diseno FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_delivery FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_ruta_basis FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.diseno IS
  'Diseño 2027: the one diseño of a subject (a course of the year, or a school vía) for one year, opened by diseno_ensure_diseno when the year is confirmed and the subject has a person a cargo. The person a cargo is not stored here: it is the active diseno_assignment of the subject. A second diseño of the same subject and year cannot exist. Read by the people who may read its legado.';
COMMENT ON COLUMN public.diseno.school_id IS 'The school. The row goes with it.';
COMMENT ON COLUMN public.diseno.year IS 'The year of the diseño (2027 or later).';
COMMENT ON COLUMN public.diseno.subject_kind IS 'course or via.';
COMMENT ON COLUMN public.diseno.course_year_id IS 'For a course: the course of the year. The row goes with it.';
COMMENT ON COLUMN public.diseno.area IS 'For a school vía: the vía.';
COMMENT ON COLUMN public.diseno.subject_label IS 'The name of the course or vía when the diseño opened (for example 5 BASICO A).';
COMMENT ON COLUMN public.diseno.opened_at IS 'When it opened.';
COMMENT ON COLUMN public.diseno.opened_by_step IS 'Which caller opened it: confirmation, assignment, informe, switch or job.';
COMMENT ON COLUMN public.diseno.chosen_contraparte_id IS 'A person chosen once for the course in a later release. Empty until then, and if that person is removed.';
COMMENT ON COLUMN public.diseno.chosen_at IS 'When that person was chosen.';

COMMENT ON TABLE public.diseno_delivery IS
  'Diseño 2027: the legado (the informe of the year before) reached this person a cargo of the diseño. One row per diseño, informe and person, written once by diseno_ensure_diseno; «Entregado a [Nombre]» reads it. Read by the people who may read the diseño''s legado.';
COMMENT ON COLUMN public.diseno_delivery.diseno_id IS 'The diseño.';
COMMENT ON COLUMN public.diseno_delivery.informe_id IS 'The informe delivered.';
COMMENT ON COLUMN public.diseno_delivery.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_delivery.person_id IS 'The live link to the person; becomes empty if the person is removed.';
COMMENT ON COLUMN public.diseno_delivery.person_key IS 'The person''s id, kept for ever, no link.';
COMMENT ON COLUMN public.diseno_delivery.person_name IS 'The person''s name at the time.';
COMMENT ON COLUMN public.diseno_delivery.delivered_at IS 'When the legado reached the person.';
COMMENT ON COLUMN public.diseno_delivery.step IS 'Which caller delivered it: confirmation, assignment, informe, switch or job.';

COMMENT ON TABLE public.diseno_ruta_basis IS
  'Diseño 2027: per vía of a diseño, the rubric version (a snapshot id, copied) it is read against, fixed once when the diseño opens: the newest completed registro of the year before for the subject, otherwise the newest snapshot of the rubric published for the course''s grade and the vía. No row when neither exists. Read by the people who may read the diseño''s legado.';
COMMENT ON COLUMN public.diseno_ruta_basis.diseno_id IS 'The diseño.';
COMMENT ON COLUMN public.diseno_ruta_basis.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_ruta_basis.area IS 'The vía.';
COMMENT ON COLUMN public.diseno_ruta_basis.template_snapshot_id IS 'The rubric snapshot (a copy, no link).';
COMMENT ON COLUMN public.diseno_ruta_basis.basis IS 'registro (from a completed registro) or published (the rubric published for the grade).';
COMMENT ON COLUMN public.diseno_ruta_basis.fixed_at IS 'When it was fixed.';

-- -----------------------------------------------------------------------------
-- 2. Internal helpers (EXECUTE: nobody)
-- -----------------------------------------------------------------------------
-- The diseño of a subject and year, if it exists.
CREATE FUNCTION public.diseno_find_diseno(p_school_id integer, p_year smallint, p_course_year_id uuid, p_area text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT d.id
    FROM public.diseno d
   WHERE (p_course_year_id IS NOT NULL AND d.course_year_id = p_course_year_id)
      OR (p_course_year_id IS NULL AND p_area IS NOT NULL
          AND d.school_id = p_school_id AND d.year = p_year AND d.area = p_area)
   LIMIT 1
$$;

COMMENT ON FUNCTION public.diseno_find_diseno(integer, smallint, uuid, text) IS
  'Diseño 2027, internal: the diseño of a subject (a course of the year, or a school vía of the school and year), or NULL. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_find_diseno(integer, smallint, uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- The informe a subject inherits, by the keys that never change: a 2027
-- course by the key of its 2026 course; a later course by its course of the
-- year before; a school vía by the school, the year before and the vía. Only
-- an informe with a current version.
CREATE FUNCTION public.diseno_inherited_informe_id(p_school_id integer, p_year smallint, p_course_year_id uuid, p_area text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT i.id
    FROM public.diseno_informe i
   WHERE i.school_id = p_school_id
     AND i.current_version_no IS NOT NULL
     AND ((p_course_year_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM public.diseno_course_year cy
                        WHERE cy.id = p_course_year_id AND cy.school_id = p_school_id
                          AND ((cy.legacy_course_key IS NOT NULL AND i.subject_kind = 'course'
                                AND i.year = cy.year - 1 AND i.legacy_course_key = cy.legacy_course_key)
                               OR (cy.previous_course_year_id IS NOT NULL
                                   AND i.course_year_id = cy.previous_course_year_id))))
          OR (p_course_year_id IS NULL AND p_area IS NOT NULL AND i.subject_kind = 'via'
              AND i.year = p_year - 1 AND i.area = p_area))
   LIMIT 1
$$;

COMMENT ON FUNCTION public.diseno_inherited_informe_id(integer, smallint, uuid, text) IS
  'Diseño 2027, internal: the informe with a current version that a subject inherits (a 2027 course: the informe of its 2026 course by the kept key, so a 2026 course deleted later still matches; a later course: the informe of its course of the year before; a school vía: the school''s informe of that vía the year before), or NULL. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_inherited_informe_id(integer, smallint, uuid, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_a_cargo_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.diseno d
      JOIN public.diseno_assignment a
        ON a.is_active AND a.school_id = d.school_id AND a.year = d.year
       AND ((d.course_year_id IS NOT NULL AND a.course_year_id = d.course_year_id)
            OR (d.area IS NOT NULL AND a.area = d.area))
     WHERE d.id = p_diseno_id
       AND a.person_id = p_person
       AND public.diseno_has_school_tie_for(p_person, d.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_a_cargo_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is the person a cargo of a diseño now (the active assignment of its subject) and still tied to its school. Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_a_cargo_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_collaborator_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT false
$$;

COMMENT ON FUNCTION public.diseno_is_collaborator_for(uuid, uuid) IS
  'Diseño 2027, internal hook: whether a given person is a collaborator of a diseño. Always false in this release; a later release gives it a body with the same signature. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_collaborator_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_is_contraparte_of_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT false
$$;

COMMENT ON FUNCTION public.diseno_is_contraparte_of_for(uuid, uuid) IS
  'Diseño 2027, internal hook: whether a given person is a contraparte of a diseño (for reading its legado). Always false in this release; later releases give it a body with the same signature. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_contraparte_of_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_can_read_legado_for(p_person uuid, p_diseno_id uuid)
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
       AND (public.diseno_is_overseer_for(p_person, d.school_id)
            OR public.diseno_is_a_cargo_for(p_person, d.id)
            OR public.diseno_is_collaborator_for(p_person, d.id)
            OR public.diseno_is_contraparte_of_for(p_person, d.id)))
$$;

COMMENT ON FUNCTION public.diseno_can_read_legado_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may read a diseño and its legado now: its school is switched on AND (the person oversees the school, is its person a cargo, a collaborator or a contraparte of it). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_read_legado_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Who reads a diseño's legado, for the notice of a new version (event 3): the
-- person a cargo (a_cargo), then the overseers of the school (legado_reader).
-- Later releases add the contraparte and the collaborators.
CREATE FUNCTION public.diseno_legado_readers(p_diseno_id uuid)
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
  )
  SELECT c.pid, 'a_cargo'::text FROM cargo c
  UNION ALL
  SELECT o.pid, 'legado_reader'::text FROM overseer o
   WHERE o.pid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cargo c WHERE c.pid = o.pid)
$$;

COMMENT ON FUNCTION public.diseno_legado_readers(uuid) IS
  'Diseño 2027, internal: the people who read a diseño''s legado, with the entitlement their notice carries: its person a cargo (a_cargo); every active admin, active equipo directivo of the school and assigned consultor of the school (legado_reader). Later releases add the contraparte and the collaborators. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_legado_readers(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Caller forms (EXECUTE: authenticated; each answers only about the caller)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_is_a_cargo(p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_is_a_cargo_for(auth.uid(), p_diseno_id)
     AND EXISTS (SELECT 1 FROM public.diseno d WHERE d.id = p_diseno_id AND public.diseno_switch_enabled(d.school_id))
$$;

COMMENT ON FUNCTION public.diseno_is_a_cargo(uuid) IS
  'Diseño 2027: whether the caller is the person a cargo of a diseño of a switched-on school now. False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_is_a_cargo(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_a_cargo(uuid) TO authenticated;

CREATE FUNCTION public.diseno_is_collaborator(p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_is_collaborator_for(auth.uid(), p_diseno_id)
$$;

COMMENT ON FUNCTION public.diseno_is_collaborator(uuid) IS
  'Diseño 2027: whether the caller is a collaborator of a diseño. Always false in this release.';

REVOKE ALL ON FUNCTION public.diseno_is_collaborator(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_collaborator(uuid) TO authenticated;

CREATE FUNCTION public.diseno_is_contraparte_of(p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_is_contraparte_of_for(auth.uid(), p_diseno_id)
$$;

COMMENT ON FUNCTION public.diseno_is_contraparte_of(uuid) IS
  'Diseño 2027: whether the caller is a contraparte of a diseño. Always false in this release.';

REVOKE ALL ON FUNCTION public.diseno_is_contraparte_of(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_contraparte_of(uuid) TO authenticated;

CREATE FUNCTION public.diseno_can_read_legado(p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_can_read_legado_for(auth.uid(), p_diseno_id)
$$;

COMMENT ON FUNCTION public.diseno_can_read_legado(uuid) IS
  'Diseño 2027: whether the caller may read a diseño and its legado now. False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_can_read_legado(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_read_legado(uuid) TO authenticated;

-- Row-rule helpers for the year tables.
CREATE FUNCTION public.diseno_reads_course_year(p_course_year_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.diseno d
                  WHERE d.course_year_id = p_course_year_id
                    AND public.diseno_can_read_legado_for(auth.uid(), d.id))
$$;

COMMENT ON FUNCTION public.diseno_reads_course_year(uuid) IS
  'Diseño 2027: whether the caller may read a course of the year because it reads the legado of that course''s diseño (used by a row rule).';

REVOKE ALL ON FUNCTION public.diseno_reads_course_year(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_reads_course_year(uuid) TO authenticated;

CREATE FUNCTION public.diseno_reads_assignment(p_assignment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.diseno_assignment a
      JOIN public.diseno d
        ON d.school_id = a.school_id AND d.year = a.year
       AND ((a.course_year_id IS NOT NULL AND d.course_year_id = a.course_year_id)
            OR (a.area IS NOT NULL AND d.area = a.area))
     WHERE a.id = p_assignment_id
       AND a.is_active
       AND public.diseno_can_read_legado_for(auth.uid(), d.id))
$$;

COMMENT ON FUNCTION public.diseno_reads_assignment(uuid) IS
  'Diseño 2027: whether the caller may read an assignment because it is the active assignment of a diseño whose legado the caller reads (used by a row rule).';

REVOKE ALL ON FUNCTION public.diseno_reads_assignment(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_reads_assignment(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Row rules and grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.diseno TO authenticated;
GRANT SELECT ON TABLE public.diseno_delivery TO authenticated;
GRANT SELECT ON TABLE public.diseno_ruta_basis TO authenticated;

CREATE POLICY diseno_read ON public.diseno
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_legado(id));
CREATE POLICY diseno_delivery_read ON public.diseno_delivery
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_legado(diseno_id));
CREATE POLICY diseno_ruta_basis_read ON public.diseno_ruta_basis
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_legado(diseno_id));

-- Added beside the rules of release 1 (which stay): a course of the year and
-- the active assignment of a diseño whose legado the caller reads; and the
-- caller's own assignments in a switched-on school of theirs.
CREATE POLICY diseno_course_year_legado_read ON public.diseno_course_year
  FOR SELECT TO authenticated
  USING (public.diseno_reads_course_year(id));
CREATE POLICY diseno_assignment_legado_read ON public.diseno_assignment
  FOR SELECT TO authenticated
  USING (public.diseno_reads_assignment(id));
CREATE POLICY diseno_assignment_own_read ON public.diseno_assignment
  FOR SELECT TO authenticated
  USING (person_id = auth.uid() AND public.diseno_school_is_on(school_id));

-- -----------------------------------------------------------------------------
-- 5. The one repeatable step (EXECUTE: nobody; called by the hooks and the sweep)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_ensure_diseno(
  p_school_id      integer,
  p_year           smallint,
  p_course_year_id uuid,
  p_area           text,
  p_step           text
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sy_id       uuid;
  v_sy_status   text;
  v_cy_sy       uuid;
  v_cy_disp     text;
  v_cy_name     text;
  v_cy_grade    integer;
  v_cy_legacy   uuid;
  v_asg_id      uuid;
  v_person      uuid;
  v_diseno      uuid;
  v_label       text;
  v_informe     uuid;
  v_inf_label   text;
  v_inf_year    smallint;
  v_delivery    uuid;
  v_school_name text;
  v_person_name text;
  v_from        jsonb;
  v_pid         uuid;
BEGIN
  IF p_school_id IS NULL OR p_year IS NULL OR num_nonnulls(p_course_year_id, p_area) <> 1
     OR p_step IS NULL OR p_step NOT IN ('confirmation', 'assignment', 'informe', 'switch', 'job') THEN
    RETURN NULL;
  END IF;

  -- 1. Locks, in the ground writers' order: the school year, the course, the
  --    active assignment; then one advisory lock per subject.
  SELECT sy.id, sy.status INTO v_sy_id, v_sy_status
    FROM public.diseno_school_year sy
   WHERE sy.school_id = p_school_id AND sy.year = p_year
   FOR SHARE;
  IF v_sy_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_course_year_id IS NOT NULL THEN
    SELECT cy.school_year_id, cy.disposition, cy.course_name, cy.grade_id, cy.legacy_course_key
      INTO v_cy_sy, v_cy_disp, v_cy_name, v_cy_grade, v_cy_legacy
      FROM public.diseno_course_year cy
     WHERE cy.id = p_course_year_id
     FOR SHARE;
    IF v_cy_sy IS DISTINCT FROM v_sy_id THEN
      RETURN NULL;
    END IF;
    SELECT a.id, a.person_id INTO v_asg_id, v_person
      FROM public.diseno_assignment a
     WHERE a.course_year_id = p_course_year_id AND a.is_active
     FOR SHARE;
  ELSE
    SELECT a.id, a.person_id INTO v_asg_id, v_person
      FROM public.diseno_assignment a
     WHERE a.school_year_id = v_sy_id AND a.area = p_area AND a.is_active
     FOR SHARE;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('diseno_ensure'),
                                hashtext(COALESCE(p_course_year_id::text, p_school_id::text || ':' || p_area)));

  -- 2. Guards, read after the locks; otherwise nothing is written.
  IF NOT public.diseno_switch_enabled(p_school_id)
     OR v_sy_status IS DISTINCT FROM 'confirmed'
     OR (p_course_year_id IS NOT NULL AND v_cy_disp IS DISTINCT FROM 'continues' AND v_cy_disp IS DISTINCT FROM 'opens')
     OR (p_course_year_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.ab_via_assignment_rules r
                                                   WHERE r.area = p_area AND r.target = 'school_responsible'))
     OR v_asg_id IS NULL OR v_person IS NULL
     OR NOT public.diseno_has_school_tie_for(v_person, p_school_id) THEN
    RETURN NULL;
  END IF;

  -- 3. The diseño, once; at its opening the basis of its ruta is fixed.
  v_label := CASE WHEN p_course_year_id IS NOT NULL THEN v_cy_name ELSE public.diseno_area_label(p_area) END;
  INSERT INTO public.diseno (school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step)
  VALUES (p_school_id, p_year, CASE WHEN p_course_year_id IS NOT NULL THEN 'course' ELSE 'via' END,
          p_course_year_id, p_area, v_label, p_step)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_diseno;

  IF v_diseno IS NOT NULL THEN
    INSERT INTO public.diseno_ruta_basis (diseno_id, school_id, area, template_snapshot_id, basis)
    SELECT v_diseno, p_school_id, x.area, COALESCE(x.reg, x.pub),
           CASE WHEN x.reg IS NOT NULL THEN 'registro' ELSE 'published' END
      FROM (
        SELECT r.area,
               (SELECT i.template_snapshot_id
                  FROM public.assessment_instances i
                  JOIN public.assessment_template_snapshots s ON s.id = i.template_snapshot_id
                  JOIN public.assessment_templates t ON t.id = s.template_id
                 WHERE i.status = 'completed'
                   AND i.cancelled_at IS NULL
                   AND i.school_id = p_school_id
                   AND t.area = r.area
                   AND i.assigned_at IS NOT NULL
                   AND extract(year FROM (i.assigned_at AT TIME ZONE 'America/Santiago')) = p_year - 1
                   AND ((p_course_year_id IS NOT NULL AND v_cy_legacy IS NOT NULL
                         AND i.course_structure_id = v_cy_legacy)
                        OR (p_course_year_id IS NULL
                            AND EXISTS (SELECT 1 FROM public.school_via_instance_links l
                                         WHERE l.instance_id = i.id AND l.school_id = p_school_id
                                           AND l.area = r.area)))
                 ORDER BY i.completed_at DESC NULLS LAST, i.id DESC
                 LIMIT 1) AS reg,
               (SELECT s.id
                  FROM public.assessment_template_snapshots s
                  JOIN public.assessment_templates t ON t.id = s.template_id
                 WHERE t.status = 'published'
                   AND t.is_archived IS NOT TRUE
                   AND t.area = r.area
                   AND t.grade_id IS NOT DISTINCT FROM (CASE WHEN p_course_year_id IS NOT NULL THEN v_cy_grade END)
                 ORDER BY s.created_at DESC NULLS LAST, s.id DESC
                 LIMIT 1) AS pub
          FROM public.ab_via_assignment_rules r
         WHERE (p_course_year_id IS NOT NULL AND r.target = 'course_docente')
            OR (p_course_year_id IS NULL AND r.area = p_area)) x
     WHERE COALESCE(x.reg, x.pub) IS NOT NULL;
  ELSE
    v_diseno := public.diseno_find_diseno(p_school_id, p_year, p_course_year_id, p_area);
    IF v_diseno IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  -- 4. The inherited informe, by the keys that never change.
  v_informe := public.diseno_inherited_informe_id(p_school_id, p_year, p_course_year_id, p_area);
  SELECT left(s.name, 200) INTO v_school_name FROM public.schools s WHERE s.id = p_school_id;
  v_person_name := public.diseno_person_name(v_person);

  IF v_informe IS NOT NULL THEN
    -- 5. The delivery, once per diseño, informe and person; event 1 only when
    --    this call wrote it.
    INSERT INTO public.diseno_delivery (diseno_id, informe_id, school_id, person_id, person_key, person_name, step)
    VALUES (v_diseno, v_informe, p_school_id, v_person, v_person, v_person_name, p_step)
    ON CONFLICT (diseno_id, informe_id, person_key) DO NOTHING
    RETURNING id INTO v_delivery;

    IF v_delivery IS NOT NULL THEN
      SELECT i.subject_label, i.year INTO v_inf_label, v_inf_year FROM public.diseno_informe i WHERE i.id = v_informe;
      SELECT COALESCE(jsonb_agg(t.person_name ORDER BY t.person_name), '[]'::jsonb) INTO v_from
        FROM (SELECT ip.person_name FROM public.diseno_informe_person ip
               WHERE ip.informe_id = v_informe AND ip.active AND ip.person_key <> v_person
               ORDER BY ip.person_name LIMIT 10) t;

      PERFORM public.diseno_notice_enqueue(
        p_school_id, 1::smallint, 'diseno_legado_entregado', 'delivery:' || v_delivery::text, v_person, 'notice_email',
        'a_cargo', v_diseno::text,
        jsonb_build_object('subject_label', v_label, 'year', p_year, 'school_name', v_school_name,
                           'informe_subject_label', v_inf_label, 'informe_year', v_inf_year, 'from_names', v_from,
                           'path', '/diseno/' || v_diseno::text),
        false);
      FOR v_pid IN
        SELECT ip.person_id FROM public.diseno_informe_person ip
         WHERE ip.informe_id = v_informe AND ip.active AND ip.person_id IS NOT NULL AND ip.person_id <> v_person
         ORDER BY ip.person_id
      LOOP
        PERFORM public.diseno_notice_enqueue(
          p_school_id, 1::smallint, 'diseno_legado_entregado', 'delivery:' || v_delivery::text, v_pid, 'notice_email',
          'informe_person', v_informe::text,
          jsonb_build_object('subject_label', v_inf_label, 'year', v_inf_year, 'school_name', v_school_name,
                             'to_name', v_person_name, 'diseno_subject_label', v_label, 'diseno_year', p_year,
                             'path', '/diseno'),
          false);
      END LOOP;
    END IF;
  ELSE
    -- 6. No legado yet: event 2 to the person a cargo (once per person) and to
    --    those who may load it (once per diseño).
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 2::smallint, 'diseno_sin_legado', 'nolegado:' || v_diseno::text || ':' || v_person::text, v_person,
      'notice_email', 'a_cargo', v_diseno::text,
      jsonb_build_object('subject_label', v_label, 'year', p_year, 'school_name', v_school_name,
                         'path', '/diseno/' || v_diseno::text),
      false);
    FOR v_pid IN
      SELECT x.pid FROM (
        SELECT ur.user_id AS pid FROM public.user_roles ur
         WHERE ur.role_type = 'admin'::public.user_role_type AND ur.is_active IS TRUE
        UNION
        SELECT ca.consultant_id FROM public.consultant_assignments ca
         WHERE ca.school_id = p_school_id AND ca.is_active IS TRUE AND (ca.ends_at IS NULL OR ca.ends_at > now())
           AND EXISTS (SELECT 1 FROM public.user_roles ur
                        WHERE ur.user_id = ca.consultant_id
                          AND ur.role_type = 'consultor'::public.user_role_type AND ur.is_active IS TRUE)) x
       WHERE x.pid IS NOT NULL
       ORDER BY x.pid
    LOOP
      PERFORM public.diseno_notice_enqueue(
        p_school_id, 2::smallint, 'diseno_sin_legado', 'nolegado:' || v_diseno::text, v_pid, 'notice',
        'fne_loader', p_school_id::text,
        jsonb_build_object('subject_label', v_label, 'year', p_year, 'school_name', v_school_name,
                           'a_cargo_name', v_person_name, 'path', '/diseno/legados'),
        false);
    END LOOP;
  END IF;

  RETURN v_diseno;
END;
$$;

COMMENT ON FUNCTION public.diseno_ensure_diseno(integer, smallint, uuid, text, text) IS
  'Diseño 2027, internal: the one repeatable step. For a subject of a confirmed year of a switched-on school with a person a cargo still tied to the school (else NULL, nothing written): opens its diseño once (fixing its ruta basis), and if the subject inherits an informe with a current version delivers it once to the person a cargo (event 1 to them and to the informe''s other people), else event 2 (to the person a cargo once, and to every admin and assigned consultor once per diseño). Returns the diseño id. Every caller ends here with the same keys; running it again writes nothing new. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_ensure_diseno(integer, smallint, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. New bodies of five functions (same signatures)
-- -----------------------------------------------------------------------------
-- An informe: also read by whoever reads the legado of a diseño it was
-- delivered to. Whether its own people read it before the first delivery is
-- the setting leaver_reads_before_delivery (a missing row counts as false).
CREATE OR REPLACE FUNCTION public.diseno_can_read_informe_for(p_person uuid, p_informe_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.diseno_informe i
     WHERE i.id = p_informe_id
       AND public.diseno_switch_enabled(i.school_id)
       AND (public.diseno_is_overseer_for(p_person, i.school_id)
            OR (public.diseno_has_school_tie_for(p_person, i.school_id)
                AND EXISTS (SELECT 1 FROM public.diseno_informe_person ip
                             WHERE ip.informe_id = i.id AND ip.person_id = p_person AND ip.active)
                AND (COALESCE((SELECT s.value = 'true'::jsonb FROM public.diseno_setting s
                                WHERE s.key = 'leaver_reads_before_delivery'), false)
                     OR EXISTS (SELECT 1 FROM public.diseno_delivery dl WHERE dl.informe_id = i.id)))
            OR EXISTS (SELECT 1 FROM public.diseno_delivery dl
                        WHERE dl.informe_id = i.id AND public.diseno_can_read_legado_for(p_person, dl.diseno_id))))
$$;

COMMENT ON FUNCTION public.diseno_can_read_informe_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may read an informe now: its school is switched on AND (the person oversees the school; or is an active person of the informe with a tie to the school, before any delivery only while the setting leaver_reads_before_delivery is true; or reads the legado of a diseño the informe was delivered to). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_read_informe_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The ground hook: a confirmation (no subject) runs the step for every active
-- assignment of the school year; a switching on (no year) for those of the
-- design year; an assignment for its subject.
CREATE OR REPLACE FUNCTION public.diseno_on_ground_change(
  p_school_id      integer,
  p_year           smallint,
  p_course_year_id uuid,
  p_area           text,
  p_step           text
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_year smallint := COALESCE(p_year, public.diseno_design_year());
  r      record;
BEGIN
  IF p_school_id IS NULL THEN
    RETURN;
  END IF;
  IF p_course_year_id IS NOT NULL OR p_area IS NOT NULL THEN
    PERFORM public.diseno_ensure_diseno(p_school_id, v_year, p_course_year_id, p_area, p_step);
    RETURN;
  END IF;
  FOR r IN
    SELECT a.course_year_id, a.area
      FROM public.diseno_assignment a
      JOIN public.diseno_school_year sy ON sy.id = a.school_year_id
     WHERE sy.school_id = p_school_id AND sy.year = v_year AND a.is_active
     ORDER BY a.id
  LOOP
    PERFORM public.diseno_ensure_diseno(p_school_id, v_year, r.course_year_id, r.area, p_step);
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_ground_change(integer, smallint, uuid, text, text) IS
  'Diseño 2027, internal hook: called after a switching on (no year: the design year), a confirmation of the year (no subject: every active assignment of the year) and an assignment in a confirmed year (its subject). Runs diseno_ensure_diseno for each, which decides on what it reads after its locks.';

REVOKE ALL ON FUNCTION public.diseno_on_ground_change(integer, smallint, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- After a loading: from version 2 on, event 3 to the legado readers of every
-- diseño that already received this informe; then the step for every subject
-- of the next year that inherits it.
CREATE OR REPLACE FUNCTION public.diseno_on_informe_loaded(p_informe_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_school      integer;
  v_year        smallint;
  v_kind        text;
  v_key         uuid;
  v_cy          uuid;
  v_area        text;
  v_no          integer;
  v_label       text;
  v_school_name text;
  d             record;
  r             record;
BEGIN
  SELECT i.school_id, i.year, i.subject_kind, i.legacy_course_key, i.course_year_id, i.area, i.current_version_no,
         i.subject_label
    INTO v_school, v_year, v_kind, v_key, v_cy, v_area, v_no, v_label
    FROM public.diseno_informe i
   WHERE i.id = p_informe_id;
  IF v_school IS NULL OR v_no IS NULL OR NOT public.diseno_switch_enabled(v_school) THEN
    RETURN;
  END IF;
  SELECT left(s.name, 200) INTO v_school_name FROM public.schools s WHERE s.id = v_school;

  IF v_no >= 2 THEN
    FOR d IN
      SELECT DISTINCT dl.diseno_id, x.subject_label
        FROM public.diseno_delivery dl
        JOIN public.diseno x ON x.id = dl.diseno_id
       WHERE dl.informe_id = p_informe_id
       ORDER BY dl.diseno_id
    LOOP
      FOR r IN
        SELECT lr.person_id, lr.entitlement FROM public.diseno_legado_readers(d.diseno_id) lr ORDER BY lr.person_id
      LOOP
        PERFORM public.diseno_notice_enqueue(
          v_school, 3::smallint, 'diseno_informe_version', 'informe:' || p_informe_id::text || ':v' || v_no::text,
          r.person_id, CASE WHEN r.entitlement = 'a_cargo' THEN 'notice_email' ELSE 'notice' END,
          r.entitlement, d.diseno_id::text,
          jsonb_build_object('subject_label', d.subject_label, 'informe_subject_label', v_label, 'year', v_year,
                             'version_no', v_no, 'school_name', v_school_name,
                             'path', '/diseno/' || d.diseno_id::text),
          false);
      END LOOP;
    END LOOP;
  END IF;

  FOR r IN
    SELECT cy.year, cy.id AS course_year_id, NULL::text AS area
      FROM public.diseno_course_year cy
     WHERE cy.school_id = v_school
       AND ((v_kind = 'course' AND v_key IS NOT NULL AND cy.year = v_year + 1 AND cy.legacy_course_key = v_key)
            OR (v_kind = 'course' AND v_cy IS NOT NULL AND cy.previous_course_year_id = v_cy))
    UNION ALL
    SELECT sy.year, NULL::uuid, v_area
      FROM public.diseno_school_year sy
     WHERE v_kind = 'via' AND sy.school_id = v_school AND sy.year = v_year + 1
  LOOP
    PERFORM public.diseno_ensure_diseno(v_school, r.year, r.course_year_id, r.area, 'informe');
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_informe_loaded(uuid) IS
  'Diseño 2027, internal hook: called by diseno_informe_load after a version is loaded. From version 2 on, event 3 to the legado readers of every diseño the informe was already delivered to (its person a cargo by notice and email, the others by notice); then diseno_ensure_diseno for every subject of the next year that inherits the informe.';

REVOKE ALL ON FUNCTION public.diseno_on_informe_loaded(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The hourly catch-up, in two steps, each taking at most p_limit units.
-- 1. Effective assignments of switched-on schools whose subject has no
--    diseño, or whose diseño has not delivered the inherited current informe
--    to the person a cargo now. The selection repeats the step's guards, so a
--    unit it returns is done by the step and not returned again. These are
--    the units counted in the answer.
-- 2. Event 24 for an active person of an informe with a current version who
--    may read it now and has no event 24 row for it (for example a person
--    who became able to read it when leaver_reads_before_delivery turned
--    true, with no new loading and no delivery). The same row the loading
--    writes, with the label kept at the informe's first loading, never
--    reactivated, so a person is told once per informe. Nobody acts here,
--    so the ledger leaves out nobody as the actor: a person who loaded a
--    version and was not told at that loading is told here too, once able
--    to read it. Each selected row is tried once per call; these rows are
--    not counted, and what a call leaves is taken by a later one.
CREATE OR REPLACE FUNCTION public.diseno_sweep(p_limit integer)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r      record;
  v_done integer := 0;
  v_max  integer := GREATEST(LEAST(COALESCE(p_limit, 0), 500), 0);
BEGIN
  FOR r IN
    SELECT a.school_id, a.year, a.course_year_id, a.area
      FROM public.diseno_assignment a
      JOIN public.diseno_school_year sy ON sy.id = a.school_year_id
      LEFT JOIN public.diseno_course_year cy ON cy.id = a.course_year_id
     WHERE a.is_active
       AND a.person_id IS NOT NULL
       AND sy.status = 'confirmed'
       AND public.diseno_switch_enabled(a.school_id)
       AND (a.course_year_id IS NULL OR cy.disposition IN ('continues', 'opens'))
       AND (a.area IS NULL OR EXISTS (SELECT 1 FROM public.ab_via_assignment_rules vr
                                       WHERE vr.area = a.area AND vr.target = 'school_responsible'))
       AND public.diseno_has_school_tie_for(a.person_id, a.school_id)
       AND (public.diseno_find_diseno(a.school_id, a.year, a.course_year_id, a.area) IS NULL
            OR (public.diseno_inherited_informe_id(a.school_id, a.year, a.course_year_id, a.area) IS NOT NULL
                AND NOT EXISTS (
                  SELECT 1 FROM public.diseno_delivery dl
                   WHERE dl.diseno_id = public.diseno_find_diseno(a.school_id, a.year, a.course_year_id, a.area)
                     AND dl.informe_id = public.diseno_inherited_informe_id(a.school_id, a.year, a.course_year_id, a.area)
                     AND dl.person_key = a.person_id)))
     ORDER BY a.school_id, a.id
     LIMIT v_max
  LOOP
    IF public.diseno_ensure_diseno(r.school_id, r.year, r.course_year_id, r.area, 'job') IS NOT NULL THEN
      v_done := v_done + 1;
    END IF;
  END LOOP;

  FOR r IN
    SELECT i.id AS informe_id, i.school_id, i.subject_label, i.year, ip.person_id,
           (SELECT left(s.name, 200) FROM public.schools s WHERE s.id = i.school_id) AS school_name
      FROM public.diseno_informe_person ip
      JOIN public.diseno_informe i ON i.id = ip.informe_id
     WHERE ip.active
       AND ip.person_id IS NOT NULL
       AND i.current_version_no IS NOT NULL
       AND public.diseno_switch_enabled(i.school_id)
       AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                        WHERE n.event_type = 'diseno_informe_disponible'
                          AND n.occurrence = 'informe:' || i.id::text
                          AND n.recipient_id = ip.person_id)
       AND public.diseno_can_read_informe_for(ip.person_id, i.id)
     ORDER BY i.school_id, i.id, ip.person_id
     LIMIT v_max
  LOOP
    PERFORM public.diseno_notice_enqueue(
      r.school_id, 24::smallint, 'diseno_informe_disponible', 'informe:' || r.informe_id::text, r.person_id,
      'notice_email', 'informe_person', r.informe_id::text,
      jsonb_build_object('subject_label', r.subject_label, 'year', r.year, 'school_name', r.school_name,
                         'path', '/diseno'),
      false);
  END LOOP;

  RETURN v_done;
END;
$$;

COMMENT ON FUNCTION public.diseno_sweep(integer) IS
  'Diseño 2027: the hourly catch-up step (service role only). Takes at most p_limit (up to 500) effective assignments of switched-on schools whose subject has no diseño yet, or whose diseño has not delivered the inherited current informe to the person a cargo now (so a change of person inside the year is caught too), runs diseno_ensure_diseno for each and returns how many it did. Called until it returns 0; an interrupted batch is continued by the next call. This is how the assignments confirmed before this release get their diseño and their one notice. Then, separately and also at most p_limit, it writes event 24 (the row the loading writes: notice_email, informe_person, the informe as reference, never reactivated) for each active person of an informe with a current version, in a switched-on school, who may read it now (diseno_can_read_informe_for) and has no event 24 row for that informe, whether or not that person loaded a version of it, with the label kept at the informe''s first loading; these rows are not counted in the answer (a call that returns 0 may leave some for later calls), and a row that cannot be written is not tried again within the call.';

REVOKE ALL ON FUNCTION public.diseno_sweep(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sweep(integer) TO service_role;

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
  SELECT n.school_id, n.recipient_id, n.entitlement, n.entitlement_ref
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

  RETURN 'lost:unknown_kind';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_check(uuid) IS
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Knows school_directivo (an active equipo directivo of the school), informe_person (an active person of the informe named by the reference, while it has a current version and the person may read it: diseno_can_read_informe_for, so before any delivery only while leaver_reads_before_delivery is true), fne_loader (an active admin, or an assigned consultor of the school), a_cargo (the person a cargo now of the diseño named by the reference) and legado_reader (reads the legado of that diseño now); an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. What the screens read (EXECUTE: authenticated; only what the caller may
--    read now; no level, score, registro content, informe text, upload id or
--    storage name in any answer)
-- -----------------------------------------------------------------------------
-- The home «Diseño 2027»: «Mis cursos» and «Mi informe 2026».
CREATE FUNCTION public.diseno_home()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
$$;

COMMENT ON FUNCTION public.diseno_home() IS
  'Diseño 2027: the caller''s home. {"mis_cursos": [{"diseno_id", "school_id", "school_name", "year", "subject_kind", "subject_label", "legado_entregado"}], "mi_informe": [{"informe_id", "version_id", "school_id", "school_name", "subject_label", "year", "title", "authors": [names], "written_on"}]}: the diseños of which the caller is the person a cargo now, and the informes of which the caller is a person and whose current version they may read; only switched-on schools tied to the caller. Empty lists for anybody else.';

REVOKE ALL ON FUNCTION public.diseno_home() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_home() TO authenticated;

CREATE FUNCTION public.diseno_home_has_anything()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
$$;

COMMENT ON FUNCTION public.diseno_home_has_anything() IS
  'Diseño 2027: whether the caller''s home «Diseño 2027» has anything (a diseño a cargo, or an informe of theirs they may read), for the menu entry. One cheap call; false for anybody else.';

REVOKE ALL ON FUNCTION public.diseno_home_has_anything() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_home_has_anything() TO authenticated;

-- One diseño page with its legado.
CREATE FUNCTION public.diseno_page(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid       uuid := auth.uid();
  v_school    integer;
  v_year      smallint;
  v_kind      text;
  v_cy        uuid;
  v_area      text;
  v_label     text;
  v_school_nm text;
  v_cargo_key uuid;
  v_cargo_nm  text;
  v_informe   uuid;
  v_legado    jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL OR NOT public.diseno_can_read_legado_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id, d.year, d.subject_kind, d.course_year_id, d.area, d.subject_label
    INTO v_school, v_year, v_kind, v_cy, v_area, v_label
    FROM public.diseno d WHERE d.id = p_diseno_id;
  SELECT left(s.name, 200) INTO v_school_nm FROM public.schools s WHERE s.id = v_school;
  SELECT a.person_key, a.person_name INTO v_cargo_key, v_cargo_nm
    FROM public.diseno_assignment a
   WHERE a.is_active AND a.school_id = v_school AND a.year = v_year
     AND ((v_cy IS NOT NULL AND a.course_year_id = v_cy) OR (v_area IS NOT NULL AND a.area = v_area));

  v_informe := public.diseno_inherited_informe_id(v_school, v_year, v_cy, v_area);
  IF v_informe IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.diseno_delivery dl WHERE dl.diseno_id = p_diseno_id AND dl.informe_id = v_informe) THEN
    SELECT jsonb_build_object(
             'informe_id', i.id,
             'informe_year', i.year,
             'informe_subject_label', i.subject_label,
             'version_id', v.id,
             'version_no', v.version_no,
             'title', v.title,
             'authors', COALESCE((SELECT jsonb_agg(au.author_name ORDER BY au.author_order)
                                    FROM public.diseno_informe_version_author au WHERE au.version_id = v.id), '[]'::jsonb),
             'written_on', v.written_on,
             'covers_whole_course', v.covers_whole_course,
             'vias', to_jsonb(v.vias),
             'via_labels', COALESCE((SELECT jsonb_agg(public.diseno_area_label(x) ORDER BY x) FROM unnest(v.vias) x),
                                    '[]'::jsonb),
             'informe_persons', COALESCE((SELECT jsonb_agg(ip.person_name ORDER BY ip.person_name)
                                            FROM public.diseno_informe_person ip
                                           WHERE ip.informe_id = i.id AND ip.active
                                             AND ip.person_key IS DISTINCT FROM v_cargo_key), '[]'::jsonb),
             'delivered_at', (SELECT min(dl.delivered_at) FROM public.diseno_delivery dl
                               WHERE dl.diseno_id = p_diseno_id AND dl.informe_id = i.id))
      INTO v_legado
      FROM public.diseno_informe i
      JOIN public.diseno_informe_version v ON v.informe_id = i.id AND v.version_no = i.current_version_no
     WHERE i.id = v_informe;
  END IF;

  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'school_id', v_school,
    'school_name', v_school_nm,
    'year', v_year,
    'subject_kind', v_kind,
    'subject_label', v_label,
    'area', v_area,
    'a_cargo_name', v_cargo_nm,
    'legado', v_legado);
END;
$$;

COMMENT ON FUNCTION public.diseno_page(uuid) IS
  'Diseño 2027: one diseño page for a person who may read its legado: {"diseno_id", "school_id", "school_name", "year", "subject_kind", "subject_label", "area", "a_cargo_name", "legado"}, where legado is null («Este curso aún no tiene legado») or {"informe_id", "informe_year", "informe_subject_label", "version_id", "version_no", "title", "authors", "written_on", "covers_whole_course", "vias", "via_labels", "informe_persons" (for «Lo deja», without the person a cargo), "delivered_at"}. NULL for anybody else, and the same NULL for a diseño that does not exist or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_page(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_page(uuid) TO authenticated;

-- «Legados» of one school, for those who load.
CREATE FUNCTION public.diseno_legados_school(p_school_id integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_admin boolean;
  v_year  smallint := public.diseno_design_year() - 1;
  v_res   jsonb;
BEGIN
  IF v_uid IS NULL OR p_school_id IS NULL OR NOT public.diseno_switch_enabled(p_school_id)
     OR NOT public.diseno_is_fne_loader_for(v_uid, p_school_id) THEN
    RETURN NULL;
  END IF;
  v_admin := public.diseno_is_fne_admin_for(v_uid);

  WITH subj AS (
    SELECT 'course'::text AS kind, k.key AS legacy_course_key, NULL::uuid AS course_year_id, NULL::text AS area,
           true AS loadable
      FROM (SELECT c.id AS key FROM public.school_course_structure c WHERE c.school_id = p_school_id
            UNION
            SELECT cy.legacy_course_key FROM public.diseno_course_year cy
             WHERE cy.school_id = p_school_id AND cy.legacy_course_key IS NOT NULL
            UNION
            SELECT i.legacy_course_key FROM public.diseno_informe i
             WHERE i.school_id = p_school_id AND i.year = v_year AND i.legacy_course_key IS NOT NULL) k
    UNION ALL
    SELECT 'via', NULL, NULL, r.area, true
      FROM public.ab_via_assignment_rules r WHERE r.target = 'school_responsible'
    UNION ALL
    SELECT 'course', NULL, cy.id, NULL, false
      FROM public.diseno_course_year cy
     WHERE cy.school_id = p_school_id AND cy.year = public.diseno_design_year() AND cy.disposition = 'opens'
  ), subj2 AS (
    SELECT s.*,
           COALESCE(CASE WHEN s.legacy_course_key IS NOT NULL
                         THEN public.diseno_informe_subject_label(p_school_id, 'course', s.legacy_course_key, NULL, v_year)
                         WHEN s.area IS NOT NULL THEN public.diseno_area_label(s.area)
                         ELSE (SELECT cy.course_name FROM public.diseno_course_year cy WHERE cy.id = s.course_year_id) END,
                    '-') AS label,
           (SELECT i.id FROM public.diseno_informe i
             WHERE i.school_id = p_school_id AND i.year = v_year
               AND ((s.legacy_course_key IS NOT NULL AND i.legacy_course_key = s.legacy_course_key)
                    OR (s.area IS NOT NULL AND i.subject_kind = 'via' AND i.area = s.area))
             LIMIT 1) AS informe_id
      FROM subj s
  )
  SELECT jsonb_build_object(
           'school_id', p_school_id,
           'year', v_year,
           'subjects', COALESCE(jsonb_agg(jsonb_build_object(
             'subject_kind', s.kind,
             'legacy_course_key', s.legacy_course_key,
             'course_year_id', s.course_year_id,
             'area', s.area,
             'subject_label', s.label,
             'loadable', s.loadable,
             'informe_id', s.informe_id,
             'state', CASE WHEN v.id IS NULL THEN 'sin_legado'
                           WHEN EXISTS (SELECT 1 FROM public.diseno_delivery dl WHERE dl.informe_id = s.informe_id)
                             THEN 'entregado'
                           ELSE 'cargado' END,
             'delivered_to', CASE WHEN v.id IS NULL THEN '[]'::jsonb
                                  ELSE COALESCE((SELECT jsonb_agg(DISTINCT dl.person_name ORDER BY dl.person_name)
                                                   FROM public.diseno_delivery dl WHERE dl.informe_id = s.informe_id),
                                                '[]'::jsonb) END,
             'current', CASE WHEN v.id IS NULL THEN NULL ELSE jsonb_build_object(
                          'version_id', v.id,
                          'version_no', v.version_no,
                          'title', v.title,
                          'authors', COALESCE((SELECT jsonb_agg(au.author_name ORDER BY au.author_order)
                                                 FROM public.diseno_informe_version_author au WHERE au.version_id = v.id),
                                              '[]'::jsonb),
                          'written_on', v.written_on,
                          'covers_whole_course', v.covers_whole_course,
                          'vias', to_jsonb(v.vias),
                          'loaded_by_name', v.loaded_by_name,
                          'loaded_at', v.loaded_at) END,
             'earlier', CASE WHEN NOT v_admin OR s.informe_id IS NULL THEN NULL ELSE
                          COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                             'version_id', e.id,
                                             'version_no', e.version_no,
                                             'title', e.title,
                                             'loaded_by_name', e.loaded_by_name,
                                             'loaded_at', e.loaded_at,
                                             'withdrawn_at', e.withdrawn_at,
                                             'withdrawn_by_name', e.withdrawn_by_name,
                                             'withdraw_reason', e.withdraw_reason)
                                           ORDER BY e.version_no)
                                      FROM public.diseno_informe_version e
                                      JOIN public.diseno_informe ei ON ei.id = e.informe_id
                                     WHERE e.informe_id = s.informe_id
                                       AND e.version_no IS DISTINCT FROM ei.current_version_no), '[]'::jsonb) END)
             ORDER BY s.kind, s.label, s.area), '[]'::jsonb))
    INTO v_res
    FROM subj2 s
    LEFT JOIN public.diseno_informe i ON i.id = s.informe_id
    LEFT JOIN public.diseno_informe_version v ON v.informe_id = i.id AND v.version_no = i.current_version_no;

  RETURN v_res;
END;
$$;

COMMENT ON FUNCTION public.diseno_legados_school(integer) IS
  'Diseño 2027 «Legados» of one school, for an FNE admin or a consultor assigned to it, school switched on (else NULL): {"school_id", "year" (2026), "subjects": [{"subject_kind", "legacy_course_key", "course_year_id", "area", "subject_label", "loadable", "informe_id", "state" (sin_legado, cargado, entregado), "delivered_to": [names], "current": null or {"version_id", "version_no", "title", "authors", "written_on", "covers_whole_course", "vias", "loaded_by_name", "loaded_at"}, "earlier": admins only, else null: [{"version_id", "version_no", "title", "loaded_by_name", "loaded_at", "withdrawn_at", "withdrawn_by_name", "withdraw_reason"}]}]}. Subjects: the 2026 courses (live, kept by key, or with an informe), the school vías, and the courses that open in the design year (not loadable).';

REVOKE ALL ON FUNCTION public.diseno_legados_school(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_legados_school(integer) TO authenticated;

-- The 2027 tab of the Contexto Transversal: per course of a year, whether its
-- legado is loaded and to whom it was delivered.
CREATE FUNCTION public.diseno_contexto_legados(p_school_id integer, p_year smallint)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL AND p_school_id IS NOT NULL
         AND public.diseno_switch_enabled(p_school_id)
         AND public.diseno_is_overseer_for(auth.uid(), p_school_id)
    THEN COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
                'course_year_id', cy.id,
                'course_name', cy.course_name,
                'grade_level', cy.grade_level,
                'disposition', cy.disposition,
                'legado_cargado', x.informe_id IS NOT NULL,
                'entregado_a', COALESCE((SELECT jsonb_agg(DISTINCT dl.person_name ORDER BY dl.person_name)
                                           FROM public.diseno_delivery dl
                                           JOIN public.diseno d ON d.id = dl.diseno_id
                                          WHERE d.course_year_id = cy.id AND dl.informe_id = x.informe_id),
                                        '[]'::jsonb))
              ORDER BY public.transversal_grade_sort_order(cy.grade_level) NULLS LAST, cy.grade_level, cy.course_name)
         FROM public.diseno_course_year cy
         CROSS JOIN LATERAL (SELECT public.diseno_inherited_informe_id(cy.school_id, cy.year, cy.id, NULL) AS informe_id) x
        WHERE cy.school_id = p_school_id AND cy.year = p_year),
      '[]'::jsonb)
  END
$$;

COMMENT ON FUNCTION public.diseno_contexto_legados(integer, smallint) IS
  'Diseño 2027: for the 2027 tab of the Contexto Transversal, for an overseer of a switched-on school (else NULL): per course of the year, [{"course_year_id", "course_name", "grade_level", "disposition", "legado_cargado", "entregado_a": [names]}]; an empty list when the year has no courses.';

REVOKE ALL ON FUNCTION public.diseno_contexto_legados(integer, smallint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_contexto_legados(integer, smallint) TO authenticated;
