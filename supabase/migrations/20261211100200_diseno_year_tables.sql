-- =============================================================================
-- 20261211100200_diseno_year_tables.sql — Diseño 2027, release 1, part 3 of 4.
--
-- WHAT
--   The 2027 version of a school's contexto transversal, kept apart from
--   today's tables:
--   * public.diseno_school_year   the context of a school for one year >= 2027
--   * public.diseno_course_year   its courses (continuing, opening, closing)
--   * public.diseno_assignment    the person a cargo of each course and the
--                                 responsible of each school vía, per year,
--                                 with the history of changes in the year
--   * public.diseno_ground_log    an append-only log of every act
--   and the functions that are the only way to write them:
--     diseno_prepare_year, diseno_confirm_stage, diseno_course_open,
--     diseno_course_set_disposition, diseno_assign, diseno_confirm_year
--   (EXECUTE: authenticated; the caller must be an FNE admin or the school's
--   equipo directivo, and the school must be switched on: otherwise P0002
--   not_found), and their internal helpers diseno_require_ground_writer,
--   diseno_lock_ground (one locking order: school year, then course, then
--   active assignment), diseno_year_recount (grade_levels and
--   courses_per_level are always derived from the course rows) and the hook
--   diseno_on_ground_change (does nothing in this release).
--
-- TODAY'S TABLES ARE NEVER WRITTEN
--   Nothing here inserts, updates or deletes school_transversal_context,
--   school_course_structure, school_course_docente_assignments,
--   school_via_responsibles or any registro, and nothing here calls a function
--   that does. diseno_prepare_year only reads today's rows, under the same
--   advisory lock today's save takes. The readers of the newest context row
--   and the one-active-docente rule read tables this migration never touches.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Schools: every reference is ON DELETE CASCADE. People: SET NULL, with an
--   unchanging key and a name kept beside the link. Today's courses: SET NULL,
--   with an unchanging key (legacy_course_key). The identity and history
--   guards let exactly these through and refuse every other change or
--   deletion, the table owner included.
--
-- RIGHTS
--   Each table: row security on, the forced-password-change guard, everything
--   revoked from PUBLIC, anon, authenticated and service_role, then SELECT to
--   authenticated only, narrowed by a row rule to the overseers (FNE admins,
--   the school's equipo directivo, its assigned consultores) of a switched-on
--   school. No write grant to any role.
--
-- TEST
--   supabase/tests/194-diseno-year-tables.sql
--
-- Additive only: new tables, indexes, triggers on these new tables,
-- functions, rules, grants and comments. Nothing that exists is changed.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_school_year (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id          integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year               smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  total_students     integer NOT NULL CHECK (total_students >= 1),
  grade_levels       text[] NOT NULL,
  courses_per_level  jsonb NOT NULL CHECK (jsonb_typeof(courses_per_level) = 'object'),
  subjects_per_level jsonb,
  period_system      text NOT NULL CHECK (period_system IN ('semestral', 'trimestral')),
  programme_stage    smallint NOT NULL CHECK (programme_stage BETWEEN 1 AND 5),
  stage_confirmed    boolean NOT NULL DEFAULT false,
  status             text NOT NULL DEFAULT 'preparing' CHECK (status IN ('preparing', 'confirmed')),
  copied_from        jsonb NOT NULL,
  prepared_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  prepared_by_name   text,
  confirmed_by       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_by_name  text,
  prepared_at        timestamptz NOT NULL DEFAULT now(),
  confirmed_at       timestamptz,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_school_year_once UNIQUE (school_id, year),
  CONSTRAINT diseno_school_year_stage_before_confirm CHECK (status = 'preparing' OR stage_confirmed),
  CONSTRAINT diseno_school_year_confirmed_at CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL))
);

CREATE TRIGGER diseno_school_year_updated_at
  BEFORE UPDATE ON public.diseno_school_year
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.diseno_course_year (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_year_id          uuid NOT NULL REFERENCES public.diseno_school_year(id) ON DELETE CASCADE,
  school_id               integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year                    smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  grade_level             text NOT NULL CHECK (char_length(grade_level) BETWEEN 1 AND 100),
  course_name             text NOT NULL CHECK (char_length(course_name) BETWEEN 1 AND 100),
  grade_id                integer,
  disposition             text NOT NULL CHECK (disposition IN ('continues', 'opens', 'closes')),
  legacy_course_key       uuid,
  legacy_course_id        uuid REFERENCES public.school_course_structure(id) ON DELETE SET NULL,
  previous_course_year_id uuid REFERENCES public.diseno_course_year(id) ON DELETE CASCADE,
  legacy_label            text,
  created_by              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_course_year_name_once UNIQUE (school_year_id, grade_level, course_name),
  CONSTRAINT diseno_course_year_legacy_once UNIQUE (school_year_id, legacy_course_key),
  CONSTRAINT diseno_course_year_previous_once UNIQUE (previous_course_year_id),
  CONSTRAINT diseno_course_year_live_link CHECK (legacy_course_id IS NULL OR legacy_course_id = legacy_course_key),
  CONSTRAINT diseno_course_year_legacy_2027 CHECK (year = 2027 OR legacy_course_key IS NULL),
  CONSTRAINT diseno_course_year_previous_later CHECK (year > 2027 OR previous_course_year_id IS NULL),
  CONSTRAINT diseno_course_year_opens_unlinked CHECK (
    disposition <> 'opens' OR (legacy_course_key IS NULL AND previous_course_year_id IS NULL)),
  CONSTRAINT diseno_course_year_label_with_key CHECK (legacy_course_key IS NULL OR legacy_label IS NOT NULL),
  CONSTRAINT diseno_course_year_new_grade CHECK (
    legacy_course_key IS NOT NULL
    OR previous_course_year_id IS NOT NULL
    OR (public.transversal_grade_sort_order(grade_level) IS NOT NULL
        AND grade_id IS NOT NULL
        AND right(course_name, 1) = ANY (ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'])
        AND course_name = upper(replace(grade_level, '_', ' ')) || ' ' || right(course_name, 1)))
);

CREATE INDEX diseno_course_year_school_idx ON public.diseno_course_year (school_id);
CREATE INDEX diseno_course_year_legacy_id_idx ON public.diseno_course_year (legacy_course_id);

CREATE TRIGGER diseno_course_year_identity
  BEFORE UPDATE OR DELETE ON public.diseno_course_year
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=legacy_course_key,school_year_id,school_id,year,previous_course_year_id,grade_level,course_name,grade_id',
    'legacy_course_id:school_course_structure');

CREATE TABLE public.diseno_assignment (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_year_id uuid NOT NULL REFERENCES public.diseno_school_year(id) ON DELETE CASCADE,
  school_id      integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year           smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  course_year_id uuid REFERENCES public.diseno_course_year(id) ON DELETE CASCADE,
  area           text REFERENCES public.ab_via_assignment_rules(area),
  person_id      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  person_key     uuid NOT NULL,
  person_name    text NOT NULL,
  is_active      boolean NOT NULL DEFAULT true,
  active_mark    boolean GENERATED ALWAYS AS (CASE WHEN is_active THEN true END) STORED,
  assigned_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ended_by       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at    timestamptz NOT NULL DEFAULT now(),
  ended_at       timestamptz,
  end_reason     text CHECK (end_reason IN ('replaced', 'course_closed')),
  CONSTRAINT diseno_assignment_one_subject CHECK (num_nonnulls(course_year_id, area) = 1),
  CONSTRAINT diseno_assignment_live_link CHECK (person_id IS NULL OR person_id = person_key),
  CONSTRAINT diseno_assignment_ended_consistent CHECK (
    (is_active AND ended_at IS NULL AND end_reason IS NULL)
    OR (NOT is_active AND ended_at IS NOT NULL AND end_reason IS NOT NULL)),
  -- One active person per course, and per vía and year. active_mark is true
  -- on the active row and empty on an ended one; a unique key never compares
  -- empty values, so ended rows, vía rows (no course) and course rows (no vía)
  -- never collide. A second active row is refused with 23505.
  CONSTRAINT diseno_assignment_one_active_course UNIQUE (course_year_id, active_mark),
  CONSTRAINT diseno_assignment_one_active_area UNIQUE (school_year_id, area, active_mark)
);

CREATE INDEX diseno_assignment_school_idx ON public.diseno_assignment (school_id);
CREATE INDEX diseno_assignment_person_idx ON public.diseno_assignment (person_id);

CREATE TRIGGER diseno_assignment_identity
  BEFORE UPDATE OR DELETE ON public.diseno_assignment
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=person_key,school_year_id,school_id,year,course_year_id,area',
    'person_id:profiles');

CREATE TABLE public.diseno_ground_log (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id          integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year               smallint CHECK (year BETWEEN 2027 AND 2100),
  act                text NOT NULL CHECK (act IN ('switch_on', 'switch_off', 'prepare', 'confirm_stage', 'course_open',
                                                  'course_disposition', 'assign', 'confirm_year', 'informe_load',
                                                  'informe_withdraw')),
  course_year_id     uuid,
  area               text,
  subject_person_key uuid,
  actor_id           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name         text,
  at                 timestamptz NOT NULL DEFAULT now(),
  detail             jsonb NOT NULL DEFAULT '{}'::jsonb
                     CHECK (jsonb_typeof(detail) = 'object' AND octet_length(detail::text) <= 4096)
);

CREATE INDEX diseno_ground_log_school_idx ON public.diseno_ground_log (school_id, at);
CREATE INDEX diseno_ground_log_actor_idx ON public.diseno_ground_log (actor_id);

CREATE TRIGGER diseno_ground_log_append_only
  BEFORE UPDATE OR DELETE ON public.diseno_ground_log
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_history('actor_id');

-- Row security, guard, grants: the same for the four tables.
ALTER TABLE public.diseno_school_year ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_course_year ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_ground_log ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_school_year');
SELECT public.apply_forced_password_change_guard('public', 'diseno_course_year');
SELECT public.apply_forced_password_change_guard('public', 'diseno_assignment');
SELECT public.apply_forced_password_change_guard('public', 'diseno_ground_log');

REVOKE ALL ON TABLE public.diseno_school_year FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_course_year FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_assignment FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_ground_log FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.diseno_ground_log_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_school_year TO authenticated;
GRANT SELECT ON TABLE public.diseno_course_year TO authenticated;
GRANT SELECT ON TABLE public.diseno_assignment TO authenticated;
GRANT SELECT ON TABLE public.diseno_ground_log TO authenticated;

CREATE POLICY diseno_school_year_read ON public.diseno_school_year
  FOR SELECT TO authenticated
  USING (public.diseno_school_is_on(school_id) AND public.diseno_is_overseer(school_id));
CREATE POLICY diseno_course_year_read ON public.diseno_course_year
  FOR SELECT TO authenticated
  USING (public.diseno_school_is_on(school_id) AND public.diseno_is_overseer(school_id));
CREATE POLICY diseno_assignment_read ON public.diseno_assignment
  FOR SELECT TO authenticated
  USING (public.diseno_school_is_on(school_id) AND public.diseno_is_overseer(school_id));
CREATE POLICY diseno_ground_log_read ON public.diseno_ground_log
  FOR SELECT TO authenticated
  USING (public.diseno_school_is_on(school_id) AND public.diseno_is_overseer(school_id));

COMMENT ON TABLE public.diseno_school_year IS
  'Diseño 2027: the contexto transversal of a school for one year from 2027 on (2026 stays in today''s table, which is never written here). One row per school and year. Read by the overseers of a switched-on school; written only by the diseno_* act functions.';
COMMENT ON COLUMN public.diseno_school_year.school_id IS 'The school. The row goes with it.';
COMMENT ON COLUMN public.diseno_school_year.year IS 'The year (2027 or later).';
COMMENT ON COLUMN public.diseno_school_year.total_students IS 'Number of students, copied from the year before.';
COMMENT ON COLUMN public.diseno_school_year.grade_levels IS 'The levels that have a course that does not close, in the platform''s grade order. Always derived from the course rows.';
COMMENT ON COLUMN public.diseno_school_year.courses_per_level IS 'For each level, how many of its courses do not close. Always derived from the course rows.';
COMMENT ON COLUMN public.diseno_school_year.subjects_per_level IS 'Copied from the year before, for information only.';
COMMENT ON COLUMN public.diseno_school_year.period_system IS 'semestral or trimestral, copied.';
COMMENT ON COLUMN public.diseno_school_year.programme_stage IS 'The programme stage (1 to 5): proposed one higher than the year before; must be confirmed.';
COMMENT ON COLUMN public.diseno_school_year.stage_confirmed IS 'True once the equipo directivo or an admin confirmed the stage.';
COMMENT ON COLUMN public.diseno_school_year.status IS 'preparing, or confirmed (the year''s assignments take effect).';
COMMENT ON COLUMN public.diseno_school_year.copied_from IS 'The row of the year before, exactly as it was at the copy (for audit).';
COMMENT ON COLUMN public.diseno_school_year.prepared_by IS 'Who prepared the year. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_school_year.prepared_by_name IS 'Their name at the time.';
COMMENT ON COLUMN public.diseno_school_year.confirmed_by IS 'Who confirmed the year. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_school_year.confirmed_by_name IS 'Their name at the time.';
COMMENT ON COLUMN public.diseno_school_year.prepared_at IS 'When the year was prepared.';
COMMENT ON COLUMN public.diseno_school_year.confirmed_at IS 'When the year was confirmed.';
COMMENT ON COLUMN public.diseno_school_year.updated_at IS 'When the row was last changed (kept by the set_updated_at trigger).';

COMMENT ON TABLE public.diseno_course_year IS
  'Diseño 2027: a course of a year from 2027 on. A 2027 course copied from 2026 keeps the id of the 2026 course in legacy_course_key for ever, even if that course is later deleted. Grade, name and keys never change; only the disposition does. Read by the overseers of a switched-on school; written only by the diseno_* act functions.';
COMMENT ON COLUMN public.diseno_course_year.school_year_id IS 'The year of the school this course belongs to.';
COMMENT ON COLUMN public.diseno_course_year.school_id IS 'The school (kept here so the row rule needs no join).';
COMMENT ON COLUMN public.diseno_course_year.year IS 'The year, equal to the school year''s.';
COMMENT ON COLUMN public.diseno_course_year.grade_level IS 'The level code, stored like today (for example 5_basico).';
COMMENT ON COLUMN public.diseno_course_year.course_name IS 'The course name, stored like today (for example 5 BASICO A).';
COMMENT ON COLUMN public.diseno_course_year.grade_id IS 'The platform grade (ab_grades id) of the course; a copy, no link.';
COMMENT ON COLUMN public.diseno_course_year.disposition IS 'continues (copied from the year before), opens (new this year) or closes (will not run this year).';
COMMENT ON COLUMN public.diseno_course_year.legacy_course_key IS 'For 2027: the id of the 2026 course this course is. Written once, never changed, no link.';
COMMENT ON COLUMN public.diseno_course_year.legacy_course_id IS 'The live link to that 2026 course while it exists; becomes empty if it is deleted.';
COMMENT ON COLUMN public.diseno_course_year.previous_course_year_id IS 'From 2028: the course of the year before.';
COMMENT ON COLUMN public.diseno_course_year.legacy_label IS 'The 2026 course name at the copy.';
COMMENT ON COLUMN public.diseno_course_year.created_by IS 'Who created the row. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_course_year.created_at IS 'When the row was created.';

COMMENT ON TABLE public.diseno_assignment IS
  'Diseño 2027: the person a cargo of a course, or the responsible of a school vía, for one year, with the history of changes inside the year. At most one active row per course and per vía and year. Separate from today''s docente assignments, which it never touches. Read by the overseers of a switched-on school; written only by the diseno_* act functions.';
COMMENT ON COLUMN public.diseno_assignment.school_year_id IS 'The year of the school.';
COMMENT ON COLUMN public.diseno_assignment.school_id IS 'The school.';
COMMENT ON COLUMN public.diseno_assignment.year IS 'The year.';
COMMENT ON COLUMN public.diseno_assignment.course_year_id IS 'The course, for a course assignment.';
COMMENT ON COLUMN public.diseno_assignment.area IS 'The school vía, for a vía assignment.';
COMMENT ON COLUMN public.diseno_assignment.person_id IS 'The live link to the person; becomes empty if the person is removed.';
COMMENT ON COLUMN public.diseno_assignment.person_key IS 'The person''s id, kept for ever, no link.';
COMMENT ON COLUMN public.diseno_assignment.person_name IS 'The person''s name at the assignment.';
COMMENT ON COLUMN public.diseno_assignment.is_active IS 'True for the current person of the subject.';
COMMENT ON COLUMN public.diseno_assignment.active_mark IS 'Derived from is_active: true while the row is active, empty once it ended. Never written; it carries the one-active-person keys.';
COMMENT ON COLUMN public.diseno_assignment.assigned_by IS 'Who assigned. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_assignment.ended_by IS 'Who ended the assignment. Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_assignment.assigned_at IS 'When the assignment was made.';
COMMENT ON COLUMN public.diseno_assignment.ended_at IS 'When it ended.';
COMMENT ON COLUMN public.diseno_assignment.end_reason IS 'replaced (another person was assigned) or course_closed.';

COMMENT ON TABLE public.diseno_ground_log IS
  'Diseño 2027: append-only log of every act on the switch and on the year tables. No change or deletion is possible except the database''s own clean-up when a school or the actor is deleted. Read by the overseers of a switched-on school.';
COMMENT ON COLUMN public.diseno_ground_log.school_id IS 'The school.';
COMMENT ON COLUMN public.diseno_ground_log.year IS 'The year acted on, if any.';
COMMENT ON COLUMN public.diseno_ground_log.act IS 'What was done.';
COMMENT ON COLUMN public.diseno_ground_log.course_year_id IS 'The course acted on, if any (a copy, no link).';
COMMENT ON COLUMN public.diseno_ground_log.area IS 'The school vía acted on, if any.';
COMMENT ON COLUMN public.diseno_ground_log.subject_person_key IS 'The person assigned, if any (a copy, no link).';
COMMENT ON COLUMN public.diseno_ground_log.actor_id IS 'Who acted. Empty for a server act, or if that person is removed.';
COMMENT ON COLUMN public.diseno_ground_log.actor_name IS 'Their name at the time.';
COMMENT ON COLUMN public.diseno_ground_log.at IS 'When.';
COMMENT ON COLUMN public.diseno_ground_log.detail IS 'A few values describing the act.';

-- -----------------------------------------------------------------------------
-- 2. Internal helpers
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_require_ground_writer(p_school_id integer)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_school_id IS NULL
     OR NOT public.diseno_switch_enabled(p_school_id)
     OR NOT (COALESCE(public.auth_is_admin(), false)
             OR COALESCE(public.auth_is_school_directivo(p_school_id), false)) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.diseno_require_ground_writer(integer) IS
  'Diseño 2027, internal: raises P0002 not_found unless the school is switched on and the caller is an FNE admin or an active equipo directivo of it. "Off" and "not yours" look the same.';

REVOKE ALL ON FUNCTION public.diseno_require_ground_writer(integer) FROM PUBLIC, anon, authenticated, service_role;

-- The one locking order of every ground writer: school year, then course,
-- then the subject's active assignment. Returns what it read under the locks.
CREATE FUNCTION public.diseno_lock_ground(p_school_year_id uuid, p_course_year_id uuid, p_area text)
RETURNS TABLE (
  school_id             integer,
  year                  smallint,
  year_status           text,
  stage_confirmed       boolean,
  course_school_year_id uuid,
  disposition           text,
  active_assignment_id  uuid,
  active_person_key     uuid
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_variable
DECLARE
  v_school_id       integer;
  v_year            smallint;
  v_status          text;
  v_stage_confirmed boolean;
  v_course_year     uuid;
  v_disposition     text;
  v_assignment      uuid;
  v_person_key      uuid;
BEGIN
  SELECT sy.school_id, sy.year, sy.status, sy.stage_confirmed
    INTO v_school_id, v_year, v_status, v_stage_confirmed
    FROM public.diseno_school_year sy
   WHERE sy.id = p_school_year_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.diseno_require_ground_writer(v_school_id);

  IF p_course_year_id IS NOT NULL THEN
    SELECT cy.school_year_id, cy.disposition
      INTO v_course_year, v_disposition
      FROM public.diseno_course_year cy
     WHERE cy.id = p_course_year_id
     FOR UPDATE;
    IF NOT FOUND OR v_course_year IS DISTINCT FROM p_school_year_id THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF p_course_year_id IS NOT NULL OR p_area IS NOT NULL THEN
    SELECT a.id, a.person_key
      INTO v_assignment, v_person_key
      FROM public.diseno_assignment a
     WHERE a.is_active
       AND (a.course_year_id = p_course_year_id
            OR (p_area IS NOT NULL AND a.school_year_id = p_school_year_id AND a.area = p_area))
     FOR UPDATE;
  END IF;

  school_id := v_school_id;
  year := v_year;
  year_status := v_status;
  stage_confirmed := v_stage_confirmed;
  course_school_year_id := v_course_year;
  disposition := v_disposition;
  active_assignment_id := v_assignment;
  active_person_key := v_person_key;
  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.diseno_lock_ground(uuid, uuid, text) IS
  'Diseño 2027, internal: locks, in this order, the school year, the course (when given) and the subject''s active assignment (when a course or a vía is given), checks the caller may write the school (P0002 not_found otherwise, also for an unknown id or a course of another year), and returns the values read under the locks. Every ground writer except diseno_prepare_year calls it first.';

REVOKE ALL ON FUNCTION public.diseno_lock_ground(uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_year_recount(p_school_year_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.diseno_school_year sy
     SET courses_per_level = COALESCE(
           (SELECT jsonb_object_agg(t.grade_level, t.n)
              FROM (SELECT cy.grade_level, count(*)::int AS n
                      FROM public.diseno_course_year cy
                     WHERE cy.school_year_id = p_school_year_id AND cy.disposition <> 'closes'
                     GROUP BY cy.grade_level) t),
           '{}'::jsonb),
         grade_levels = COALESCE(
           (SELECT array_agg(t.grade_level ORDER BY public.transversal_grade_sort_order(t.grade_level) NULLS LAST,
                                                    t.grade_level)
              FROM (SELECT DISTINCT cy.grade_level
                      FROM public.diseno_course_year cy
                     WHERE cy.school_year_id = p_school_year_id AND cy.disposition <> 'closes') t),
           ARRAY[]::text[])
   WHERE sy.id = p_school_year_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_year_recount(uuid) IS
  'Diseño 2027, internal: sets grade_levels and courses_per_level of a school year from its course rows that do not close. The only writer of those two columns; called after every act that adds a course or changes a disposition.';

REVOKE ALL ON FUNCTION public.diseno_year_recount(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_on_ground_change(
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
BEGIN
  RETURN;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_ground_change(integer, smallint, uuid, text, text) IS
  'Diseño 2027, internal hook: called after a switching on, a confirmation of the year and an assignment in a confirmed year. Does nothing in release 1; a later release gives it a body with the same signature.';

REVOKE ALL ON FUNCTION public.diseno_on_ground_change(integer, smallint, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. The acts (EXECUTE: authenticated; the caller is always auth.uid())
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_prepare_year(p_school_id integer, p_year smallint)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor    uuid := auth.uid();
  v_name     text;
  v_id       uuid;
  v_ctx      public.school_transversal_context%ROWTYPE;
  v_prev     public.diseno_school_year%ROWTYPE;
  v_courses  integer;
BEGIN
  PERFORM public.diseno_require_ground_writer(p_school_id);

  IF p_year IS NULL OR p_year NOT BETWEEN 2027 AND 2100 THEN
    RAISE EXCEPTION 'bad_year' USING ERRCODE = '22023';
  END IF;
  IF p_year <> public.diseno_design_year() THEN
    SELECT * INTO v_prev
      FROM public.diseno_school_year sy
     WHERE sy.school_id = p_school_id AND sy.year = p_year - 1;
    IF p_year < public.diseno_design_year() OR NOT FOUND OR v_prev.status <> 'confirmed' THEN
      RAISE EXCEPTION 'year_not_open' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- The same lock today's save of the contexto transversal takes, so a copy
  -- never interleaves with a 2026 save. Today's rows are only read.
  PERFORM pg_advisory_xact_lock(hashtext('school_transversal_context'), p_school_id);

  SELECT sy.id INTO v_id
    FROM public.diseno_school_year sy
   WHERE sy.school_id = p_school_id AND sy.year = p_year;
  IF FOUND THEN
    RETURN v_id;
  END IF;

  v_name := CASE WHEN v_actor IS NOT NULL THEN public.diseno_person_name(v_actor) END;

  IF p_year = public.diseno_design_year() THEN
    SELECT * INTO v_ctx
      FROM public.school_transversal_context c
     WHERE c.school_id = p_school_id
     ORDER BY c.created_at DESC
     LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'no_context' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.diseno_school_year AS sy
      (school_id, year, total_students, grade_levels, courses_per_level, subjects_per_level, period_system,
       programme_stage, copied_from, prepared_by, prepared_by_name)
    VALUES
      (p_school_id, p_year, v_ctx.total_students, ARRAY[]::text[], '{}'::jsonb, v_ctx.subjects_per_level,
       v_ctx.period_system, least(v_ctx.implementation_year_2026 + 1, 5), to_jsonb(v_ctx), v_actor, v_name)
    ON CONFLICT (school_id, year) DO NOTHING
    RETURNING sy.id INTO v_id;

    IF v_id IS NULL THEN
      SELECT sy.id INTO v_id FROM public.diseno_school_year sy
       WHERE sy.school_id = p_school_id AND sy.year = p_year;
      RETURN v_id;
    END IF;

    INSERT INTO public.diseno_course_year
      (school_year_id, school_id, year, grade_level, course_name, grade_id, disposition,
       legacy_course_key, legacy_course_id, legacy_label, created_by)
    SELECT v_id, p_school_id, p_year, c.grade_level, c.course_name, c.grade_id, 'continues',
           c.id, c.id, c.course_name, v_actor
      FROM public.school_course_structure c
     WHERE c.school_id = p_school_id;
    GET DIAGNOSTICS v_courses = ROW_COUNT;
  ELSE
    INSERT INTO public.diseno_school_year AS sy
      (school_id, year, total_students, grade_levels, courses_per_level, subjects_per_level, period_system,
       programme_stage, copied_from, prepared_by, prepared_by_name)
    VALUES
      (p_school_id, p_year, v_prev.total_students, ARRAY[]::text[], '{}'::jsonb, v_prev.subjects_per_level,
       v_prev.period_system, least(v_prev.programme_stage + 1, 5), to_jsonb(v_prev), v_actor, v_name)
    ON CONFLICT (school_id, year) DO NOTHING
    RETURNING sy.id INTO v_id;

    IF v_id IS NULL THEN
      SELECT sy.id INTO v_id FROM public.diseno_school_year sy
       WHERE sy.school_id = p_school_id AND sy.year = p_year;
      RETURN v_id;
    END IF;

    INSERT INTO public.diseno_course_year
      (school_year_id, school_id, year, grade_level, course_name, grade_id, disposition,
       previous_course_year_id, created_by)
    SELECT v_id, p_school_id, p_year, c.grade_level, c.course_name, c.grade_id, 'continues',
           c.id, v_actor
      FROM public.diseno_course_year c
     WHERE c.school_year_id = v_prev.id AND c.disposition <> 'closes';
    GET DIAGNOSTICS v_courses = ROW_COUNT;
  END IF;

  PERFORM public.diseno_year_recount(v_id);

  INSERT INTO public.diseno_ground_log (school_id, year, act, actor_id, actor_name, detail)
  VALUES (p_school_id, p_year, 'prepare', v_actor, v_name, jsonb_build_object('courses', v_courses));

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_prepare_year(integer, smallint) IS
  'Diseño 2027 act «Preparar»: an FNE admin or the school''s equipo directivo opens the year (2027, or a later year once the year before is confirmed). Copies the context and every course of the year before (2026: today''s rows, only read, under the lock today''s save takes), proposes the stage one higher (unconfirmed) and assigns nobody. Called again, it returns the same row and writes nothing. P0002 not_found when the school is off or the caller may not write it.';

REVOKE ALL ON FUNCTION public.diseno_prepare_year(integer, smallint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_prepare_year(integer, smallint) TO authenticated;

CREATE FUNCTION public.diseno_confirm_stage(p_school_year_id uuid, p_stage smallint)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  g       record;
  v_actor uuid := auth.uid();
BEGIN
  SELECT * INTO g FROM public.diseno_lock_ground(p_school_year_id, NULL, NULL);
  IF g.year_status <> 'preparing' THEN
    RAISE EXCEPTION 'year_confirmed' USING ERRCODE = '55000';
  END IF;
  IF p_stage IS NULL OR p_stage NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'bad_stage' USING ERRCODE = '22023';
  END IF;

  UPDATE public.diseno_school_year sy
     SET programme_stage = p_stage, stage_confirmed = true
   WHERE sy.id = p_school_year_id;

  INSERT INTO public.diseno_ground_log (school_id, year, act, actor_id, actor_name, detail)
  VALUES (g.school_id, g.year, 'confirm_stage', v_actor, public.diseno_person_name(v_actor),
          jsonb_build_object('stage', p_stage));
END;
$$;

COMMENT ON FUNCTION public.diseno_confirm_stage(uuid, smallint) IS
  'Diseño 2027 act: confirms the programme stage (1 to 5) of a year still being prepared. 55000 year_confirmed after the year is confirmed; P0002 not_found when off or not the caller''s school.';

REVOKE ALL ON FUNCTION public.diseno_confirm_stage(uuid, smallint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_confirm_stage(uuid, smallint) TO authenticated;

CREATE FUNCTION public.diseno_course_open(p_school_year_id uuid, p_grade_level text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  g         record;
  v_actor   uuid := auth.uid();
  v_sort    integer;
  v_count   integer;
  v_grade   integer;
  v_letter  text;
  v_name    text;
  v_id      uuid;
BEGIN
  SELECT * INTO g FROM public.diseno_lock_ground(p_school_year_id, NULL, NULL);

  v_sort := public.transversal_grade_sort_order(p_grade_level);
  IF v_sort IS NULL THEN
    RAISE EXCEPTION 'unknown_grade' USING ERRCODE = '22023';
  END IF;
  SELECT count(*), min(gr.id) INTO v_count, v_grade
    FROM public.ab_grades gr
   WHERE gr.sort_order = v_sort;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'grade_mapping_missing' USING ERRCODE = '22023';
  END IF;

  -- Today's letter rule: the first of A to J not used by a course of this
  -- level in the year (closing ones included).
  SELECT l.letter INTO v_letter
    FROM unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) WITH ORDINALITY AS l(letter, pos)
   WHERE NOT EXISTS (
           SELECT 1 FROM public.diseno_course_year cy
            WHERE cy.school_year_id = p_school_year_id
              AND cy.grade_level = p_grade_level
              AND cy.course_name = upper(replace(p_grade_level, '_', ' ')) || ' ' || l.letter)
   ORDER BY l.pos
   LIMIT 1;
  IF v_letter IS NULL THEN
    RAISE EXCEPTION 'level_full' USING ERRCODE = '22023';
  END IF;
  v_name := upper(replace(p_grade_level, '_', ' ')) || ' ' || v_letter;

  INSERT INTO public.diseno_course_year
    (school_year_id, school_id, year, grade_level, course_name, grade_id, disposition, created_by)
  VALUES
    (p_school_year_id, g.school_id, g.year, p_grade_level, v_name, v_grade, 'opens', v_actor)
  RETURNING id INTO v_id;

  PERFORM public.diseno_year_recount(p_school_year_id);

  INSERT INTO public.diseno_ground_log (school_id, year, act, course_year_id, actor_id, actor_name, detail)
  VALUES (g.school_id, g.year, 'course_open', v_id, v_actor, public.diseno_person_name(v_actor),
          jsonb_build_object('grade_level', p_grade_level, 'course_name', v_name));

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_course_open(uuid, text) IS
  'Diseño 2027 act: opens a new course in a year, given only one of the platform''s grade codes (22023 unknown_grade otherwise). The grade id comes from the platform''s grade list and the name from today''s letter rule (22023 level_full after J). Allowed while preparing and after confirmation. P0002 not_found when off or not the caller''s school.';

REVOKE ALL ON FUNCTION public.diseno_course_open(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_course_open(uuid, text) TO authenticated;

CREATE FUNCTION public.diseno_course_set_disposition(p_course_year_id uuid, p_disposition text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  g            record;
  v_actor      uuid := auth.uid();
  v_year_id    uuid;
  v_linked     boolean;
BEGIN
  -- The course's year (a frozen column) decides which year row is locked first.
  SELECT cy.school_year_id INTO v_year_id FROM public.diseno_course_year cy WHERE cy.id = p_course_year_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO g FROM public.diseno_lock_ground(v_year_id, p_course_year_id, NULL);

  IF g.year_status <> 'preparing' THEN
    RAISE EXCEPTION 'year_confirmed' USING ERRCODE = '55000';
  END IF;
  IF p_disposition IS NULL OR p_disposition NOT IN ('continues', 'opens', 'closes') THEN
    RAISE EXCEPTION 'bad_disposition' USING ERRCODE = '22023';
  END IF;
  IF p_disposition = g.disposition THEN
    RETURN;
  END IF;

  SELECT (cy.legacy_course_key IS NOT NULL OR cy.previous_course_year_id IS NOT NULL)
    INTO v_linked
    FROM public.diseno_course_year cy
   WHERE cy.id = p_course_year_id;
  IF (v_linked AND p_disposition = 'opens') OR (NOT v_linked AND p_disposition = 'continues') THEN
    RAISE EXCEPTION 'bad_disposition' USING ERRCODE = '22023';
  END IF;

  IF p_disposition = 'closes' AND g.active_assignment_id IS NOT NULL THEN
    UPDATE public.diseno_assignment a
       SET is_active = false, ended_at = now(), ended_by = v_actor, end_reason = 'course_closed'
     WHERE a.id = g.active_assignment_id;
  END IF;

  UPDATE public.diseno_course_year cy
     SET disposition = p_disposition
   WHERE cy.id = p_course_year_id;

  PERFORM public.diseno_year_recount(v_year_id);

  INSERT INTO public.diseno_ground_log (school_id, year, act, course_year_id, actor_id, actor_name, detail)
  VALUES (g.school_id, g.year, 'course_disposition', p_course_year_id, v_actor, public.diseno_person_name(v_actor),
          jsonb_build_object('from', g.disposition, 'to', p_disposition,
                             'ended_assignment', CASE WHEN p_disposition = 'closes' THEN g.active_assignment_id END));
END;
$$;

COMMENT ON FUNCTION public.diseno_course_set_disposition(uuid, text) IS
  'Diseño 2027 act: marks a course of a year still being prepared as closing, or takes it back (a copied course between continues and closes; a new one between opens and closes; 22023 bad_disposition otherwise). Closing ends the course''s active assignment (course_closed). 55000 year_confirmed after confirmation; P0002 not_found when off or not the caller''s school.';

REVOKE ALL ON FUNCTION public.diseno_course_set_disposition(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_course_set_disposition(uuid, text) TO authenticated;

CREATE FUNCTION public.diseno_assign(
  p_school_year_id uuid,
  p_course_year_id uuid,
  p_area           text,
  p_person_id      uuid
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  g        record;
  v_actor  uuid := auth.uid();
  v_target text;
  v_id     uuid;
BEGIN
  IF num_nonnulls(p_course_year_id, p_area) <> 1 THEN
    RAISE EXCEPTION 'bad_subject' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO g FROM public.diseno_lock_ground(p_school_year_id, p_course_year_id, p_area);

  IF p_person_id IS NULL THEN
    RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
  END IF;

  IF p_course_year_id IS NOT NULL THEN
    IF g.disposition = 'closes' THEN
      RAISE EXCEPTION 'course_closed' USING ERRCODE = '55000';
    END IF;
    IF NOT EXISTS (
         SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = p_person_id
            AND ur.school_id = g.school_id
            AND ur.is_active IS TRUE
            AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                 'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                 'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)) THEN
      RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
    END IF;
  ELSE
    SELECT r.target INTO v_target FROM public.ab_via_assignment_rules r WHERE r.area = p_area;
    IF v_target IS DISTINCT FROM 'school_responsible' THEN
      RAISE EXCEPTION 'bad_area' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
         SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = p_person_id
            AND ur.school_id = g.school_id
            AND ur.is_active IS TRUE
            AND ur.role_type = 'equipo_directivo'::public.user_role_type) THEN
      RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF g.active_person_key = p_person_id THEN
    RETURN g.active_assignment_id;
  END IF;

  IF g.active_assignment_id IS NOT NULL THEN
    UPDATE public.diseno_assignment a
       SET is_active = false, ended_at = now(), ended_by = v_actor, end_reason = 'replaced'
     WHERE a.id = g.active_assignment_id;
  END IF;

  INSERT INTO public.diseno_assignment
    (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name, assigned_by)
  VALUES
    (p_school_year_id, g.school_id, g.year, p_course_year_id, p_area, p_person_id, p_person_id,
     public.diseno_person_name(p_person_id), v_actor)
  RETURNING id INTO v_id;

  INSERT INTO public.diseno_ground_log
    (school_id, year, act, course_year_id, area, subject_person_key, actor_id, actor_name, detail)
  VALUES (g.school_id, g.year, 'assign', p_course_year_id, p_area, p_person_id, v_actor,
          public.diseno_person_name(v_actor),
          jsonb_build_object('assignment', v_id, 'replaced', g.active_assignment_id));

  IF g.year_status = 'confirmed' THEN
    PERFORM public.diseno_on_ground_change(g.school_id, g.year, p_course_year_id, p_area, 'assignment');
  END IF;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_assign(uuid, uuid, text, uuid) IS
  'Diseño 2027 act: names the person a cargo of a course (an active role at the school that a course accepts) or the responsible of a school vía (an active equipo directivo of the school), for one year. Exactly one of course and vía (22023 bad_subject). A closing course: 55000 course_closed. The same person again: returns the active row, nothing written. Otherwise the active row ends (replaced) and a new one starts. Never touches today''s docente assignments. P0002 not_found when off or not the caller''s school.';

REVOKE ALL ON FUNCTION public.diseno_assign(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_assign(uuid, uuid, text, uuid) TO authenticated;

CREATE FUNCTION public.diseno_confirm_year(p_school_year_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  g       record;
  v_actor uuid := auth.uid();
  v_name  text;
BEGIN
  SELECT * INTO g FROM public.diseno_lock_ground(p_school_year_id, NULL, NULL);

  IF g.year_status = 'confirmed' THEN
    RETURN;
  END IF;
  IF NOT g.stage_confirmed THEN
    RAISE EXCEPTION 'stage_unconfirmed' USING ERRCODE = '55000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.diseno_course_year cy
                  WHERE cy.school_year_id = p_school_year_id AND cy.disposition <> 'closes') THEN
    RAISE EXCEPTION 'no_courses' USING ERRCODE = '22023';
  END IF;

  v_name := public.diseno_person_name(v_actor);
  UPDATE public.diseno_school_year sy
     SET status = 'confirmed', confirmed_at = now(), confirmed_by = v_actor, confirmed_by_name = v_name
   WHERE sy.id = p_school_year_id;

  INSERT INTO public.diseno_ground_log (school_id, year, act, actor_id, actor_name)
  VALUES (g.school_id, g.year, 'confirm_year', v_actor, v_name);

  PERFORM public.diseno_on_ground_change(g.school_id, g.year, NULL, NULL, 'confirmation');
END;
$$;

COMMENT ON FUNCTION public.diseno_confirm_year(uuid) IS
  'Diseño 2027 act «Confirmar asignación»: confirms a year whose stage is confirmed (55000 stage_unconfirmed) and which has at least one course that does not close (22023 no_courses); its assignments take effect. Already confirmed: nothing written. P0002 not_found when off or not the caller''s school.';

REVOKE ALL ON FUNCTION public.diseno_confirm_year(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_confirm_year(uuid) TO authenticated;
