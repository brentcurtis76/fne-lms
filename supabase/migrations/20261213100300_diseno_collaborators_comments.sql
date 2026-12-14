-- =============================================================================
-- 20261213100300_diseno_collaborators_comments.sql — Diseño 2027, release 3,
-- part 4 of 5 (the collaborators of a diseño and the comments).
--
-- WHAT
--   The people the person a cargo adds to a diseño, and the comments written
--   on a promesa or in «Conversación del curso»:
--
--   * public.diseno_collaborator   one row per time a person is added; one
--                                  active row per diseño and person; removing
--                                  or leaving ends the row, nothing is removed
--   * public.diseno_comment        one comment of a thread (a promesa's, or the
--                                  course's when promesa_id is empty); deleting
--                                  one empties its text and marks it
--   * the acts diseno_collaborators_add, diseno_collaborator_remove,
--     diseno_comment_write, diseno_comment_edit, diseno_comment_delete and
--     diseno_comment_resolve (the two collaborator acts lock the diseño row
--     first, as every writer of a diseño, the removal then the collaborator
--     row, and read every fact their refusals need in one statement)
--   * the helpers diseno_can_read_comments(_for) (who reads and writes a
--     thread) and the internal diseno_collaborator_eligible_for (who may be
--     ADDED as a collaborator of a diseño: the rule the add checks; a row once
--     written gives while its person keeps the school tie), diseno_people_payload
--     and diseno_school_role_of
--   * the readers diseno_people, diseno_collaborator_candidates,
--     diseno_comments and diseno_comment_counts
--   * new bodies, with the same signatures, of diseno_is_collaborator_for (the
--     real rule: an active row, a switched-on school, the school tie),
--     diseno_legado_readers (adds the active collaborators),
--     diseno_promesa_notify_collaborators (the collaborators' notices of
--     events 6, 9, 10 and 17) and diseno_notice_check (every earlier branch
--     kept but the reminder's, which reserves the person's Chile day in
--     diseno_reminder_day exactly as the promesas migration's body does;
--     adds collaborator, former_collaborator and comment_thread)
--
--   Through the new diseno_is_collaborator_for, the committed helpers
--   diseno_can_read_legado_for and diseno_can_read_promesa_for open the
--   legado and every promesa of the diseño (drafts included) to its active
--   collaborators; those helpers are not rewritten.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Schools: CASCADE. A collaborator row is an access row: it goes with its
--   person. People who added, removed, wrote or resolved: SET NULL, with the
--   name kept beside them. Both tables go with their diseño, and a comment
--   with its promesa. Nothing references a course, a community or a registro.
--
-- RIGHTS
--   Both tables: row security on, the forced-password-change guard, everything
--   revoked, then SELECT to authenticated under one rule. No role writes them
--   directly; only the definer acts do. Every function: fixed search path,
--   everything revoked, then only the EXECUTE grants named beside it. With a
--   school's switch off every function refuses or answers nothing for it,
--   exactly as for a school that is not the caller's.
--
-- TEST
--   supabase/tests/201-diseno-collaborators-comments.sql
--
-- Additive only: new tables, their indexes and triggers, functions, rules,
-- grants and comments. The replaced functions were created by releases 2 and
-- 3 of this component; their signatures do not change.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_collaborator (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diseno_id       uuid NOT NULL REFERENCES public.diseno(id) ON DELETE CASCADE,
  school_id       integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year            smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  person_id       uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  person_name     text NOT NULL CHECK (char_length(person_name) BETWEEN 1 AND 200),
  added_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  added_by_name   text NOT NULL CHECK (char_length(added_by_name) BETWEEN 1 AND 200),
  added_at        timestamptz NOT NULL DEFAULT now(),
  removed_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  removed_by_name text CHECK (char_length(removed_by_name) BETWEEN 1 AND 200),
  removed_at      timestamptz,
  removal         text CHECK (removal IN ('removed', 'left')),
  active_mark     boolean GENERATED ALWAYS AS (CASE WHEN removed_at IS NULL THEN true END) STORED,
  CONSTRAINT diseno_collaborator_ended_consistent CHECK (
    (removed_at IS NULL AND removal IS NULL AND removed_by_name IS NULL)
    OR (removed_at IS NOT NULL AND removal IS NOT NULL AND removed_by_name IS NOT NULL)),
  -- One active row per diseño and person. active_mark is true on the active
  -- row and empty once it ended; a unique key never compares empty values, so
  -- a person added again after a removal gets a new row and the old one stays.
  -- A second active row is refused with 23505.
  CONSTRAINT diseno_collaborator_one_active UNIQUE (diseno_id, person_id, active_mark)
);

CREATE INDEX diseno_collaborator_school_idx ON public.diseno_collaborator (school_id, year);
CREATE INDEX diseno_collaborator_person_idx ON public.diseno_collaborator (person_id);
CREATE INDEX diseno_collaborator_added_by_idx ON public.diseno_collaborator (added_by);
CREATE INDEX diseno_collaborator_removed_by_idx ON public.diseno_collaborator (removed_by);

-- The identity guard on changes only: a row is removed by the database alone,
-- with its school, its diseño or its person (an access row, CASCADE), so the
-- guard must not stand in the way of a removal.
CREATE TRIGGER diseno_collaborator_identity
  BEFORE UPDATE ON public.diseno_collaborator
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,diseno_id,school_id,year,person_id,person_name,added_by_name,added_at',
    'added_by:profiles');

CREATE TABLE public.diseno_comment (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diseno_id        uuid NOT NULL REFERENCES public.diseno(id) ON DELETE CASCADE,
  promesa_id       uuid REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  school_id        integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year             smallint NOT NULL CHECK (year BETWEEN 2027 AND 2100),
  part             text CHECK (part IN ('niveles', 'fecha_evidencia', 'condicion', 'hito')),
  part_key         uuid,
  reply_to         uuid REFERENCES public.diseno_comment(id) ON DELETE SET NULL,
  author_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name      text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 200),
  body             text CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at       timestamptz NOT NULL DEFAULT clock_timestamp(),
  edited_at        timestamptz,
  deleted_at       timestamptz,
  resolved_at      timestamptz,
  resolved_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_by_name text CHECK (char_length(resolved_by_name) BETWEEN 1 AND 200),
  -- A deleted comment holds no text; a comment that is not deleted always has one.
  CONSTRAINT diseno_comment_body_or_deleted CHECK ((deleted_at IS NULL) = (body IS NOT NULL)),
  -- A part is named only on a promesa's thread; a condición or a hito by its
  -- stable key, the other two parts without one.
  CONSTRAINT diseno_comment_part_on_promesa CHECK (part IS NULL OR promesa_id IS NOT NULL),
  CONSTRAINT diseno_comment_part_key CHECK ((part_key IS NOT NULL) = COALESCE(part IN ('condicion', 'hito'), false)),
  CONSTRAINT diseno_comment_resolved_pair CHECK ((resolved_at IS NULL) = (resolved_by_name IS NULL)),
  CONSTRAINT diseno_comment_not_own_reply CHECK (reply_to IS NULL OR reply_to <> id)
);

CREATE INDEX diseno_comment_thread_idx ON public.diseno_comment (diseno_id, promesa_id, created_at);
CREATE INDEX diseno_comment_promesa_idx ON public.diseno_comment (promesa_id);
CREATE INDEX diseno_comment_school_idx ON public.diseno_comment (school_id, year);
CREATE INDEX diseno_comment_author_idx ON public.diseno_comment (author_id);
CREATE INDEX diseno_comment_resolved_by_idx ON public.diseno_comment (resolved_by);
CREATE INDEX diseno_comment_reply_to_idx ON public.diseno_comment (reply_to);

-- The identity guard on changes only (a comment goes with its school, its
-- diseño or its promesa).
CREATE TRIGGER diseno_comment_identity
  BEFORE UPDATE ON public.diseno_comment
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,diseno_id,promesa_id,school_id,year,part,part_key,author_name,created_at',
    'author_id:profiles',
    'reply_to:diseno_comment');

ALTER TABLE public.diseno_collaborator ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diseno_comment ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_collaborator');
SELECT public.apply_forced_password_change_guard('public', 'diseno_comment');

REVOKE ALL ON TABLE public.diseno_collaborator FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.diseno_comment FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.diseno_collaborator IS
  'Diseño 2027: a person the person a cargo of a diseño added as collaborator. A collaborator reads the legado and every promesa of the diseño, drafts included, and comments; writes nothing else. One active row per diseño and person; «Quitar» (by the person a cargo) or «Salir de este curso» (by the person) ends the row and nothing is removed; a person added again gets a new row. Written only by diseno_collaborators_add and diseno_collaborator_remove. Read by the people who read the diseño''s legado, while the school is switched on.';
COMMENT ON COLUMN public.diseno_collaborator.diseno_id IS 'The diseño (course or school vía and year). The row goes with it.';
COMMENT ON COLUMN public.diseno_collaborator.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_collaborator.year IS 'The year of the diseño.';
COMMENT ON COLUMN public.diseno_collaborator.person_id IS 'The collaborator. The row goes with that person (an access row).';
COMMENT ON COLUMN public.diseno_collaborator.person_name IS 'The collaborator''s name when added, kept.';
COMMENT ON COLUMN public.diseno_collaborator.added_by IS 'Who added the person (the person a cargo). Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_collaborator.added_by_name IS 'The name of who added the person, kept.';
COMMENT ON COLUMN public.diseno_collaborator.added_at IS 'When the person was added.';
COMMENT ON COLUMN public.diseno_collaborator.removed_by IS 'Who ended the row: the person a cargo (removed) or the collaborator (left). Empty while active, or if that person is removed.';
COMMENT ON COLUMN public.diseno_collaborator.removed_by_name IS 'The name of who ended the row, kept.';
COMMENT ON COLUMN public.diseno_collaborator.removed_at IS 'When the row ended. Empty while the person is a collaborator.';
COMMENT ON COLUMN public.diseno_collaborator.removal IS 'removed («Quitar», by the person a cargo) or left («Salir de este curso», by the collaborator).';
COMMENT ON COLUMN public.diseno_collaborator.active_mark IS 'Derived from removed_at: true while the row is active, empty once it ended. Never written; it carries the one-active-row key.';

COMMENT ON TABLE public.diseno_comment IS
  'Diseño 2027: one comment of a thread: the thread of a promesa, or «Conversación del curso» of the diseño when promesa_id is empty. Read and written (through the functions) by the person a cargo, the active collaborators and, for the course''s thread, the contraparte resolved for the diseño, for a promesa''s thread, the current contraparte of that promesa once it is not a draft; always with the school tie and the school switched on. Providers, the equipo directivo, consultores, FNE admins and the wider audience never read a comment. Deleting a comment empties its text and marks it («Comentario eliminado»); nothing is removed except with its school, diseño or promesa.';
COMMENT ON COLUMN public.diseno_comment.diseno_id IS 'The diseño of the thread. The comment goes with it.';
COMMENT ON COLUMN public.diseno_comment.promesa_id IS 'The promesa of the thread; empty for «Conversación del curso». The comment goes with the promesa.';
COMMENT ON COLUMN public.diseno_comment.school_id IS 'The school (a copy, so the row goes with it).';
COMMENT ON COLUMN public.diseno_comment.year IS 'The year of the diseño.';
COMMENT ON COLUMN public.diseno_comment.part IS 'The part of the promesa the comment points at: niveles, fecha_evidencia, condicion or hito; empty for the whole promesa or the course.';
COMMENT ON COLUMN public.diseno_comment.part_key IS 'For a condición or a hito: its stable key (condicion_key or hito_key). Empty otherwise.';
COMMENT ON COLUMN public.diseno_comment.reply_to IS 'The earlier comment of the same thread this one answers, if the screen named one. Information only.';
COMMENT ON COLUMN public.diseno_comment.author_id IS 'Who wrote it. Empty if that person is removed; the name stays.';
COMMENT ON COLUMN public.diseno_comment.author_name IS 'The author''s name when written, kept.';
COMMENT ON COLUMN public.diseno_comment.body IS 'The text, 1 to 4000 characters. Empty once deleted, so a deleted comment holds no text.';
COMMENT ON COLUMN public.diseno_comment.created_at IS 'When it was written.';
COMMENT ON COLUMN public.diseno_comment.edited_at IS 'When its author last changed it.';
COMMENT ON COLUMN public.diseno_comment.deleted_at IS 'When its author deleted it («Comentario eliminado»).';
COMMENT ON COLUMN public.diseno_comment.resolved_at IS 'When the person a cargo marked it «Resuelto». There is no undoing it.';
COMMENT ON COLUMN public.diseno_comment.resolved_by IS 'Who marked it «Resuelto». Empty if that person is removed.';
COMMENT ON COLUMN public.diseno_comment.resolved_by_name IS 'The name of who marked it «Resuelto», kept.';

-- -----------------------------------------------------------------------------
-- 2. Helpers (DD 8.1): the internal form and the caller form
-- -----------------------------------------------------------------------------
-- Who may be ADDED as a collaborator of a diseño now (DD 6, setting point 7:
-- "the add function and the picker route filter by community"): an active
-- role at the diseño's school among the six roles of the school tie, and,
-- while the setting collaborator_scope is 'community', a growth community of
-- that school in common with the person a cargo of the diseño now (a role
-- without a community belongs to none: fail closed). diseno_collaborators_add
-- refuses a person for whom this is false (person_not_eligible). It is about
-- the invitation only: a collaborator row once written keeps giving while its
-- person keeps the school tie (diseno_is_collaborator_for), whoever is a cargo
-- and whatever their communities.
CREATE FUNCTION public.diseno_collaborator_eligible_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND COALESCE((
    SELECT public.diseno_has_school_role_for(p_person, d.school_id)
       AND (NOT COALESCE((SELECT s.value = '"community"'::jsonb FROM public.diseno_setting s
                           WHERE s.key = 'collaborator_scope'), false)
            OR public.diseno_person_communities(p_person, d.school_id)
               && public.diseno_person_communities(public.diseno_a_cargo_person(d.id), d.school_id))
      FROM public.diseno d
     WHERE d.id = p_diseno_id), false)
$$;

COMMENT ON FUNCTION public.diseno_collaborator_eligible_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may be added as a collaborator of a diseño now: an active role at the diseño''s school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad (diseno_has_school_role_for), and, while the setting collaborator_scope is community, a growth community of that school in common with the person a cargo of the diseño now (diseno_person_communities; nobody a cargo, or no community, is no community in common). Does not look at the switch, the collaborator row or the contraparte. The rule diseno_collaborators_add checks (person_not_eligible); it is not asked again once the row is written (diseno_is_collaborator_for asks the school tie only). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_collaborator_eligible_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- A collaborator of a diseño now (DD 8.1: an unremoved collaborator row and
-- the tie): an active row, the diseño's school switched on, the person still
-- tied to the school, and the person NOT the contraparte resolved now for the
-- diseño (PRD 3.2: the contraparte is never also a collaborator of the same
-- course). A collaborator later assigned, chosen or resolved as its
-- contraparte keeps the row, but counts as the contraparte only while that
-- holds, and as a collaborator again once it ends. A person whose tie to the
-- school ends keeps the row and gets nothing from it until the tie returns.
-- Who is a cargo, and the growth communities, play no part: they decide only
-- who may be added (diseno_collaborator_eligible_for).
CREATE OR REPLACE FUNCTION public.diseno_is_collaborator_for(p_person uuid, p_diseno_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.diseno_collaborator c
      JOIN public.diseno d ON d.id = c.diseno_id
     WHERE c.diseno_id = p_diseno_id
       AND c.person_id = p_person
       AND c.removed_at IS NULL
       AND public.diseno_switch_enabled(d.school_id)
       AND public.diseno_has_school_tie_for(p_person, d.school_id)
       AND public.diseno_resolve_contraparte(d.id) IS DISTINCT FROM p_person)
$$;

COMMENT ON FUNCTION public.diseno_is_collaborator_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person is a collaborator of a diseño now: an active (not removed) collaborator row, the diseño''s school switched on, the person tied to the school (diseno_has_school_tie_for; neither who is a cargo nor the growth communities play a part), and the person not the contraparte resolved now for the diseño (diseno_resolve_contraparte, the rule diseno_collaborators_add refuses with already_contraparte). A collaborator who becomes the contraparte keeps the row but reads, is listed and is told as the contraparte only, and counts as a collaborator again once that ends; a person whose tie ends keeps the row, gets nothing from it, and counts again once the tie returns while the row is still active. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_collaborator_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.diseno_is_collaborator(uuid) IS
  'Diseño 2027: whether the caller is a collaborator of a diseño of a switched-on school now (diseno_is_collaborator_for). False alike for "does not exist", "off" and "not yours".';

-- Who reads, and so writes, a thread (DD 8.2, corrected by send-back 1,
-- blocker 5). «Conversación del curso» (no promesa): the person a cargo, an
-- active collaborator, the contraparte resolved for the diseño. A promesa's
-- thread: the person a cargo, an active collaborator, the current contraparte
-- of THAT promesa (not a draft, not deleted). Always the school switched on
-- and the tie (inside each helper). The contraparte of another promesa of the
-- same diseño, providers, overseers and the audience get nothing.
CREATE FUNCTION public.diseno_can_read_comments_for(p_person uuid, p_diseno_id uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND COALESCE((
    SELECT public.diseno_switch_enabled(d.school_id)
       AND CASE
             WHEN p_promesa_id IS NULL THEN
               public.diseno_is_a_cargo_for(p_person, d.id)
               OR public.diseno_is_collaborator_for(p_person, d.id)
               OR public.diseno_is_course_contraparte_for(p_person, d.id)
             ELSE EXISTS (
               SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id = p_promesa_id
                  AND pr.diseno_id = d.id
                  AND pr.deleted_at IS NULL
                  AND (public.diseno_is_a_cargo_for(p_person, d.id)
                       OR public.diseno_is_collaborator_for(p_person, d.id)
                       OR public.diseno_is_promesa_contraparte_for(p_person, pr.id)))
           END
      FROM public.diseno d
     WHERE d.id = p_diseno_id), false)
$$;

COMMENT ON FUNCTION public.diseno_can_read_comments_for(uuid, uuid, uuid) IS
  'Diseño 2027, internal: whether a given person reads (and may write in) a thread of comments now. With no promesa («Conversación del curso»): the person a cargo of the diseño, an active collaborator or the contraparte resolved for the diseño. With a promesa (of that diseño, not deleted): the person a cargo, an active collaborator or the current contraparte of that very promesa once it is not a draft. Always the school switched on and the person tied to it. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_read_comments_for(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_can_read_comments(p_diseno_id uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_can_read_comments_for(auth.uid(), p_diseno_id, p_promesa_id)
$$;

COMMENT ON FUNCTION public.diseno_can_read_comments(uuid, uuid) IS
  'Diseño 2027: whether the caller reads (and may write in) a thread of comments now (diseno_can_read_comments_for); p_promesa_id empty for «Conversación del curso». False alike for "does not exist", "off" and "not yours". Used by the row rule of diseno_comment.';

REVOKE ALL ON FUNCTION public.diseno_can_read_comments(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_can_read_comments(uuid, uuid) TO authenticated;

-- The words-free values the notices of events 4 and 5 carry: the course label
-- as stored, the school's name and the actor's name. Never a level, a text of
-- a registro, a legado, a promesa or a comment.
CREATE FUNCTION public.diseno_people_payload(p_diseno_id uuid, p_actor uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
           'subject_label', d.subject_label,
           'subject_kind', d.subject_kind,
           'school_name', (SELECT left(s.name, 200) FROM public.schools s WHERE s.id = d.school_id),
           'actor_name', CASE WHEN p_actor IS NULL THEN NULL ELSE left(public.diseno_person_name(p_actor), 200) END)
    FROM public.diseno d
   WHERE d.id = p_diseno_id
$$;

COMMENT ON FUNCTION public.diseno_people_payload(uuid, uuid) IS
  'Diseño 2027, internal: the common payload of the notices of events 4 and 5: {"subject_label" (as stored), "subject_kind", "school_name", "actor_name"}; the acts add "path" and their own keys. Never a level or a text of a registro, a legado, a promesa or a comment. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_people_payload(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- One role of a person at a school, to show beside the name (the same order
-- of preference as diseno_promesa_people), or NULL.
CREATE FUNCTION public.diseno_school_role_of(p_person uuid, p_school_id integer)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (array_agg(ur.role_type::text
                    ORDER BY array_position(ARRAY['equipo_directivo', 'lider_comunidad', 'lider_generacion',
                                                  'docente', 'consultor', 'admin']::text[], ur.role_type::text)))[1]
    FROM public.user_roles ur
   WHERE ur.user_id = p_person
     AND ur.school_id = p_school_id
     AND ur.is_active IS TRUE
     AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                          'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                          'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
$$;

COMMENT ON FUNCTION public.diseno_school_role_of(uuid, integer) IS
  'Diseño 2027, internal: one active role of a person at a school among equipo_directivo, lider_comunidad, lider_generacion, docente, consultor, admin (in that order of preference), or NULL. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_school_role_of(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Row rules and grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.diseno_collaborator TO authenticated;
GRANT SELECT ON TABLE public.diseno_comment TO authenticated;

-- The people of the course are shown to its legado readers (DD 8.2; PRD A3).
CREATE POLICY diseno_collaborator_read ON public.diseno_collaborator
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_legado(diseno_id));

-- A comment: the readers of its thread only (the switch and the tie are inside
-- the helper).
CREATE POLICY diseno_comment_read ON public.diseno_comment
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_comments(diseno_id, promesa_id));

-- -----------------------------------------------------------------------------
-- 4. Collaborators: add, remove, leave
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_collaborators_add(p_diseno_id uuid, p_person_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_school  integer;
  v_year    smallint;
  v_ids     uuid[];
  v_cp      uuid;
  v_on      boolean;
  v_cargo   boolean;
  v_ok      uuid[];
  v_pid     uuid;
  v_row     uuid;
  v_added   uuid[] := '{}'::uuid[];
  v_skipped uuid[] := '{}'::uuid[];
  v_base    jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The diseño row FIRST, FOR NO KEY UPDATE: the one lock of every writer of
  -- a diseño (save, act, assign, choose, add, remove), taken before anything
  -- else. Two clicks at once give the same answer: the second waits here and
  -- then finds the rows the first wrote; the table's key is the last word.
  -- No other row is locked explicitly (the writes take only the key locks
  -- every insert takes).
  SELECT d.school_id, d.year INTO v_school, v_year FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE;
  -- The list as given, each person once (it reads no table).
  SELECT array_agg(DISTINCT u.x ORDER BY u.x) INTO v_ids FROM unnest(p_person_ids) AS u(x);
  -- Every fact the refusals need, read after the lock is held in ONE
  -- statement, so all of them come from one and the same moment: the switch,
  -- whether the caller is the person a cargo now, the contraparte resolved
  -- now, and which people of the list (at most 100) have a profile and may be
  -- added (diseno_collaborator_eligible_for: an active role at the school and,
  -- with the setting collaborator_scope = 'community', a growth community in
  -- common with the person a cargo; a role without a community belongs to
  -- none: fail closed).
  SELECT public.diseno_switch_enabled(d.school_id),
         public.diseno_is_a_cargo_for(v_uid, d.id),
         public.diseno_resolve_contraparte(d.id),
         CASE WHEN cardinality(v_ids) <= 100 THEN
           ARRAY(SELECT u.x
                   FROM unnest(v_ids) AS u(x)
                  WHERE u.x IS NOT NULL
                    AND EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = u.x)
                    AND public.diseno_collaborator_eligible_for(u.x, d.id)
                  ORDER BY u.x)
         END
    INTO v_on, v_cargo, v_cp, v_ok
    FROM public.diseno d
   WHERE d.id = p_diseno_id;
  -- The refusals, from those facts only, in this order. Only the person a
  -- cargo of the diseño now, school on; anybody else, and a diseño that does
  -- not exist, get the same answer.
  IF v_school IS NULL OR v_on IS NOT TRUE OR v_cargo IS NOT TRUE THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  IF p_person_ids IS NULL OR cardinality(p_person_ids) = 0 THEN
    RAISE EXCEPTION 'no_people' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_person_ids) AS u(x) WHERE u.x IS NULL) THEN
    RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_ids) > 100 THEN
    RAISE EXCEPTION 'too_many_people' USING ERRCODE = '22023';
  END IF;

  -- Every person is checked before anything is written: one refusal refuses
  -- the whole list.
  FOREACH v_pid IN ARRAY v_ids LOOP
    IF v_pid = v_uid THEN
      RAISE EXCEPTION 'cannot_add_self' USING ERRCODE = '22023';
    END IF;
    IF v_pid IS NOT DISTINCT FROM v_cp THEN
      RAISE EXCEPTION 'already_contraparte' USING ERRCODE = '22023';
    END IF;
    -- No profile (an unknown id answers the same), or not eligible.
    IF NOT (v_pid = ANY (COALESCE(v_ok, '{}'::uuid[]))) THEN
      RAISE EXCEPTION 'person_not_eligible' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  v_base := public.diseno_people_payload(p_diseno_id, v_uid);
  FOREACH v_pid IN ARRAY v_ids LOOP
    v_row := NULL;
    IF NOT EXISTS (SELECT 1 FROM public.diseno_collaborator c
                    WHERE c.diseno_id = p_diseno_id AND c.person_id = v_pid AND c.removed_at IS NULL) THEN
      INSERT INTO public.diseno_collaborator
        (diseno_id, school_id, year, person_id, person_name, added_by, added_by_name)
      VALUES
        (p_diseno_id, v_school, v_year, v_pid, left(public.diseno_person_name(v_pid), 200),
         CASE WHEN EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = v_uid) THEN v_uid END,
         left(public.diseno_person_name(v_uid), 200))
      RETURNING id INTO v_row;
    END IF;
    IF v_row IS NULL THEN
      v_skipped := v_skipped || v_pid;
    ELSE
      v_added := v_added || v_pid;
      -- Event 4: the person added (notice and email).
      PERFORM public.diseno_notice_enqueue(
        v_school, 4::smallint, 'diseno_colaborador', 'collab:' || v_row::text, v_pid, 'notice_email',
        'collaborator', p_diseno_id::text,
        v_base || jsonb_build_object('change', 'added', 'path', '/diseno/' || p_diseno_id::text), false);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('diseno_id', p_diseno_id, 'added', to_jsonb(v_added), 'skipped', to_jsonb(v_skipped));
END;
$$;

COMMENT ON FUNCTION public.diseno_collaborators_add(uuid, uuid[]) IS
  'Diseño 2027: «Agregar personas». Only the person a cargo of a diseño (course or school vía) of a switched-on school. Every person of the list is checked first and one refusal refuses the whole list, writing nothing: the person a cargo (cannot_add_self), the contraparte resolved for the diseño (already_contraparte), a person without an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad, an id that is not a person, and, when the setting collaborator_scope is community, a person who shares no growth community of the school with the person a cargo (person_not_eligible). A person who is already an active collaborator is skipped silently. Each person added gets a new row and event 4 (diseno_colaborador, collab:<row id>, notice and email, entitlement collaborator). Before any check it locks the diseño row (FOR NO KEY UPDATE, as every writer of a diseño) and no other row; then it reads, in one statement, the switch, whether the caller is the person a cargo, the contraparte resolved now and the eligibility of every person of the list (diseno_collaborator_eligible_for), and refuses or writes from that one reading. Eligibility decides only who may be added: a row once written gives while its person keeps the school tie (diseno_is_collaborator_for). Returns {"diseno_id", "added": [person ids], "skipped": [person ids]}. Errors: P0002 not_found (not signed in, no such diseño, school off, not its person a cargo); 22023 no_people (empty list), too_many_people (more than 100 different people), cannot_add_self, already_contraparte, person_not_eligible.';

REVOKE ALL ON FUNCTION public.diseno_collaborators_add(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_collaborators_add(uuid, uuid[]) TO authenticated;

CREATE FUNCTION public.diseno_collaborator_remove(p_diseno_id uuid, p_person_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_kind   text;
  v_on     boolean;
  v_cargo  boolean;
  v_c      public.diseno_collaborator%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL OR p_person_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The diseño row FIRST (FOR NO KEY UPDATE, the one lock of every writer of
  -- a diseño, as diseno_collaborators_add takes it), then the collaborator
  -- row (FOR UPDATE); no other row is locked explicitly. The checks of the
  -- caller's right come after.
  SELECT d.school_id INTO v_school FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE;
  SELECT c.* INTO v_c
    FROM public.diseno_collaborator c
   WHERE c.diseno_id = p_diseno_id AND c.person_id = p_person_id AND c.removed_at IS NULL
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The switch and the caller's right, read in ONE statement after both
  -- locks are held, so both come from one and the same moment.
  SELECT public.diseno_switch_enabled(d.school_id), public.diseno_is_a_cargo_for(v_uid, d.id)
    INTO v_on, v_cargo
    FROM public.diseno d
   WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR v_on IS NOT TRUE THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- «Salir de este curso» (the collaborator themself) or «Quitar» (the person
  -- a cargo now). Nobody else.
  IF p_person_id = v_uid THEN
    v_kind := 'left';
  ELSIF v_cargo IS TRUE THEN
    v_kind := 'removed';
  ELSE
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.diseno_collaborator c
     SET removed_at = now(),
         removed_by = CASE WHEN EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = v_uid) THEN v_uid END,
         removed_by_name = left(public.diseno_person_name(v_uid), 200),
         removal = v_kind
   WHERE c.id = v_c.id;

  -- Event 4, end: the person removed is told (notice and email); the removal
  -- notice keeps its own right although the access has ended. A person who
  -- leaves is not told (the actor), and nobody else is.
  IF v_kind = 'removed' THEN
    PERFORM public.diseno_notice_enqueue(
      v_school, 4::smallint, 'diseno_colaborador', 'collabend:' || v_c.id::text, p_person_id, 'notice_email',
      'former_collaborator', v_c.id::text,
      public.diseno_people_payload(p_diseno_id, v_uid) || jsonb_build_object('change', 'removed', 'path', '/diseno'),
      false);
  END IF;

  RETURN jsonb_build_object('diseno_id', p_diseno_id, 'person_id', p_person_id, 'removal', v_kind);
END;
$$;

COMMENT ON FUNCTION public.diseno_collaborator_remove(uuid, uuid) IS
  'Diseño 2027: «Quitar» (the person a cargo of the diseño now removes a collaborator: removal removed) or «Salir de este curso» (the collaborator names themself: removal left). Before it checks the caller''s right it locks the diseño row (FOR NO KEY UPDATE, as every writer of a diseño) and then the collaborator row (FOR UPDATE), and no other row; then it reads the switch and whether the caller is the person a cargo in one statement and decides from that one reading. Ends the active row (nothing is removed); the person''s comments stay with their name. A removal by the person a cargo writes event 4 to the person removed (diseno_colaborador, collabend:<row id>, notice and email, entitlement former_collaborator); leaving tells nobody. Returns {"diseno_id", "person_id", "removal"}. Errors: P0002 not_found (not signed in, no such diseño, school off, the caller is neither the person a cargo nor the person named, or that person is not an active collaborator).';

REVOKE ALL ON FUNCTION public.diseno_collaborator_remove(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_collaborator_remove(uuid, uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Comments: write, edit, delete, resolve
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_comment_write(p_diseno_id uuid, p_promesa_id uuid, p_part text, p_part_key uuid,
                                            p_body text, p_reply_to uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_year   smallint;
  v_body   text;
  v_id     uuid;
  v_cargo  uuid;
  v_base   jsonb;
  r        record;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT d.school_id, d.year INTO v_school, v_year FROM public.diseno d WHERE d.id = p_diseno_id;
  -- The writers are exactly the readers of the thread; no comment function
  -- works on a promesa the caller cannot read.
  IF v_school IS NULL
     OR NOT public.diseno_switch_enabled(v_school)
     OR (p_promesa_id IS NOT NULL AND NOT public.diseno_can_read_promesa_for(v_uid, p_promesa_id))
     OR NOT public.diseno_can_read_comments_for(v_uid, p_diseno_id, p_promesa_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- The part: none; niveles or fecha_evidencia (a promesa, no key); a
  -- condición or a hito of that promesa that exists (its stable key, a row not
  -- removed, of terms being written, proposed or agreed).
  IF p_part IS NULL THEN
    IF p_part_key IS NOT NULL THEN
      RAISE EXCEPTION 'invalid_part' USING ERRCODE = '22023';
    END IF;
  ELSIF p_promesa_id IS NULL OR p_part NOT IN ('niveles', 'fecha_evidencia', 'condicion', 'hito') THEN
    RAISE EXCEPTION 'invalid_part' USING ERRCODE = '22023';
  ELSIF p_part IN ('niveles', 'fecha_evidencia') THEN
    IF p_part_key IS NOT NULL THEN
      RAISE EXCEPTION 'invalid_part' USING ERRCODE = '22023';
    END IF;
  ELSIF p_part = 'condicion' THEN
    IF p_part_key IS NULL OR NOT EXISTS (
         SELECT 1 FROM public.diseno_condicion c JOIN public.diseno_promesa_terms t ON t.id = c.terms_id
          WHERE c.promesa_id = p_promesa_id AND c.condicion_key = p_part_key AND c.removed_at IS NULL
            AND t.status IN ('editing', 'proposed', 'agreed')) THEN
      RAISE EXCEPTION 'invalid_part' USING ERRCODE = '22023';
    END IF;
  ELSE
    IF p_part_key IS NULL OR NOT EXISTS (
         SELECT 1 FROM public.diseno_hito h JOIN public.diseno_promesa_terms t ON t.id = h.terms_id
          WHERE h.promesa_id = p_promesa_id AND h.hito_key = p_part_key AND h.removed_at IS NULL
            AND t.status IN ('editing', 'proposed', 'agreed')) THEN
      RAISE EXCEPTION 'invalid_part' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_body := regexp_replace(COALESCE(p_body, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
  IF v_body = '' THEN
    RAISE EXCEPTION 'body_required' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) > 4000 THEN
    RAISE EXCEPTION 'body_too_long' USING ERRCODE = '22023';
  END IF;

  IF p_reply_to IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.diseno_comment c
        WHERE c.id = p_reply_to AND c.diseno_id = p_diseno_id
          AND c.promesa_id IS NOT DISTINCT FROM p_promesa_id) THEN
    RAISE EXCEPTION 'invalid_reply' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.diseno_comment
    (diseno_id, promesa_id, school_id, year, part, part_key, reply_to, author_id, author_name, body, created_at)
  VALUES
    (p_diseno_id, p_promesa_id, v_school, v_year, p_part, p_part_key, p_reply_to,
     CASE WHEN EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = v_uid) THEN v_uid END,
     left(public.diseno_person_name(v_uid), 200), v_body, clock_timestamp())
  RETURNING id INTO v_id;

  -- Event 5. The person a cargo (notice and email), unless they wrote it; on a
  -- reply (a thread with earlier comments), the earlier authors of the same
  -- thread who still read it (notice only), never the writer. No text of the
  -- comment travels.
  v_base := public.diseno_people_payload(p_diseno_id, v_uid)
            || jsonb_build_object(
                 'thread', CASE WHEN p_promesa_id IS NULL THEN 'curso' ELSE 'promesa' END,
                 'path', CASE WHEN p_promesa_id IS NULL THEN '/diseno/' || p_diseno_id::text
                              ELSE '/diseno/promesas/' || p_promesa_id::text END);
  v_cargo := public.diseno_a_cargo_person(p_diseno_id);
  IF v_cargo IS NOT NULL AND public.diseno_is_a_cargo_for(v_cargo, p_diseno_id) THEN
    PERFORM public.diseno_notice_enqueue(
      v_school, 5::smallint, 'diseno_comentario', 'comment:' || v_id::text, v_cargo, 'notice_email',
      'a_cargo', p_diseno_id::text, v_base || jsonb_build_object('to', 'a_cargo'), false);
  END IF;
  FOR r IN
    SELECT DISTINCT c.author_id
      FROM public.diseno_comment c
     WHERE c.diseno_id = p_diseno_id
       AND c.promesa_id IS NOT DISTINCT FROM p_promesa_id
       AND c.id <> v_id
       AND c.author_id IS NOT NULL
       AND c.author_id <> v_uid
     ORDER BY c.author_id
  LOOP
    IF public.diseno_can_read_comments_for(r.author_id, p_diseno_id, p_promesa_id) THEN
      PERFORM public.diseno_notice_enqueue(
        v_school, 5::smallint, 'diseno_comentario', 'comment:' || v_id::text, r.author_id, 'notice',
        'comment_thread', v_id::text, v_base || jsonb_build_object('to', 'thread'), false);
    END IF;
  END LOOP;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_comment_write(uuid, uuid, text, uuid, text, uuid) IS
  'Diseño 2027: writes a comment in a thread: p_promesa_id empty for «Conversación del curso». The writers are exactly the readers of the thread (diseno_can_read_comments_for) and, for a promesa, people who may read it. p_part: empty, niveles or fecha_evidencia (a promesa only, no key), condicion or hito (a promesa only, p_part_key = the stable key of a condición or hito of that promesa that exists). p_body: 1 to 4000 characters after trimming. p_reply_to: optional, an earlier comment of the same thread. Writes event 5 (diseno_comentario, comment:<id>): the person a cargo (notice and email, entitlement a_cargo) unless they wrote it; the earlier authors of the same thread who still read it (notice, entitlement comment_thread), never the writer. Returns the comment id. Errors: P0002 not_found (not signed in, no such diseño or promesa, school off, not a reader of the thread); 22023 invalid_part, body_required, body_too_long, invalid_reply.';

REVOKE ALL ON FUNCTION public.diseno_comment_write(uuid, uuid, text, uuid, text, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_comment_write(uuid, uuid, text, uuid, text, uuid) TO authenticated;

CREATE FUNCTION public.diseno_comment_edit(p_comment_id uuid, p_body text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_c    public.diseno_comment%ROWTYPE;
  v_body text;
BEGIN
  IF v_uid IS NULL OR p_comment_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT c.* INTO v_c FROM public.diseno_comment c WHERE c.id = p_comment_id FOR UPDATE;
  -- The author only, while still a reader of the thread.
  IF NOT FOUND
     OR NOT public.diseno_switch_enabled(v_c.school_id)
     OR v_c.author_id IS DISTINCT FROM v_uid
     OR (v_c.promesa_id IS NOT NULL AND NOT public.diseno_can_read_promesa_for(v_uid, v_c.promesa_id))
     OR NOT public.diseno_can_read_comments_for(v_uid, v_c.diseno_id, v_c.promesa_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_c.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'comment_deleted' USING ERRCODE = '55000';
  END IF;
  v_body := regexp_replace(COALESCE(p_body, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
  IF v_body = '' THEN
    RAISE EXCEPTION 'body_required' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) > 4000 THEN
    RAISE EXCEPTION 'body_too_long' USING ERRCODE = '22023';
  END IF;
  IF v_body IS DISTINCT FROM v_c.body THEN
    UPDATE public.diseno_comment c SET body = v_body, edited_at = now() WHERE c.id = v_c.id;
  END IF;
  RETURN (SELECT jsonb_build_object('comment_id', c.id, 'edited_at', c.edited_at)
            FROM public.diseno_comment c WHERE c.id = v_c.id);
END;
$$;

COMMENT ON FUNCTION public.diseno_comment_edit(uuid, text) IS
  'Diseño 2027: the author changes the text of their own comment, while still a reader of its thread (and of its promesa). Same text: nothing written. Returns {"comment_id", "edited_at"}. Errors: P0002 not_found (not signed in, no such comment, school off, not its author, no longer a reader); 55000 comment_deleted; 22023 body_required, body_too_long.';

REVOKE ALL ON FUNCTION public.diseno_comment_edit(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_comment_edit(uuid, text) TO authenticated;

CREATE FUNCTION public.diseno_comment_delete(p_comment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_c   public.diseno_comment%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_comment_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT c.* INTO v_c FROM public.diseno_comment c WHERE c.id = p_comment_id FOR UPDATE;
  IF NOT FOUND
     OR NOT public.diseno_switch_enabled(v_c.school_id)
     OR v_c.author_id IS DISTINCT FROM v_uid
     OR (v_c.promesa_id IS NOT NULL AND NOT public.diseno_can_read_promesa_for(v_uid, v_c.promesa_id))
     OR NOT public.diseno_can_read_comments_for(v_uid, v_c.diseno_id, v_c.promesa_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The text is emptied and the comment marked; the row stays («Comentario
  -- eliminado»). Deleting it again changes nothing.
  IF v_c.deleted_at IS NULL THEN
    UPDATE public.diseno_comment c SET body = NULL, deleted_at = now() WHERE c.id = v_c.id;
  END IF;
  RETURN (SELECT jsonb_build_object('comment_id', c.id, 'deleted_at', c.deleted_at)
            FROM public.diseno_comment c WHERE c.id = v_c.id);
END;
$$;

COMMENT ON FUNCTION public.diseno_comment_delete(uuid) IS
  'Diseño 2027: the author deletes their own comment, while still a reader of its thread (and of its promesa): the text is emptied and deleted_at set; the row stays and shows «Comentario eliminado». A second call changes nothing. Returns {"comment_id", "deleted_at"}. Errors: P0002 not_found (not signed in, no such comment, school off, not its author, no longer a reader).';

REVOKE ALL ON FUNCTION public.diseno_comment_delete(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_comment_delete(uuid) TO authenticated;

CREATE FUNCTION public.diseno_comment_resolve(p_comment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_c   public.diseno_comment%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_comment_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT c.* INTO v_c FROM public.diseno_comment c WHERE c.id = p_comment_id FOR UPDATE;
  -- The person a cargo of the diseño now only.
  IF NOT FOUND
     OR NOT public.diseno_switch_enabled(v_c.school_id)
     OR NOT public.diseno_is_a_cargo_for(v_uid, v_c.diseno_id)
     OR (v_c.promesa_id IS NOT NULL AND NOT public.diseno_can_read_promesa_for(v_uid, v_c.promesa_id))
     OR NOT public.diseno_can_read_comments_for(v_uid, v_c.diseno_id, v_c.promesa_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_c.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'comment_deleted' USING ERRCODE = '55000';
  END IF;
  -- Resolving again changes nothing; there is no undoing it.
  IF v_c.resolved_at IS NULL THEN
    UPDATE public.diseno_comment c
       SET resolved_at = now(),
           resolved_by = CASE WHEN EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = v_uid) THEN v_uid END,
           resolved_by_name = left(public.diseno_person_name(v_uid), 200)
     WHERE c.id = v_c.id;
  END IF;
  RETURN (SELECT jsonb_build_object('comment_id', c.id, 'resolved_at', c.resolved_at,
                                    'resolved_by_name', c.resolved_by_name)
            FROM public.diseno_comment c WHERE c.id = v_c.id);
END;
$$;

COMMENT ON FUNCTION public.diseno_comment_resolve(uuid) IS
  'Diseño 2027: the person a cargo of the diseño marks a comment of any of its threads «Resuelto». Resolving again changes nothing; there is no undoing it. Returns {"comment_id", "resolved_at", "resolved_by_name"}. Errors: P0002 not_found (not signed in, no such comment, school off, not the person a cargo); 55000 comment_deleted.';

REVOKE ALL ON FUNCTION public.diseno_comment_resolve(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_comment_resolve(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. New bodies of functions created earlier by this component (same
--    signatures; every earlier branch kept)
-- -----------------------------------------------------------------------------
-- Who reads a diseño's legado, for the notice of a new version (event 3): the
-- person a cargo (a_cargo); then the overseers of the school, the contraparte
-- resolved now, from now on the active collaborators, and the contrapartes
-- stored on its open promesas who may read the legado (legado_reader).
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
  ), collab AS (
    -- The collaborators now (diseno_is_collaborator_for: the row active, the
    -- switch on, the person tied to the school).
    SELECT DISTINCT c.person_id AS pid
      FROM d
      JOIN public.diseno_collaborator c ON c.diseno_id = d.id AND c.removed_at IS NULL
     WHERE public.diseno_is_collaborator_for(c.person_id, d.id)
  ), pcp AS (
    -- The contraparte stored on an open promesa of the diseño (not a draft,
    -- not deleted, not final), who may read the legado now: it may differ
    -- from the contraparte resolved now.
    SELECT DISTINCT pr.contraparte_id AS pid
      FROM d
      JOIN public.diseno_promesa pr ON pr.diseno_id = d.id
     WHERE pr.contraparte_id IS NOT NULL
       AND pr.deleted_at IS NULL
       AND pr.state NOT IN ('borrador', 'revocada', 'cumplida', 'cerrada_con_reparacion')
       AND public.diseno_can_read_legado_for(pr.contraparte_id, d.id)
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
  UNION ALL
  SELECT l.pid, 'legado_reader'::text FROM collab l
   WHERE l.pid IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM cargo c WHERE c.pid = l.pid)
     AND NOT EXISTS (SELECT 1 FROM overseer o WHERE o.pid = l.pid)
     AND NOT EXISTS (SELECT 1 FROM cp k WHERE k.pid = l.pid)
  UNION ALL
  SELECT q.pid, 'legado_reader'::text FROM pcp q
   WHERE q.pid IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM cargo c WHERE c.pid = q.pid)
     AND NOT EXISTS (SELECT 1 FROM overseer o WHERE o.pid = q.pid)
     AND NOT EXISTS (SELECT 1 FROM cp k WHERE k.pid = q.pid)
     AND NOT EXISTS (SELECT 1 FROM collab l WHERE l.pid = q.pid)
$$;

COMMENT ON FUNCTION public.diseno_legado_readers(uuid) IS
  'Diseño 2027, internal: the people who read a diseño''s legado, with the entitlement their notice carries: its person a cargo (a_cargo); every active admin, active equipo directivo of the school and assigned consultor of the school (legado_reader); the contraparte resolved now for the diseño, when not already listed (legado_reader); every collaborator of the diseño now (diseno_is_collaborator_for: an active row, the school switched on, the person tied to the school), when not already listed (legado_reader; a collaborator who is now the contraparte resolved for the diseño is listed once, as that contraparte); the contraparte stored on an open promesa of the diseño (not a draft, not deleted, not final) who may read the legado now (diseno_can_read_legado_for), when not already listed (legado_reader). Each person once. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_legado_readers(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The collaborators' notices of events 6 (proposed), 9 (returned), 10 (made)
-- and 17 (revoked): DD 11.3 gives every one of the four a notice (no email)
-- to the collaborators, entitlement collaborator. Called by diseno_promesa_act
-- inside its transaction, with the occurrence and the common payload
-- ({"to": "collaborator", ...}). The actor is never told (the ledger skips
-- them); a person already told of the same occurrence in another part (the
-- contraparte, a provider, the audience) is not told twice (the ledger's key).
CREATE OR REPLACE FUNCTION public.diseno_promesa_notify_collaborators(p_promesa_id uuid, p_event_no smallint,
                                                                      p_event_type text, p_occurrence text,
                                                                      p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
BEGIN
  IF p_promesa_id IS NULL OR p_event_no IS NULL OR p_event_no NOT IN (6, 9, 10, 17) THEN
    RETURN;
  END IF;
  FOR r IN
    SELECT c.person_id, pr.school_id, pr.diseno_id
      FROM public.diseno_promesa pr
      JOIN public.diseno_collaborator c ON c.diseno_id = pr.diseno_id AND c.removed_at IS NULL
     WHERE pr.id = p_promesa_id
       AND public.diseno_is_collaborator_for(c.person_id, pr.diseno_id)
     ORDER BY c.added_at, c.person_id
  LOOP
    PERFORM public.diseno_notice_enqueue(
      r.school_id, p_event_no, p_event_type, p_occurrence, r.person_id, 'notice',
      'collaborator', r.diseno_id::text, COALESCE(p_payload, '{}'::jsonb), false);
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb) IS
  'Diseño 2027, internal: called by diseno_promesa_act, inside its transaction, at events 6 (diseno_promesa_propuesta), 9 (diseno_promesa_devuelta), 10 (diseno_promesa_hecha) and 17 (diseno_promesa_revocada), with the occurrence and the common payload. Writes one ledger row (notice only, entitlement collaborator, reference the diseño) for every active collaborator of the promesa''s diseño; never the actor; a person already told of the same occurrence is not told twice. Any other event number does nothing. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- The recheck of every ledger row (DD 11.2). Every earlier branch is kept
-- exactly as the promesas migration left it; collaborator,
-- former_collaborator and comment_thread are added.
CREATE OR REPLACE FUNCTION public.diseno_notice_check(p_notice_id uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r       record;
  v_day   date;
  v_owner uuid;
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

  -- The contraparte of the promesa named by the reference (not a draft, not
  -- deleted).
  IF r.entitlement = 'promesa_contraparte' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id::text = r.entitlement_ref
                  AND pr.school_id = r.school_id
                  AND public.diseno_is_promesa_contraparte_for(r.recipient_id, pr.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:promesa_contraparte';
  END IF;

  -- The person named in the condición referenced (not removed), of open or
  -- agreed terms of a promesa that is not a draft and not deleted.
  IF r.entitlement = 'provider' THEN
    IF EXISTS (SELECT 1
                 FROM public.diseno_condicion c
                 JOIN public.diseno_promesa_terms t ON t.id = c.terms_id
                 JOIN public.diseno_promesa pr ON pr.id = c.promesa_id
                WHERE c.id::text = r.entitlement_ref
                  AND c.school_id = r.school_id
                  AND c.provider_id = r.recipient_id
                  AND c.removed_at IS NULL
                  AND t.status IN ('editing', 'proposed', 'agreed')
                  AND pr.deleted_at IS NULL
                  AND pr.state <> 'borrador') THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:provider';
  END IF;

  -- The realizador of the promesa referenced: its person a cargo now while it
  -- is open; its frozen realizador once it is final.
  IF r.entitlement = 'realizador' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id::text = r.entitlement_ref
                  AND pr.school_id = r.school_id
                  AND pr.deleted_at IS NULL
                  AND ((pr.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                        AND pr.final_realizador_key = r.recipient_id)
                       OR (pr.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                           AND public.diseno_is_a_cargo_for(r.recipient_id, pr.diseno_id)))) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:realizador';
  END IF;

  -- Whoever may read the promesa referenced now.
  IF r.entitlement = 'audience' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.id::text = r.entitlement_ref
                  AND pr.school_id = r.school_id
                  AND public.diseno_can_read_promesa_for(r.recipient_id, pr.id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:audience';
  END IF;

  -- A daily reminder row (event 11).
  --   One reminder per person per Chile day, also after an outage: it is
  --   refused when another reminder row of the same person was already sent
  --   (its email attempted, or its bell created) on this Chile day; then the
  --   day is reserved (diseno_reminder_day): the first reminder row of the
  --   person that gets this far on a Chile day, being the newest one still
  --   pending, takes the day, and from then on only that row may be sent that
  --   day, by bell and by email alike; every other one is refused.
  --   And it is sent only when EVERY item it lists still holds for this
  --   person: the promesa still waits, in the same round, for them in the
  --   part the item names (as contraparte: not yet accepted, a valid
  --   contraparte; as provider: a pending condición), they may read it now,
  --   and its realizador has an active role. One item that no longer holds
  --   refuses the whole row (the payload is never rebuilt here); its items
  --   are free again for the next day's sweep.
  IF r.entitlement = 'reminder' THEN
    -- One dispatch claim per person at a time, held until the dispatching
    -- transaction ends (it seals the email in the same transaction): a second
    -- reminder row of the same person checked meanwhile waits here, then
    -- reads what the first wrote (the function is VOLATILE, so each query
    -- below reads after the wait).
    PERFORM pg_advisory_xact_lock(hashtext('diseno_reminder_send'), hashtext(r.recipient_id::text));
    v_day := (now() AT TIME ZONE 'America/Santiago')::date;
    IF EXISTS (SELECT 1 FROM public.diseno_notice o
                WHERE o.event_type = 'diseno_recordatorios'
                  AND o.recipient_id = r.recipient_id
                  AND o.id <> p_notice_id
                  AND ((o.email_attempted_at IS NOT NULL
                        AND (o.email_attempted_at AT TIME ZONE 'America/Santiago')::date
                            = (now() AT TIME ZONE 'America/Santiago')::date)
                       OR (o.bell_status IN ('created', 'duplicate') AND o.bell_at IS NOT NULL
                           AND (o.bell_at AT TIME ZONE 'America/Santiago')::date
                               = (now() AT TIME ZONE 'America/Santiago')::date)))
       OR NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri WHERE ri.notice_id = p_notice_id)
       OR EXISTS (
            SELECT 1
              FROM public.diseno_reminder_item ri
             WHERE ri.notice_id = p_notice_id
               AND NOT EXISTS (
                 SELECT 1
                   FROM public.diseno_promesa pr
                  WHERE pr.id = ri.promesa_id
                    AND ri.recipient_id = r.recipient_id
                    AND ri.reminder_no = 11
                    AND pr.deleted_at IS NULL
                    AND pr.state = 'propuesta'
                    AND pr.proposal_round = ri.proposal_round
                    AND public.diseno_can_read_promesa_for(r.recipient_id, pr.id)
                    AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
                    AND ((ri.waits_as = 'contraparte'
                          AND public.diseno_is_promesa_contraparte_for(r.recipient_id, pr.id)
                          AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
                          AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id))
                         OR (ri.waits_as = 'provider'
                             AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                          WHERE c.terms_id = pr.current_terms_id
                                            AND c.removed_at IS NULL
                                            AND c.answer = 'pending'
                                            AND c.provider_id = r.recipient_id)))))
       OR EXISTS (
            SELECT 1
              FROM public.diseno_notice n
             CROSS JOIN LATERAL jsonb_array_elements(
                     CASE WHEN jsonb_typeof(n.payload -> 'items') = 'array' THEN n.payload -> 'items'
                          ELSE '[]'::jsonb END) AS i(item)
             WHERE n.id = p_notice_id
               AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                                WHERE ri.notice_id = p_notice_id
                                  AND '/diseno/promesas/' || ri.promesa_id::text = i.item ->> 'path')) THEN
      RETURN 'lost:reminder';
    END IF;
    -- The day's owner, when the day is taken already: that row is sent (its
    -- bell and its email, even if a newer row waits meanwhile); any other
    -- reminder row of the person is refused for this day.
    SELECT rd.notice_id INTO v_owner
      FROM public.diseno_reminder_day rd
     WHERE rd.recipient_id = r.recipient_id AND rd.chile_day = v_day;
    IF v_owner IS NOT NULL THEN
      IF v_owner = p_notice_id THEN
        RETURN 'send';
      END IF;
      RETURN 'lost:reminder';
    END IF;
    -- The day is free: only the newest pending reminder row of the person
    -- may take it.
    IF EXISTS (SELECT 1 FROM public.diseno_notice o
                WHERE o.event_type = 'diseno_recordatorios'
                  AND o.recipient_id = r.recipient_id
                  AND o.id <> p_notice_id
                  AND o.status <> 'closed'
                  AND (o.bell_status = 'pending' OR o.email_status = 'pending')
                  AND o.occurrence COLLATE "C" > r.occurrence COLLATE "C") THEN
      RETURN 'lost:reminder';
    END IF;
    INSERT INTO public.diseno_reminder_day (recipient_id, chile_day, notice_id)
    VALUES (r.recipient_id, v_day, p_notice_id)
    ON CONFLICT (recipient_id, chile_day) DO NOTHING;
    SELECT rd.notice_id INTO v_owner
      FROM public.diseno_reminder_day rd
     WHERE rd.recipient_id = r.recipient_id AND rd.chile_day = v_day;
    IF v_owner IS DISTINCT FROM p_notice_id THEN
      RETURN 'lost:reminder';
    END IF;
    RETURN 'send';
  END IF;

  -- An active collaborator of the diseño named by the reference; for the
  -- notice of being added (collab:<row id>), that very row is still active.
  IF r.entitlement = 'collaborator' THEN
    IF EXISTS (SELECT 1 FROM public.diseno d
                WHERE d.id::text = r.entitlement_ref
                  AND d.school_id = r.school_id
                  AND public.diseno_is_collaborator_for(r.recipient_id, d.id))
       AND (left(r.occurrence, 7) <> 'collab:'
            OR EXISTS (SELECT 1 FROM public.diseno_collaborator c
                        WHERE c.id::text = substr(r.occurrence, 8)
                          AND c.person_id = r.recipient_id
                          AND c.removed_at IS NULL)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:collaborator';
  END IF;

  -- The person of the collaborator row referenced, once the person a cargo
  -- removed it: the removal notice keeps its own right although the access
  -- has ended.
  IF r.entitlement = 'former_collaborator' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_collaborator c
                WHERE c.id::text = r.entitlement_ref
                  AND c.school_id = r.school_id
                  AND c.person_id = r.recipient_id
                  AND c.removed_at IS NOT NULL
                  AND c.removal = 'removed') THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:former_collaborator';
  END IF;

  -- A reader, now, of the thread of the comment referenced (DD 8.2).
  IF r.entitlement = 'comment_thread' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_comment c
                WHERE c.id::text = r.entitlement_ref
                  AND c.school_id = r.school_id
                  AND public.diseno_can_read_comments_for(r.recipient_id, c.diseno_id, c.promesa_id)) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:comment_thread';
  END IF;

  RETURN 'lost:unknown_kind';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_check(uuid) IS
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Knows school_directivo (an active equipo directivo of the school), informe_person (an active person of the informe named by the reference, while it has a current version and the person may read it), fne_loader (an active admin, or an assigned consultor of the school), a_cargo (the person a cargo now of the diseño named by the reference), legado_reader (reads the legado of that diseño now), contraparte_assignment (the person a cargo or the contraparte of the assignment named by the reference: while it is active for a cp: occurrence, once ended for a cpend: occurrence), directivo_waiting (an active equipo directivo of the school, while the diseño named by the reference has a person a cargo and no contraparte resolves), promesa_contraparte (the contraparte of the promesa named by the reference, not a draft, not deleted), provider (named in the condición referenced, not removed, of open or agreed terms of a promesa that is not a draft), realizador (of the promesa referenced: the person a cargo now while open, the frozen realizador once final), audience (may read the promesa referenced now), reminder (a daily reminder row, sent only when every item it lists still holds: the promesa still waits, in the same round, for this person in the part the item names, they may read it now and its realizador has an active role; and only one per person per Chile day: refused when another reminder row of the person was already sent that Chile day, its email attempted or its bell created; then the Chile day is reserved in diseno_reminder_day: the first reminder row of the person that gets this far on a day, being the newest one still pending, takes the day, and from then on that row alone may be sent that day, by bell and by email, every other reminder row of the person answering lost:reminder for that day; the check of a reminder row takes a per-person transaction lock first, so two reminder rows of one person are checked one after the other), collaborator (an active collaborator of the diseño named by the reference; for a collab:<row id> occurrence that very row still active), former_collaborator (the person of the collaborator row named by the reference, once the person a cargo removed it) and comment_thread (reads now the thread of the comment named by the reference); an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Readers the screens call (EXECUTE: authenticated; each answers only what
--    the caller may read now, and nothing for a school that is off)
-- -----------------------------------------------------------------------------
-- (a) The people of a diseño, for its legado readers.
CREATE FUNCTION public.diseno_people(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_kind   text;
  v_label  text;
  v_cargo  uuid;
  v_cp     uuid;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id, d.subject_kind, d.subject_label INTO v_school, v_kind, v_label
    FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_can_read_legado_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  v_cargo := public.diseno_a_cargo_person(p_diseno_id);
  v_cp := public.diseno_resolve_contraparte(p_diseno_id);
  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'subject_kind', v_kind,
    'subject_label', v_label,
    'a_cargo', CASE WHEN v_cargo IS NULL THEN NULL
                    ELSE jsonb_build_object('person_id', v_cargo, 'name', public.diseno_person_name(v_cargo),
                                            'role', public.diseno_school_role_of(v_cargo, v_school)) END,
    'contraparte', CASE WHEN v_cp IS NULL THEN NULL
                        ELSE jsonb_build_object('person_id', v_cp, 'name', public.diseno_person_name(v_cp),
                                                'role', public.diseno_school_role_of(v_cp, v_school)) END,
    'collaborators', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                                        'person_id', c.person_id,
                                        'name', public.diseno_person_name(c.person_id),
                                        'role', public.diseno_school_role_of(c.person_id, v_school),
                                        'added_at', c.added_at)
                                      ORDER BY c.added_at, c.person_name, c.person_id), '[]'::jsonb)
                        FROM public.diseno_collaborator c
                       WHERE c.diseno_id = p_diseno_id AND c.removed_at IS NULL
                         AND c.person_id IS DISTINCT FROM v_cp
                         AND public.diseno_is_collaborator_for(c.person_id, p_diseno_id)),
    'can_manage', public.diseno_is_a_cargo_for(v_uid, p_diseno_id),
    'can_leave', public.diseno_is_collaborator_for(v_uid, p_diseno_id));
END;
$$;

COMMENT ON FUNCTION public.diseno_people(uuid) IS
  'Diseño 2027: the people of a diseño, for the people who may read its legado now (NULL for anybody else, a diseño that does not exist or a school that is off): {"diseno_id", "subject_kind", "subject_label", "a_cargo": {"person_id", "name", "role"} or null, "contraparte": {"person_id", "name", "role"} or null (the contraparte resolved now), "collaborators": [{"person_id", "name", "role", "added_at"}] (the collaborators now, diseno_is_collaborator_for: active rows whose person is still tied to the school, oldest first; never the contraparte resolved now, who is shown as the contraparte only), "can_manage" (the caller is the person a cargo: «Agregar personas», «Quitar»), "can_leave" (the caller is an active collaborator: «Salir de este curso»)}. role: one active role at the school (equipo_directivo, lider_comunidad, lider_generacion, docente, consultor, admin) or null.';

REVOKE ALL ON FUNCTION public.diseno_people(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_people(uuid) TO authenticated;

-- (b) The search of «Agregar personas»: people with an active role at the
--     school, by name or email, grouped «Tu comunidad» and «Tu colegio».
CREATE FUNCTION public.diseno_collaborator_candidates(p_diseno_id uuid, p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_q      text;
  v_mine   uuid[];
  v_cp     uuid;
  v_scope  boolean;
  v_res    jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id INTO v_school FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_switch_enabled(v_school)
     OR NOT public.diseno_is_a_cargo_for(v_uid, p_diseno_id) THEN
    RETURN NULL;
  END IF;
  v_q := public.diseno_norm_text(left(p_query, 100));
  IF char_length(regexp_replace(v_q, '[^a-z]', '', 'g')) < 2 THEN
    RETURN '[]'::jsonb;
  END IF;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  v_mine := public.diseno_person_communities(v_uid, v_school);
  v_cp := public.diseno_resolve_contraparte(p_diseno_id);
  v_scope := COALESCE((SELECT s.value = '"community"'::jsonb FROM public.diseno_setting s
                        WHERE s.key = 'collaborator_scope'), false);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('person_id', t.pid, 'name', t.nm, 'role', t.role, 'group', t.grp)
                            ORDER BY t.ord), '[]'::jsonb)
    INTO v_res
    FROM (SELECT x.pid, x.nm, x.role, x.grp,
                 row_number() OVER (ORDER BY (x.grp <> 'comunidad'), x.nm, x.pid) AS ord
            FROM (SELECT ur.user_id AS pid,
                         public.diseno_person_name(ur.user_id) AS nm,
                         public.diseno_school_role_of(ur.user_id, v_school) AS role,
                         CASE WHEN public.diseno_person_communities(ur.user_id, v_school) && v_mine
                              THEN 'comunidad' ELSE 'colegio' END AS grp
                    FROM public.user_roles ur
                   WHERE ur.school_id = v_school
                     AND ur.is_active IS TRUE
                     AND ur.user_id <> v_uid
                     AND ur.user_id IS DISTINCT FROM v_cp
                     AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                          'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                          'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)
                     AND EXISTS (SELECT 1 FROM public.profiles pf WHERE pf.id = ur.user_id)
                     AND NOT EXISTS (SELECT 1 FROM public.diseno_collaborator c
                                      WHERE c.diseno_id = p_diseno_id AND c.person_id = ur.user_id
                                        AND c.removed_at IS NULL)
                   GROUP BY ur.user_id) x
           WHERE (NOT v_scope OR x.grp = 'comunidad')
             AND (public.diseno_norm_text(x.nm) LIKE '%' || v_q || '%' ESCAPE '\'
                  OR lower(COALESCE((SELECT pf.email FROM public.profiles pf WHERE pf.id = x.pid), ''))
                     LIKE '%' || v_q || '%' ESCAPE '\')
           ORDER BY (x.grp <> 'comunidad'), x.nm, x.pid
           LIMIT 20) t;
  RETURN v_res;
END;
$$;

COMMENT ON FUNCTION public.diseno_collaborator_candidates(uuid, text) IS
  'Diseño 2027: the search of «Agregar personas», for the person a cargo of a diseño of a switched-on school only (NULL for anybody else, a diseño that does not exist or a school that is off): people with an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad whose name (case and accents ignored) or email contains the query; [] when the query has fewer than two letters. Never the caller, the contraparte resolved for the diseño or an active collaborator. group: comunidad (shares a growth community of the school with the person a cargo) or colegio; with the setting collaborator_scope = community only comunidad. At most 20 rows, comunidad first, then by name: [{"person_id", "name", "role", "group"}]. The email is matched, never returned.';

REVOKE ALL ON FUNCTION public.diseno_collaborator_candidates(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_collaborator_candidates(uuid, text) TO authenticated;

-- (c) One thread, oldest first.
CREATE FUNCTION public.diseno_comments(p_diseno_id uuid, p_promesa_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_list jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF (p_promesa_id IS NOT NULL AND NOT public.diseno_can_read_promesa_for(v_uid, p_promesa_id))
     OR NOT public.diseno_can_read_comments_for(v_uid, p_diseno_id, p_promesa_id) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'comment_id', c.id,
           'author_name', c.author_name,
           'mine', c.author_id IS NOT DISTINCT FROM v_uid,
           'body', CASE WHEN c.deleted_at IS NULL THEN c.body END,
           'deleted', c.deleted_at IS NOT NULL,
           'part', c.part,
           'part_key', c.part_key,
           'reply_to', c.reply_to,
           'created_at', c.created_at,
           'edited_at', c.edited_at,
           'resolved_at', c.resolved_at,
           'resolved_by_name', c.resolved_by_name)
           ORDER BY c.created_at, c.id), '[]'::jsonb)
    INTO v_list
    FROM public.diseno_comment c
   WHERE c.diseno_id = p_diseno_id
     AND c.promesa_id IS NOT DISTINCT FROM p_promesa_id;

  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'promesa_id', p_promesa_id,
    'can_write', true,
    'can_resolve', public.diseno_is_a_cargo_for(v_uid, p_diseno_id),
    'comments', v_list);
END;
$$;

COMMENT ON FUNCTION public.diseno_comments(uuid, uuid) IS
  'Diseño 2027: one thread of comments, oldest first, for its readers only (diseno_can_read_comments_for; for a promesa also a reader of it); p_promesa_id empty for «Conversación del curso». NULL for anybody else, a thread that does not exist or a school that is off. {"diseno_id", "promesa_id", "can_write" (always true when readable), "can_resolve" (the caller is the person a cargo), "comments": [{"comment_id", "author_name", "mine", "body" (null once deleted), "deleted", "part", "part_key", "reply_to", "created_at", "edited_at", "resolved_at", "resolved_by_name"}]}.';

REVOKE ALL ON FUNCTION public.diseno_comments(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_comments(uuid, uuid) TO authenticated;

-- (c, continued) Open comments (not resolved, not deleted) per thread of a
--     diseño, without reading any text: the threads the caller reads only.
CREATE FUNCTION public.diseno_comment_counts(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_school integer;
  v_curso  boolean;
  v_list   jsonb;
BEGIN
  IF v_uid IS NULL OR p_diseno_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT d.school_id INTO v_school FROM public.diseno d WHERE d.id = p_diseno_id;
  IF v_school IS NULL OR NOT public.diseno_switch_enabled(v_school) THEN
    RETURN NULL;
  END IF;
  v_curso := public.diseno_can_read_comments_for(v_uid, p_diseno_id, NULL);

  SELECT jsonb_agg(jsonb_build_object(
           'promesa_id', pr.id,
           'open', (SELECT count(*) FROM public.diseno_comment c
                     WHERE c.diseno_id = p_diseno_id AND c.promesa_id = pr.id
                       AND c.deleted_at IS NULL AND c.resolved_at IS NULL))
           ORDER BY pr.created_at, pr.id)
    INTO v_list
    FROM public.diseno_promesa pr
   WHERE pr.diseno_id = p_diseno_id
     AND pr.deleted_at IS NULL
     AND public.diseno_can_read_promesa_for(v_uid, pr.id)
     AND public.diseno_can_read_comments_for(v_uid, p_diseno_id, pr.id);

  IF NOT v_curso AND v_list IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'diseno_id', p_diseno_id,
    'curso', CASE WHEN v_curso THEN (SELECT count(*) FROM public.diseno_comment c
                                      WHERE c.diseno_id = p_diseno_id AND c.promesa_id IS NULL
                                        AND c.deleted_at IS NULL AND c.resolved_at IS NULL) END,
    'promesas', COALESCE(v_list, '[]'::jsonb));
END;
$$;

COMMENT ON FUNCTION public.diseno_comment_counts(uuid) IS
  'Diseño 2027: how many open comments (not resolved, not deleted) each thread of a diseño has, without any text, for the threads the caller reads only: {"diseno_id", "curso" (count of «Conversación del curso», null when the caller does not read it), "promesas": [{"promesa_id", "open"}] (only promesas whose thread the caller reads)}. NULL when the caller reads no thread of it, for a diseño that does not exist or a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_comment_counts(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_comment_counts(uuid) TO authenticated;
