-- =============================================================================
-- 20261214100100_diseno_closing.sql — Diseño 2027, release 4, part 2 of 2
-- (closing a promesa: cumplimiento, satisfacción, reclamo, reparación, the
-- promesa born of a reparación, reconocimientos, the legado of closings).
--
-- WHAT
--   * public.diseno_promesa_closing   the closing row of a promesa: what the
--                                     realizador declared (level reached,
--                                     evidence, material de legado, the three
--                                     texts of the evaluación cualitativa),
--                                     the satisfacción and reconocimiento of
--                                     the contraparte, or the reason of a
--                                     revocation
--   * public.diseno_reclamo           the one reclamo of a promesa (the words
--                                     of the contraparte)
--   * public.diseno_reparacion        the reparaciones proposed for it, in
--                                     numbered rounds, one pending at a time
--   * public.diseno_reconocimiento    short reconocimientos added to a
--                                     fulfilled promesa or a closed hito
--   * new bodies, with the same signatures, of
--       diseno_promesa_act          opens rows 18 to 25 of the state table
--                                   (declarar_cumplimiento, abrir_reclamo,
--                                   declarar_satisfaccion,
--                                   proponer_reparacion, aceptar_reparacion,
--                                   devolver_reparacion, nueva_promesa);
--                                   revocar also writes the closing row;
--                                   every other branch kept; the seeded state
--                                   table is not changed
--       diseno_promesa_view         every key kept; adds cierre, reclamo,
--                                   reconocimientos, puede_reconocer,
--                                   nace_de, registro_posterior and the new
--                                   acts in puede
--       diseno_esperan_respuesta    every key and kind kept; adds the kinds
--       diseno_esperan_any_for      cumplimiento and reparacion
--   * new functions: diseno_sees_reclamo, diseno_registro_posterior,
--     diseno_legado_cierres, diseno_reconocimiento_add (EXECUTE
--     authenticated); internal (EXECUTE nobody): diseno_cumplimiento_blocked,
--     diseno_sees_reclamo_for, diseno_recognise_allowed_for,
--     diseno_can_recognise_for, diseno_registro_posterior_for
--   * events 19 (diseno_cumplimiento) and 20 (diseno_reclamo) through
--     diseno_notice_enqueue; the entitlement kinds they use
--     (promesa_contraparte, realizador, audience) already exist, so
--     diseno_notice_check is not replaced
--
-- OPEN OWNER QUESTION BUILT ON THE NARROWER SIDE (R4-DECISIONS doubt 12)
--   «Declarar cumplimiento» is refused (55000 hitos_abiertos) and not offered
--   while a hito of the terms in force is not «Cerrado». The whole rule is
--   the one function diseno_cumplimiento_blocked; giving it the body
--   "SELECT false" removes it.
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   Every new table goes with its school (CASCADE) and with its promesa;
--   a reparación also with its reclamo. The people who wrote: SET NULL, with
--   the name kept beside them. Nothing new references a course, a community
--   or a registro.
--
-- RIGHTS
--   The new tables: row security on, the forced-password-change guard,
--   everything revoked, then SELECT to authenticated under one rule each
--   (the readers of the promesa; for the reclamo and its reparaciones, only
--   those diseno_sees_reclamo lets read them). No role writes them directly;
--   only the definer functions do. Every new function: fixed search path,
--   everything revoked, then only the EXECUTE grants named beside it. With a
--   school's switch off every function refuses or answers nothing for it,
--   exactly as for a school that is not the caller's.
--
-- TEST
--   supabase/tests/204-diseno-closing.sql
--
-- Additive only: new tables, their indexes, triggers and rules, functions,
-- grants and comments. No existing table or column changes; the replaced
-- functions keep their signatures.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The closing row of a promesa
-- -----------------------------------------------------------------------------
-- Written by row 18 (what the realizador declares; the texts are required
-- there) or by revocar (only the reason); row 20 adds the satisfacción and
-- the reconocimiento of the contraparte.
CREATE TABLE public.diseno_promesa_closing (
  promesa_id      uuid PRIMARY KEY REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  school_id       integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year            smallint NOT NULL CHECK (year >= 2027 AND year <= 2100),
  nivel_alcanzado smallint CHECK (nivel_alcanzado >= 0 AND nivel_alcanzado <= 4),
  evidence_links  jsonb CHECK (jsonb_typeof(evidence_links) = 'array' AND octet_length(evidence_links::text) <= 8192),
  material_legado jsonb CHECK (jsonb_typeof(material_legado) = 'array' AND octet_length(material_legado::text) <= 8192),
  que_funciono    text CHECK (char_length(que_funciono) >= 1 AND char_length(que_funciono) <= 4000),
  que_no_funciono text CHECK (char_length(que_no_funciono) >= 1 AND char_length(que_no_funciono) <= 4000),
  que_recomiendo  text CHECK (char_length(que_recomiendo) >= 1 AND char_length(que_recomiendo) <= 4000),
  declared_at     timestamptz,
  satisfaccion_at timestamptz,
  reconocimiento  text CHECK (char_length(reconocimiento) >= 1 AND char_length(reconocimiento) <= 2000),
  revoke_reason   text CHECK (char_length(revoke_reason) >= 1 AND char_length(revoke_reason) <= 2000),
  revoked_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_promesa_closing_declared CHECK (
    declared_at IS NULL
    OR (nivel_alcanzado IS NOT NULL AND evidence_links IS NOT NULL AND material_legado IS NOT NULL
        AND que_funciono IS NOT NULL AND que_no_funciono IS NOT NULL AND que_recomiendo IS NOT NULL)),
  CONSTRAINT diseno_promesa_closing_revoked CHECK ((revoke_reason IS NULL) = (revoked_at IS NULL)),
  CONSTRAINT diseno_promesa_closing_one_kind CHECK ((declared_at IS NULL) <> (revoked_at IS NULL)),
  CONSTRAINT diseno_promesa_closing_satisfaccion CHECK ((satisfaccion_at IS NULL) = (reconocimiento IS NULL)),
  CONSTRAINT diseno_promesa_closing_satisfaccion_declared CHECK (satisfaccion_at IS NULL OR declared_at IS NOT NULL)
);

CREATE INDEX diseno_promesa_closing_school_idx ON public.diseno_promesa_closing (school_id, year);

-- What was declared or the reason of a revocation never changes (only the
-- satisfacción and its reconocimiento are added), and the row is removed
-- only with its school.
CREATE TRIGGER diseno_promesa_closing_identity
  BEFORE UPDATE OR DELETE ON public.diseno_promesa_closing
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=promesa_id,school_id,year,nivel_alcanzado,evidence_links,material_legado,que_funciono,que_no_funciono,que_recomiendo,declared_at,revoke_reason,revoked_at,created_at');

ALTER TABLE public.diseno_promesa_closing ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_promesa_closing');

REVOKE ALL ON TABLE public.diseno_promesa_closing FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_promesa_closing TO authenticated;

COMMENT ON TABLE public.diseno_promesa_closing IS
  'Diseño 2027: the closing row of a promesa: what the realizador declared with «Declarar cumplimiento» (row 18: the level reached, the evidence links, the material de legado, the three texts of the evaluación cualitativa), the satisfacción and reconocimiento of the contraparte (row 20), or the reason of a revocation. Written only by diseno_promesa_act; read by the readers of the promesa. A system revocation (row 29) writes none.';
COMMENT ON COLUMN public.diseno_promesa_closing.promesa_id IS 'The promesa (one row at most).';
COMMENT ON COLUMN public.diseno_promesa_closing.school_id IS 'The school of the promesa. The row goes with the school.';
COMMENT ON COLUMN public.diseno_promesa_closing.year IS 'The year of the promesa.';
COMMENT ON COLUMN public.diseno_promesa_closing.nivel_alcanzado IS 'The level reached (0 to 4) the realizador declared; empty for a revocation.';
COMMENT ON COLUMN public.diseno_promesa_closing.evidence_links IS 'The evidence links: [{"url": "https://...", "label"?}], at least one, checked by diseno_links_valid.';
COMMENT ON COLUMN public.diseno_promesa_closing.material_legado IS 'The material de legado: [{"url": "https://...", "label"}], at least one, each with its line, checked by diseno_links_valid.';
COMMENT ON COLUMN public.diseno_promesa_closing.que_funciono IS 'Evaluación cualitativa: what worked (1 to 4000 characters).';
COMMENT ON COLUMN public.diseno_promesa_closing.que_no_funciono IS 'Evaluación cualitativa: what did not work (1 to 4000 characters).';
COMMENT ON COLUMN public.diseno_promesa_closing.que_recomiendo IS 'Evaluación cualitativa: what the realizador recommends (1 to 4000 characters).';
COMMENT ON COLUMN public.diseno_promesa_closing.declared_at IS 'When the cumplimiento was declared (row 18); empty for a revocation.';
COMMENT ON COLUMN public.diseno_promesa_closing.satisfaccion_at IS 'When the contraparte declared satisfacción (row 20), or empty.';
COMMENT ON COLUMN public.diseno_promesa_closing.reconocimiento IS 'The reconocimiento the contraparte wrote with the satisfacción (1 to 2000 characters), or empty.';
COMMENT ON COLUMN public.diseno_promesa_closing.revoke_reason IS 'The reason the realizador gave when revoking (1 to 2000 characters), or empty.';
COMMENT ON COLUMN public.diseno_promesa_closing.revoked_at IS 'When it was revoked, or empty.';
COMMENT ON COLUMN public.diseno_promesa_closing.created_at IS 'When the row was written.';

-- -----------------------------------------------------------------------------
-- 2. The reclamo of a promesa and its reparaciones
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_reclamo (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id      integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year           smallint NOT NULL CHECK (year >= 2027 AND year <= 2100),
  promesa_id     uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  texto          text NOT NULL CHECK (char_length(texto) >= 1 AND char_length(texto) <= 4000),
  opened_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  opened_by_name text NOT NULL CHECK (char_length(opened_by_name) >= 1 AND char_length(opened_by_name) <= 200),
  opened_at      timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_reclamo_once UNIQUE (promesa_id)
);

CREATE INDEX diseno_reclamo_school_idx ON public.diseno_reclamo (school_id);
CREATE INDEX diseno_reclamo_opened_by_idx ON public.diseno_reclamo (opened_by);

-- A reclamo never changes, and is removed only with its school.
CREATE TRIGGER diseno_reclamo_identity
  BEFORE UPDATE OR DELETE ON public.diseno_reclamo
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,school_id,year,promesa_id,texto,opened_by_name,opened_at,created_at',
    'opened_by:profiles');

ALTER TABLE public.diseno_reclamo ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_reclamo');

REVOKE ALL ON TABLE public.diseno_reclamo FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_reclamo TO authenticated;

COMMENT ON TABLE public.diseno_reclamo IS
  'Diseño 2027: the one reclamo of a promesa (rows 19 and 21 of the state table): the difference the contraparte names between what was promised and what was received. Written only by diseno_promesa_act; read only by those diseno_sees_reclamo lets read it (the person a cargo, the collaborators, the contraparte, the frozen realizador), never by the wider audience. The history row of the act holds no text.';
COMMENT ON COLUMN public.diseno_reclamo.id IS 'The reclamo.';
COMMENT ON COLUMN public.diseno_reclamo.school_id IS 'The school of the promesa. The row goes with the school.';
COMMENT ON COLUMN public.diseno_reclamo.year IS 'The year of the promesa.';
COMMENT ON COLUMN public.diseno_reclamo.promesa_id IS 'The promesa (one reclamo at most).';
COMMENT ON COLUMN public.diseno_reclamo.texto IS 'What the contraparte wrote (1 to 4000 characters).';
COMMENT ON COLUMN public.diseno_reclamo.opened_by IS 'Who opened it (live link; empty once the person is gone).';
COMMENT ON COLUMN public.diseno_reclamo.opened_by_name IS 'The name of who opened it, at the time.';
COMMENT ON COLUMN public.diseno_reclamo.opened_at IS 'When it was opened.';
COMMENT ON COLUMN public.diseno_reclamo.created_at IS 'When the row was written.';

CREATE TABLE public.diseno_reparacion (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id             integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year                  smallint NOT NULL CHECK (year >= 2027 AND year <= 2100),
  promesa_id            uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  reclamo_id            uuid NOT NULL REFERENCES public.diseno_reclamo(id) ON DELETE CASCADE,
  round_no              integer NOT NULL CHECK (round_no >= 1),
  texto                 text NOT NULL CHECK (char_length(texto) >= 1 AND char_length(texto) <= 4000),
  nueva_promesa_follows boolean NOT NULL,
  proposed_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  proposed_by_name      text NOT NULL CHECK (char_length(proposed_by_name) >= 1 AND char_length(proposed_by_name) <= 200),
  proposed_at           timestamptz NOT NULL DEFAULT now(),
  decision              text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'accepted', 'returned')),
  decision_comment      text CHECK (char_length(decision_comment) >= 1 AND char_length(decision_comment) <= 2000),
  decided_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  pending_mark          boolean GENERATED ALWAYS AS (CASE WHEN decision = 'pending' THEN true END) STORED,
  CONSTRAINT diseno_reparacion_decided CHECK ((decision = 'pending') = (decided_at IS NULL)),
  CONSTRAINT diseno_reparacion_returned_comment CHECK (decision <> 'returned' OR decision_comment IS NOT NULL),
  CONSTRAINT diseno_reparacion_round_once UNIQUE (reclamo_id, round_no),
  -- One pending reparación per reclamo: pending_mark is true while it waits
  -- for the contraparte and empty once decided; a unique key never compares
  -- empty values. A second pending one is refused with 23505.
  CONSTRAINT diseno_reparacion_one_pending UNIQUE (reclamo_id, pending_mark)
);

CREATE INDEX diseno_reparacion_promesa_idx ON public.diseno_reparacion (promesa_id);
CREATE INDEX diseno_reparacion_school_idx ON public.diseno_reparacion (school_id);
CREATE INDEX diseno_reparacion_proposed_by_idx ON public.diseno_reparacion (proposed_by);

-- What was proposed never changes (only the one decision is added), and a
-- reparación is removed only with its school.
CREATE TRIGGER diseno_reparacion_identity
  BEFORE UPDATE OR DELETE ON public.diseno_reparacion
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,school_id,year,promesa_id,reclamo_id,round_no,texto,nueva_promesa_follows,proposed_by_name,proposed_at,created_at',
    'proposed_by:profiles');

ALTER TABLE public.diseno_reparacion ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_reparacion');

REVOKE ALL ON TABLE public.diseno_reparacion FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_reparacion TO authenticated;

COMMENT ON TABLE public.diseno_reparacion IS
  'Diseño 2027: the reparaciones the realizador proposes for a reclamo (row 22), in numbered rounds, one pending at a time; the contraparte accepts one (row 23) or returns it with a comment (row 24). Written only by diseno_promesa_act; read only by those diseno_sees_reclamo lets read the reclamo.';
COMMENT ON COLUMN public.diseno_reparacion.id IS 'The reparación.';
COMMENT ON COLUMN public.diseno_reparacion.school_id IS 'The school of the promesa. The row goes with the school.';
COMMENT ON COLUMN public.diseno_reparacion.year IS 'The year of the promesa.';
COMMENT ON COLUMN public.diseno_reparacion.promesa_id IS 'The promesa (for the rule on who reads it).';
COMMENT ON COLUMN public.diseno_reparacion.reclamo_id IS 'The reclamo it answers. The row goes with it.';
COMMENT ON COLUMN public.diseno_reparacion.round_no IS 'The round (1, 2, ...).';
COMMENT ON COLUMN public.diseno_reparacion.texto IS 'How the realizador takes charge of the consequences (1 to 4000 characters).';
COMMENT ON COLUMN public.diseno_reparacion.nueva_promesa_follows IS 'Whether a new promesa follows it.';
COMMENT ON COLUMN public.diseno_reparacion.proposed_by IS 'Who proposed it (live link; empty once the person is gone).';
COMMENT ON COLUMN public.diseno_reparacion.proposed_by_name IS 'The name of who proposed it, at the time.';
COMMENT ON COLUMN public.diseno_reparacion.proposed_at IS 'When it was proposed.';
COMMENT ON COLUMN public.diseno_reparacion.decision IS 'pending, accepted or returned.';
COMMENT ON COLUMN public.diseno_reparacion.decision_comment IS 'The contraparte''s comment (required when returned), or empty.';
COMMENT ON COLUMN public.diseno_reparacion.decided_at IS 'When the contraparte decided, or empty while pending.';
COMMENT ON COLUMN public.diseno_reparacion.created_at IS 'When the row was written.';
COMMENT ON COLUMN public.diseno_reparacion.pending_mark IS 'true while pending, empty once decided (for the one-pending key).';

-- -----------------------------------------------------------------------------
-- 3. Reconocimientos
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_reconocimiento (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year        smallint NOT NULL CHECK (year >= 2027 AND year <= 2100),
  promesa_id  uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  hito_key    uuid,
  author_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(author_name) >= 1 AND char_length(author_name) <= 200),
  texto       text NOT NULL CHECK (char_length(texto) >= 1 AND char_length(texto) <= 280),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX diseno_reconocimiento_promesa_idx ON public.diseno_reconocimiento (promesa_id, created_at);
CREATE INDEX diseno_reconocimiento_school_idx ON public.diseno_reconocimiento (school_id);
CREATE INDEX diseno_reconocimiento_author_idx ON public.diseno_reconocimiento (author_id);

-- A reconocimiento never changes, and is removed only with its school.
CREATE TRIGGER diseno_reconocimiento_identity
  BEFORE UPDATE OR DELETE ON public.diseno_reconocimiento
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,school_id,year,promesa_id,hito_key,author_name,texto,created_at',
    'author_id:profiles');

ALTER TABLE public.diseno_reconocimiento ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_reconocimiento');

REVOKE ALL ON TABLE public.diseno_reconocimiento FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_reconocimiento TO authenticated;

COMMENT ON TABLE public.diseno_reconocimiento IS
  'Diseño 2027: short reconocimientos (at most 280 characters) added with the author''s name to a promesa that is «Cumplida» or «Cerrada con reparación», or to a closed hito of its terms in force. Written only by diseno_reconocimiento_add (who may: diseno_recognise_allowed_for); read by the readers of the promesa.';
COMMENT ON COLUMN public.diseno_reconocimiento.id IS 'The reconocimiento.';
COMMENT ON COLUMN public.diseno_reconocimiento.school_id IS 'The school of the promesa. The row goes with the school.';
COMMENT ON COLUMN public.diseno_reconocimiento.year IS 'The year of the promesa.';
COMMENT ON COLUMN public.diseno_reconocimiento.promesa_id IS 'The promesa.';
COMMENT ON COLUMN public.diseno_reconocimiento.hito_key IS 'The hito it recognises (the hito_key of a hito of the terms in force), or empty for the promesa.';
COMMENT ON COLUMN public.diseno_reconocimiento.author_id IS 'Who wrote it (live link; empty once the person is gone).';
COMMENT ON COLUMN public.diseno_reconocimiento.author_name IS 'The name of who wrote it, at the time.';
COMMENT ON COLUMN public.diseno_reconocimiento.texto IS 'What was written (1 to 280 characters).';
COMMENT ON COLUMN public.diseno_reconocimiento.created_at IS 'When it was written.';

-- -----------------------------------------------------------------------------
-- 4. Helpers
-- -----------------------------------------------------------------------------
-- R4-DECISIONS doubt 12, the narrower option: a promesa whose terms in force
-- still hold a hito that is not «Cerrado» takes no «Declarar cumplimiento».
-- The act function and the page both read this one function; giving it the
-- body "SELECT false" removes the rule.
CREATE FUNCTION public.diseno_cumplimiento_blocked(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.diseno_promesa pr
      JOIN public.diseno_hito h ON h.terms_id = pr.current_terms_id
     WHERE pr.id = p_promesa_id
       AND h.removed_at IS NULL
       AND h.state <> 'cerrado')
$$;

COMMENT ON FUNCTION public.diseno_cumplimiento_blocked(uuid) IS
  'Diseño 2027, internal: whether «Declarar cumplimiento» waits because a hito of the terms in force is not «Cerrado» (R4-DECISIONS doubt 12, built on the narrower option until the owner answers; the body "SELECT false" removes the rule). Read by diseno_promesa_act (55000 hitos_abiertos) and diseno_promesa_view (puede). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_cumplimiento_blocked(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Who reads a reclamo and its reparaciones (R4-DECISIONS (f), built on the
-- safer side until answered): a reader of the promesa who is its person a
-- cargo now, a collaborator of its diseño, its contraparte or its frozen
-- realizador; never the wider audience, the overseers or the providers.
CREATE FUNCTION public.diseno_sees_reclamo_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND COALESCE((
    SELECT public.diseno_can_read_promesa_for(p_person, pr.id)
       AND (public.diseno_is_a_cargo_for(p_person, pr.diseno_id)
            OR public.diseno_is_collaborator_for(p_person, pr.diseno_id)
            OR public.diseno_is_promesa_contraparte_for(p_person, pr.id)
            OR pr.final_realizador_key IS NOT DISTINCT FROM p_person)
      FROM public.diseno_promesa pr
     WHERE pr.id = p_promesa_id), false)
$$;

COMMENT ON FUNCTION public.diseno_sees_reclamo_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may read the reclamo of a promesa and its reparaciones: a reader of the promesa (diseno_can_read_promesa_for, so the switch and the tie hold) who is the person a cargo of its diseño now, a collaborator of it, its contraparte or its frozen realizador. Not the wider audience (R4-DECISIONS (f)). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_sees_reclamo_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_sees_reclamo(p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_sees_reclamo_for(auth.uid(), p_promesa_id)
$$;

COMMENT ON FUNCTION public.diseno_sees_reclamo(uuid) IS
  'Diseño 2027: whether the caller may read the reclamo of a promesa and its reparaciones (diseno_sees_reclamo_for). False alike for "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_sees_reclamo(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sees_reclamo(uuid) TO authenticated;

-- Who may add a reconocimiento to a promesa (R4-DECISIONS (a), the PRD
-- default): with the setting audience_reconocimientos true, anyone who may
-- read it; false, its contraparte only. Never an active collaborator of the
-- promesa's diseño (PRD:413, a collaborator writes nothing but comments; the
-- lead's decision, the narrower option): refused the same way as anybody
-- else not allowed. A collaborator resolved as the contraparte counts as the
-- contraparte only (diseno_is_collaborator_for), so is not refused here.
-- Nor is a person whose collaborator row survives while they are the person
-- a cargo of the diseño now (a change of person keeps collaborator rows) or
-- the contraparte stored on this promesa (a closed promesa keeps its
-- contraparte when the diseño later resolves somebody else): they keep what
-- the rule gives them in that part (send-back 1 of R4-D3). A collaborator
-- who is only also in the wider audience stays refused.
CREATE FUNCTION public.diseno_recognise_allowed_for(p_person uuid, p_promesa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL
     AND public.diseno_can_read_promesa_for(p_person, p_promesa_id)
     AND NOT EXISTS (SELECT 1
                       FROM public.diseno_promesa pr
                      WHERE pr.id = p_promesa_id
                        AND public.diseno_is_collaborator_for(p_person, pr.diseno_id)
                        AND NOT public.diseno_is_a_cargo_for(p_person, pr.diseno_id)
                        AND NOT public.diseno_is_promesa_contraparte_for(p_person, pr.id))
     AND CASE WHEN COALESCE((SELECT s.value FROM public.diseno_setting s WHERE s.key = 'audience_reconocimientos'),
                            'true'::jsonb) = 'true'::jsonb
              THEN true
              ELSE public.diseno_is_promesa_contraparte_for(p_person, p_promesa_id) END
$$;

COMMENT ON FUNCTION public.diseno_recognise_allowed_for(uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may add reconocimientos to a promesa at all: a reader of it (diseno_can_read_promesa_for) when the setting audience_reconocimientos is true (the default), else only its contraparte; never an active collaborator of its diseño (diseno_is_collaborator_for) unless that person is also the person a cargo of the diseño now (diseno_is_a_cargo_for) or the contraparte stored on the promesa (diseno_is_promesa_contraparte_for), who keep what the setting gives them; a collaborator who is only also in the wider audience stays refused. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_recognise_allowed_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_can_recognise_for(p_person uuid, p_promesa_id uuid, p_hito_key uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_recognise_allowed_for(p_person, p_promesa_id) AND COALESCE((
    SELECT CASE WHEN p_hito_key IS NULL
                THEN pr.state IN ('cumplida', 'cerrada_con_reparacion')
                ELSE EXISTS (SELECT 1
                               FROM public.diseno_hito h
                               JOIN public.diseno_promesa_terms t ON t.id = h.terms_id
                              WHERE h.terms_id = pr.current_terms_id
                                AND h.hito_key = p_hito_key
                                AND h.removed_at IS NULL
                                AND h.state = 'cerrado'
                                AND t.status = 'agreed') END
      FROM public.diseno_promesa pr
     WHERE pr.id = p_promesa_id), false)
$$;

COMMENT ON FUNCTION public.diseno_can_recognise_for(uuid, uuid, uuid) IS
  'Diseño 2027, internal: whether a given person may add a reconocimiento now: diseno_recognise_allowed_for, and the promesa «Cumplida» or «Cerrada con reparación» (no hito key) or the hito with that key «Cerrado» on the agreed terms in force. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_can_recognise_for(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Registro posterior (DD 10.3): the level of the práctica in the newest
-- registro of the promesa's subject completed after the promesa was made,
-- computed as diseno_ruta_levels computes 10.2 (the newest result of the
-- instance, the module score of the práctica / 25 rounded, 0 to 4), for the
-- people who may read the levels of the ruta (a legado reader of the diseño,
-- and the person a cargo unless the setting ruta_level_readers opens it to
-- every legado reader) and who may read the promesa.
CREATE FUNCTION public.diseno_registro_posterior_for(p_person uuid, p_promesa_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH pr AS (
    SELECT q.id, q.school_id, q.diseno_id, q.practica_key, q.made_at, d.course_year_id, d.area, cy.legacy_course_key
      FROM public.diseno_promesa q
      JOIN public.diseno d ON d.id = q.diseno_id
      LEFT JOIN public.diseno_course_year cy ON cy.id = d.course_year_id
     WHERE q.id = p_promesa_id
       AND p_person IS NOT NULL
       AND q.deleted_at IS NULL
       AND q.made_at IS NOT NULL
       AND public.diseno_can_read_promesa_for(p_person, q.id)
       AND public.diseno_can_read_legado_for(p_person, q.diseno_id)
       AND (COALESCE((SELECT st.value #>> '{}' FROM public.diseno_setting st WHERE st.key = 'ruta_level_readers'),
                     'a_cargo_only') = 'legado_readers'
            OR public.diseno_is_a_cargo_for(p_person, q.diseno_id))
  ), inst AS (
    SELECT i.id AS iid, i.template_snapshot_id AS snap, i.completed_at AS done
      FROM pr
      JOIN public.assessment_instances i ON i.school_id = pr.school_id
     WHERE i.status = 'completed'
       AND i.cancelled_at IS NULL
       AND i.assigned_at IS NOT NULL
       AND i.completed_at IS NOT NULL
       AND i.completed_at > pr.made_at
       AND ((pr.course_year_id IS NOT NULL AND pr.legacy_course_key IS NOT NULL
             AND i.course_structure_id = pr.legacy_course_key)
            OR (pr.course_year_id IS NULL
                AND EXISTS (SELECT 1 FROM public.school_via_instance_links l
                             WHERE l.instance_id = i.id AND l.school_id = pr.school_id AND l.area = pr.area)))
  ), res AS (
    SELECT DISTINCT ON (r.instance_id) r.instance_id AS iid, r.module_scores AS ms
      FROM public.assessment_instance_results r
      JOIN inst ON inst.iid = r.instance_id
     ORDER BY r.instance_id, r.calculated_at DESC NULLS LAST, r.id DESC
  ), lv AS (
    SELECT inst.done, inst.iid,
           CASE WHEN jsonb_typeof(e.value -> 'moduleScore') = 'number'
                THEN floor((e.value ->> 'moduleScore')::numeric / 25 + 0.5) END AS lvl
      FROM inst
      JOIN res ON res.iid = inst.iid
     CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(res.ms) = 'array' THEN res.ms ELSE '[]'::jsonb END) AS e(value)
     CROSS JOIN LATERAL public.diseno_snapshot_practicas(inst.snap) sp
     WHERE sp.practica_key = (SELECT pr.practica_key FROM pr)
       AND jsonb_typeof(e.value) = 'object'
       AND sp.module_id::text = lower(e.value ->> 'moduleId')
  )
  SELECT jsonb_build_object(
           'nivel', LEAST(4, GREATEST(0, lv.lvl))::smallint,
           'registered_month', date_trunc('month', lv.done AT TIME ZONE 'America/Santiago')::date)
    FROM lv
   WHERE lv.lvl IS NOT NULL
   ORDER BY lv.done DESC NULLS LAST, lv.iid DESC
   LIMIT 1
$$;

COMMENT ON FUNCTION public.diseno_registro_posterior_for(uuid, uuid) IS
  'Diseño 2027, internal: {"nivel" (0 to 4), "registered_month" (the first day of the month, Chile time)} of the práctica of a promesa in the newest completed registro of its subject (the course''s legacy course key, or the vía''s instance links) completed after the promesa was made, by the 10.2 computation of diseno_ruta_levels; NULL when there is none, or when the person may not read the promesa or the levels of the ruta (a legado reader of the diseño, and the person a cargo unless ruta_level_readers is legado_readers). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_registro_posterior_for(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_registro_posterior(p_promesa_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_registro_posterior_for(auth.uid(), p_promesa_id)
$$;

COMMENT ON FUNCTION public.diseno_registro_posterior(uuid) IS
  'Diseño 2027: «Registro posterior» of a promesa for the caller (diseno_registro_posterior_for): {"nivel", "registered_month"} or NULL, alike for "none", "does not exist", "off" and "not yours".';

REVOKE ALL ON FUNCTION public.diseno_registro_posterior(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_registro_posterior(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. The rules of the new tables
-- -----------------------------------------------------------------------------
-- The closing row and the reconocimientos: the readers of the promesa (the
-- switch and the tie are inside the helper).
CREATE POLICY diseno_promesa_closing_read ON public.diseno_promesa_closing
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id));

CREATE POLICY diseno_reconocimiento_read ON public.diseno_reconocimiento
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id));

-- The reclamo and its reparaciones: the readers of the promesa whom
-- diseno_sees_reclamo lets read them.
CREATE POLICY diseno_reclamo_read ON public.diseno_reclamo
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id) AND public.diseno_sees_reclamo(promesa_id));

CREATE POLICY diseno_reparacion_read ON public.diseno_reparacion
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id) AND public.diseno_sees_reclamo(promesa_id));

-- -----------------------------------------------------------------------------
-- 6. The act function: rows 18 to 25 open
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_promesa_act(p_promesa_id uuid, p_act text, p_expected_state text, p_expected_round integer,
                                          p_expected_terms_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_payload  jsonb := COALESCE(p_payload, '{}'::jsonb);
  p          public.diseno_promesa%ROWTYPE;
  v_terms    public.diseno_promesa_terms%ROWTYPE;
  v_c        public.diseno_condicion%ROWTYPE;
  v_about    uuid;
  v_cargo    uuid;
  v_is_rz    boolean;
  v_is_cp    boolean;
  v_is_pv    boolean;
  v_tr       public.diseno_transition%ROWTYPE;
  v_to       text;
  v_comment  text;
  v_reason   text;
  v_cid      uuid;
  v_cp       uuid;
  v_round    integer;
  v_asked    integer := 0;
  v_make     boolean := false;
  v_base     jsonb;
  v_occ      text;
  v_now      timestamptz := now();
  v_sustain  boolean;
  v_lock_d   uuid;
  r          record;
  v_is_pv_ag boolean;
  v_about_t  public.diseno_promesa_terms%ROWTYPE;
  v_h        public.diseno_hito%ROWTYPE;
  v_av       public.diseno_avance%ROWTYPE;
  v_new_t    uuid;
  v_text     text;
  v_note     text;
  v_people   text;
  v_links    jsonb;
  v_hkey     uuid;
  v_date     date;
  v_date2    date;
  v_start    date;
  v_val      jsonb;
  v_item     jsonb;
  v_prov     uuid;
  v_uuid     uuid;
  v_keys     uuid[];
  v_nivel    smallint;
  v_evid     text;
  v_at       text := to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS');
  v_id       uuid;
  v_resuelta boolean;
  v_nueva    uuid;
  v_today    date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_rc       public.diseno_reclamo%ROWTYPE;
  v_rp       public.diseno_reparacion%ROWTYPE;
  v_follows  boolean;
  v_ev       jsonb;
  v_mat      jsonb;
  v_q1       text;
  v_q2       text;
  v_q3       text;
  v_rno      integer;
BEGIN
  IF v_uid IS NULL OR p_promesa_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- The lock order every writer of a promesa or a contraparte keeps (the
  -- assign and choose acts and row 30 included): the diseño row first (FOR
  -- NO KEY UPDATE), then the promesa row. Every act, the proposal that
  -- resolves the contraparte and the replies of the contraparte included,
  -- therefore runs either wholly before or wholly after a change of the
  -- contraparte of its diseño. diseno_id never changes on a promesa, so it is
  -- read unlocked first.
  SELECT pr.diseno_id INTO v_lock_d FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  IF v_lock_d IS NOT NULL THEN
    PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE;
  END IF;
  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id FOR UPDATE;
  -- Guard 32 and "not yours": the same answer as "does not exist".
  IF NOT FOUND
     OR p.deleted_at IS NOT NULL
     OR NOT public.diseno_switch_enabled(p.school_id)
     OR NOT public.diseno_can_read_promesa_for(v_uid, p.id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  -- The terms the act is about: the open renegotiation in «En renegociación»,
  -- the terms in force otherwise. A reply to another round or other terms is
  -- stale.
  IF p.state = 'en_renegociacion' THEN
    SELECT t.id INTO v_about FROM public.diseno_promesa_terms t
     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
     ORDER BY t.terms_no DESC LIMIT 1;
  ELSE
    v_about := p.current_terms_id;
  END IF;
  IF p_expected_state IS DISTINCT FROM p.state
     OR p_expected_round IS DISTINCT FROM p.proposal_round
     OR p_expected_terms_id IS DISTINCT FROM v_about THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
  END IF;
  -- The revision the screen showed (p_payload.expected_revision), compared
  -- under the row lock: required for proponer, renegociar,
  -- declarar_cumplimiento and nueva_promesa (absent, not a number or another
  -- value: stale); for any other act, checked when given.
  IF jsonb_typeof(v_payload) = 'object'
     AND (p_act IN ('proponer', 'renegociar', 'declarar_cumplimiento', 'nueva_promesa')
          OR (v_payload ? 'expected_revision' AND jsonb_typeof(v_payload -> 'expected_revision') <> 'null'))
     AND NOT COALESCE(CASE WHEN jsonb_typeof(v_payload -> 'expected_revision') = 'number'
                           THEN (v_payload ->> 'expected_revision')::numeric = p.revision::numeric END, false) THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
  END IF;

  -- The caller's parts, from the data only.
  v_cargo := public.diseno_a_cargo_person(p.diseno_id);
  -- The realizador of an open promesa is its person a cargo now; a final
  -- promesa takes no act of the realizador but one: row 25 («Hacer una nueva
  -- promesa») from «Cerrada con reparación», by the person a cargo now of the
  -- same diseño.
  v_is_rz := COALESCE((p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                       OR (p.state = 'cerrada_con_reparacion' AND p_act = 'nueva_promesa'))
                      AND public.diseno_is_a_cargo_for(v_uid, p.diseno_id), false);
  v_is_cp := COALESCE(p.state <> 'borrador'
                      AND p.contraparte_id = v_uid
                      AND v_uid IS DISTINCT FROM v_cargo
                      AND public.diseno_has_school_tie_for(v_uid, p.school_id), false);
  v_is_pv := COALESCE(p.state <> 'borrador'
                      AND public.diseno_has_school_tie_for(v_uid, p.school_id)
                      AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                   WHERE c.terms_id = v_about AND c.removed_at IS NULL
                                     AND c.provider_key = v_uid AND c.provider_id IS NOT NULL), false);
  -- Row 28: the answer to a condición alert is given by the person named in
  -- a condición of the terms in force (the agreed ones), also while a
  -- renegotiation is open.
  v_is_pv_ag := COALESCE(p.state <> 'borrador'
                         AND public.diseno_has_school_tie_for(v_uid, p.school_id)
                         AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                      WHERE c.terms_id = p.current_terms_id AND c.removed_at IS NULL
                                        AND c.provider_key = v_uid AND c.provider_id IS NOT NULL), false);
  IF p_act = 'responder_alerta' THEN
    v_is_pv := v_is_pv_ag;
  END IF;

  SELECT t.* INTO v_tr
    FROM public.diseno_transition t
   WHERE t.from_state = p.state
     AND t.act = p_act
     AND ((t.actor_kind = 'realizador' AND v_is_rz)
          OR (t.actor_kind = 'contraparte' AND v_is_cp)
          OR (t.actor_kind = 'provider' AND v_is_pv))
   ORDER BY t.release, t.actor_kind
   LIMIT 1;
  -- Release 4 whole: rows 12 to 28 are open (the closing part adds rows 18
  -- to 25: cumplimiento, satisfacción, reclamo, reparación and the promesa
  -- born of it). Row 29 is a system step and is never reached here.
  IF NOT FOUND OR v_tr.release > 4 OR p_act = 'editar' THEN
    RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
  END IF;

  -- Guard 31: while the realizador has no active role in the school, the
  -- promesa waits in its state (the realizador's own acts cannot get here).
  IF v_cargo IS NULL OR NOT public.diseno_has_school_tie_for(v_cargo, p.school_id) THEN
    RAISE EXCEPTION 'promesa_waits' USING ERRCODE = '55000';
  END IF;

  IF jsonb_typeof(v_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;
  v_comment := NULLIF(btrim(COALESCE(v_payload ->> 'comment', '')), '');
  IF char_length(v_comment) > 2000 THEN
    RAISE EXCEPTION 'comment_too_long' USING ERRCODE = '22023';
  END IF;
  SELECT t.* INTO v_terms FROM public.diseno_promesa_terms t WHERE t.id = p.current_terms_id;
  v_round := p.proposal_round;
  v_to := v_tr.to_state;

  -- ---------------------------------------------------------------------------
  IF p_act = 'proponer' THEN
    -- Rows 1 and 9: the contraparte is resolved afresh now.
    v_cp := public.diseno_resolve_contraparte(p.diseno_id);
    IF v_cp IS NULL THEN
      RAISE EXCEPTION 'no_contraparte' USING ERRCODE = '55000';
    END IF;
    v_sustain := COALESCE((SELECT s.value FROM public.diseno_setting s WHERE s.key = 'allow_sustain_consolidado'),
                          'false'::jsonb) = 'true'::jsonb;
    IF p.nivel_partida IS NULL OR v_terms.nivel_prometido IS NULL
       OR NOT (v_terms.nivel_prometido > p.nivel_partida
               OR (v_sustain AND v_terms.nivel_prometido = 4 AND p.nivel_partida = 4)) THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    IF v_terms.fecha IS NULL OR EXTRACT(year FROM v_terms.fecha) <> p.year THEN
      RAISE EXCEPTION 'invalid_fecha' USING ERRCODE = '22023';
    END IF;
    IF btrim(COALESCE(v_terms.evidencia, '')) = '' THEN
      RAISE EXCEPTION 'evidencia_required' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.diseno_hito h WHERE h.terms_id = v_terms.id AND h.removed_at IS NULL) THEN
      RAISE EXCEPTION 'hito_required' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_hito h
                WHERE h.terms_id = v_terms.id AND h.removed_at IS NULL
                  AND (btrim(COALESCE(h.nombre, '')) = '' OR h.mes_inicio IS NULL OR h.fecha_fin IS NULL
                       OR btrim(COALESCE(h.evidencia, '')) = '')) THEN
      RAISE EXCEPTION 'hito_incomplete' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_condicion c
                WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND btrim(c.texto) = '') THEN
      RAISE EXCEPTION 'condicion_incomplete' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_condicion c
                WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL
                  AND (c.provider_id IS NULL OR NOT public.diseno_has_school_role_for(c.provider_id, p.school_id))) THEN
      RAISE EXCEPTION 'provider_not_eligible' USING ERRCODE = '22023';
    END IF;

    v_round := p.proposal_round + 1;
    UPDATE public.diseno_promesa pr
       SET state = 'propuesta',
           proposal_round = v_round,
           contraparte_id = v_cp,
           contraparte_name = left(public.diseno_person_name(v_cp), 200),
           contraparte_accepted_round = NULL,
           proposed_at = v_now,
           updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'proposed' WHERE t.id = v_terms.id;
    -- A7a: a «Cuenta conmigo» is kept only when its text and its person are
    -- those it was given to; every other condición is asked (again).
    UPDATE public.diseno_condicion c
       SET answer = 'pending', answer_comment = NULL, answered_at = NULL, answered_round = NULL
     WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL
       AND NOT (c.answer = 'cuenta_conmigo'
                AND c.agreed_texto IS NOT DISTINCT FROM c.texto
                AND c.agreed_provider_key IS NOT DISTINCT FROM c.provider_key);

    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'propose:' || p.id::text || ':' || v_round::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 6::smallint, 'diseno_promesa_propuesta', v_occ, v_cp, 'notice_email',
      'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte', 'round', v_round), false);
    FOR r IN
      SELECT c.id, c.provider_id FROM public.diseno_condicion c
       WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND c.answer = 'pending' AND c.provider_id IS NOT NULL
       ORDER BY c.created_at, c.id
    LOOP
      v_asked := v_asked + 1;
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 7::smallint, 'diseno_condicion_pedida', 'ask:' || r.id::text || ':' || v_round::text,
        r.provider_id, 'notice_email', 'provider', r.id::text,
        v_base || jsonb_build_object('to', 'provider', 'round', v_round), false);
    END LOOP;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 6::smallint, 'diseno_promesa_propuesta', v_occ,
      v_base || jsonb_build_object('to', 'collaborator', 'round', v_round));
    PERFORM public.diseno_promesa_log(p.id, 'proponer', v_uid, 'realizador', p.state, 'propuesta', NULL,
                                      jsonb_build_object('asked', v_asked));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'eliminar' THEN
    UPDATE public.diseno_promesa pr SET deleted_at = v_now, updated_at = v_now WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now
     WHERE t.promesa_id = p.id AND t.status IN ('editing', 'proposed');
    PERFORM public.diseno_promesa_log(p.id, 'eliminar', v_uid, 'realizador', p.state, 'borrador', NULL, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'aceptar' THEN
    IF p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round THEN
      RAISE EXCEPTION 'already_accepted' USING ERRCODE = '55000';
    END IF;
    UPDATE public.diseno_promesa pr
       SET contraparte_accepted_round = pr.proposal_round, updated_at = v_now
     WHERE pr.id = p.id;
    v_make := NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                           WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND c.answer <> 'cuenta_conmigo');
    v_to := CASE WHEN v_make THEN v_tr.to_state ELSE v_tr.to_state_else END;
    IF v_make THEN
      UPDATE public.diseno_promesa pr SET state = v_to, made_at = COALESCE(pr.made_at, v_now) WHERE pr.id = p.id;
      UPDATE public.diseno_promesa_terms t SET status = 'agreed', decided_at = v_now WHERE t.id = v_terms.id;
    END IF;
    PERFORM public.diseno_promesa_log(p.id, 'aceptar', v_uid, 'contraparte', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'devolver' THEN
    IF v_comment IS NULL THEN
      RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_promesa pr
       SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'editing' WHERE t.id = v_terms.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'return:' || p.id::text || ':' || v_round::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 9::smallint, 'diseno_promesa_devuelta', v_occ, v_cargo, 'notice_email',
      'realizador', p.id::text, v_base || jsonb_build_object('to', 'realizador', 'round', v_round), false);
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 9::smallint, 'diseno_promesa_devuelta', v_occ,
      v_base || jsonb_build_object('to', 'collaborator', 'round', v_round));
    PERFORM public.diseno_promesa_log(p.id, 'devolver', v_uid, 'contraparte', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act IN ('cuenta_conmigo', 'no_puedo') THEN
    -- Rows 6 and 7 («Propuesta») and rows 14 and 15 («En renegociación»):
    -- the condición is one of the terms the act is about (the open
    -- renegotiation's in «En renegociación»).
    v_cid := CASE WHEN jsonb_typeof(v_payload -> 'condicion_id') = 'string'
                  THEN public.diseno_try_uuid(v_payload ->> 'condicion_id') END;
    IF v_cid IS NULL THEN
      RAISE EXCEPTION 'condicion_required' USING ERRCODE = '22023';
    END IF;
    SELECT c.* INTO v_c FROM public.diseno_condicion c
     WHERE c.id = v_cid AND c.terms_id = v_about AND c.removed_at IS NULL
       AND c.provider_key = v_uid AND c.provider_id IS NOT NULL
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'not_your_condicion' USING ERRCODE = '22023';
    END IF;
    IF p_act = 'cuenta_conmigo' THEN
      IF v_c.answer <> 'pending' THEN
        RAISE EXCEPTION 'condicion_not_pending' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_condicion c
         SET answer = 'cuenta_conmigo', answer_comment = v_comment, answered_at = v_now, answered_round = v_round,
             agreed_texto = c.texto, agreed_provider_key = c.provider_key
       WHERE c.id = v_c.id;
      IF p.state = 'en_renegociacion' THEN
        -- Row 14: the new terms are agreed only when the contraparte accepted
        -- this round, is a valid contraparte now, and every condición of the
        -- new terms is «Cuenta conmigo» (A7a); otherwise it stays.
        v_make := p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round
                  AND NOT public.diseno_promesa_needs_contraparte(p.id)
                  AND NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                                   WHERE c.terms_id = v_about AND c.removed_at IS NULL
                                     AND c.answer <> 'cuenta_conmigo');
        v_to := CASE WHEN v_make THEN v_tr.to_state ELSE v_tr.to_state_else END;
        IF v_make THEN
          PERFORM public.diseno_renegotiation_agree(p.id, v_about);
        ELSE
          UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
        END IF;
      ELSE
        -- Row 6, with row 29: it is made only when the contraparte accepted
        -- this round AND that acceptance is by a valid contraparte now. While
        -- the promesa «necesita contraparte» (the stored contraparte is gone,
        -- lost the tie, or is now its person a cargo) the acceptance on file
        -- does not count: it stays «Propuesta» and waits for the acceptance of
        -- a valid contraparte.
        v_make := p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round
                  AND NOT public.diseno_promesa_needs_contraparte(p.id)
                  AND NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                                   WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL
                                     AND c.answer <> 'cuenta_conmigo');
        v_to := CASE WHEN v_make THEN v_tr.to_state ELSE v_tr.to_state_else END;
        IF v_make THEN
          UPDATE public.diseno_promesa pr
             SET state = v_to, made_at = COALESCE(pr.made_at, v_now), updated_at = v_now
           WHERE pr.id = p.id;
          UPDATE public.diseno_promesa_terms t SET status = 'agreed', decided_at = v_now WHERE t.id = v_terms.id;
        ELSE
          UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
        END IF;
      END IF;
    ELSE
      IF v_comment IS NULL THEN
        RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_condicion c
         SET answer = 'no_puedo', answer_comment = v_comment, answered_at = v_now, answered_round = v_round
       WHERE c.id = v_c.id;
      IF p.state = 'en_renegociacion' THEN
        -- Row 15: the renegotiation ends; the old terms stand (A7a).
        UPDATE public.diseno_promesa pr
           SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
         WHERE pr.id = p.id;
        UPDATE public.diseno_promesa_terms t SET status = 'declined', decided_at = v_now WHERE t.id = v_about;
      ELSE
        UPDATE public.diseno_promesa pr
           SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
         WHERE pr.id = p.id;
        UPDATE public.diseno_promesa_terms t SET status = 'editing' WHERE t.id = v_terms.id;
      END IF;
    END IF;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 8::smallint, 'diseno_condicion_respondida',
      'answer:' || v_c.id::text || ':' || v_round::text || ':' || p_act,
      v_cargo, 'notice_email', 'realizador', p.id::text,
      v_base || jsonb_build_object('to', 'realizador', 'answer', p_act, 'provider_name', v_c.provider_name), false);
    -- Event 16: a «No puedo» ends a renegotiation; the realizador is told.
    IF p.state = 'en_renegociacion' AND p_act = 'no_puedo' THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 16::smallint, 'diseno_renegociacion', 'reneg:' || v_about::text || ':no_puedo',
        v_cargo, 'notice_email', 'realizador', p.id::text,
        v_base || jsonb_build_object('to', 'realizador', 'kind', 'respuesta', 'answer', 'no_puedo'), false);
    END IF;
    PERFORM public.diseno_promesa_log(p.id, p_act, v_uid, 'provider', p.state, v_to, v_comment,
                                      jsonb_build_object('condicion_key', v_c.condicion_key));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'retirar' THEN
    UPDATE public.diseno_promesa pr
       SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'editing' WHERE t.id = v_terms.id;
    PERFORM public.diseno_promesa_log(p.id, 'retirar', v_uid, 'realizador', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'revocar' THEN
    v_reason := NULLIF(btrim(COALESCE(v_payload ->> 'reason', '')), '');
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_reason) > 2000 THEN
      RAISE EXCEPTION 'comment_too_long' USING ERRCODE = '22023';
    END IF;
    -- An open renegotiation is abandoned; the realizador and the communities
    -- are frozen.
    UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now
     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status IN ('editing', 'proposed');
    UPDATE public.diseno_promesa pr
       SET state = v_to,
           final_realizador_key = v_uid,
           final_realizador_id = v_uid,
           final_realizador_name = left(public.diseno_person_name(v_uid), 200),
           final_community_ids = public.diseno_person_communities(v_uid, p.school_id),
           closed_at = v_now,
           updated_at = v_now
     WHERE pr.id = p.id;
    -- The closing row of a revoked promesa holds only its reason (it goes to
    -- the next year's legado).
    INSERT INTO public.diseno_promesa_closing (promesa_id, school_id, year, revoke_reason, revoked_at)
    VALUES (p.id, p.school_id, p.year, v_reason, v_now);
    PERFORM public.diseno_promesa_log(p.id, 'revocar', v_uid, 'realizador', p.state, v_to, v_reason, NULL);

    -- Event 17: the contraparte, the providers (notice and email), the
    -- audience (notice); the collaborators through the hook.
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'revoke:' || p.id::text;
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 17::smallint, 'diseno_promesa_revocada', v_occ, p.contraparte_id, 'notice_email',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte'), false);
    END IF;
    FOR r IN
      SELECT DISTINCT ON (c.provider_id) c.id, c.provider_id
        FROM public.diseno_condicion c
       WHERE c.terms_id = v_terms.id AND c.removed_at IS NULL AND c.provider_id IS NOT NULL
       ORDER BY c.provider_id, c.created_at, c.id
    LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 17::smallint, 'diseno_promesa_revocada', v_occ, r.provider_id, 'notice_email',
        'provider', r.id::text, v_base || jsonb_build_object('to', 'provider'), false);
    END LOOP;
    FOR r IN SELECT a.person_id FROM public.diseno_promesa_audience(p.id) a ORDER BY a.person_id LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 17::smallint, 'diseno_promesa_revocada', v_occ, r.person_id, 'notice',
        'audience', p.id::text, v_base || jsonb_build_object('to', 'audience'), false);
    END LOOP;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 17::smallint, 'diseno_promesa_revocada', v_occ, v_base || jsonb_build_object('to', 'collaborator'));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'renegociar' THEN
    -- Row 12: new terms are proposed while the agreed ones stand. The payload
    -- carries the whole new terms, every key required: reason, nivel_prometido,
    -- fecha, evidencia, condiciones and hitos (elements as in
    -- diseno_promesa_save; a key names a condición or a hito of the terms in
    -- force, so A7a and the hito rule of the data design can follow it).
    IF EXISTS (SELECT 1 FROM public.diseno_promesa_terms t
                WHERE t.promesa_id = p.id AND t.status IN ('editing', 'proposed')) THEN
      RAISE EXCEPTION 'renegotiation_open' USING ERRCODE = '55000';
    END IF;
    v_reason := NULLIF(btrim(COALESCE(CASE WHEN jsonb_typeof(v_payload -> 'reason') = 'string'
                                           THEN v_payload ->> 'reason' END, '')), '');
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_reason) > 4000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    v_sustain := COALESCE((SELECT s.value FROM public.diseno_setting s WHERE s.key = 'allow_sustain_consolidado'),
                          'false'::jsonb) = 'true'::jsonb;
    v_val := v_payload -> 'nivel_prometido';
    IF jsonb_typeof(v_val) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    IF (v_val #>> '{}')::numeric <> trunc((v_val #>> '{}')::numeric)
       OR (v_val #>> '{}')::numeric < 1 OR (v_val #>> '{}')::numeric > 4 THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    v_nivel := (v_val #>> '{}')::smallint;
    IF p.nivel_partida IS NULL
       OR NOT (v_nivel > p.nivel_partida OR (v_sustain AND v_nivel = 4 AND p.nivel_partida = 4)) THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    v_date := CASE WHEN jsonb_typeof(v_payload -> 'fecha') = 'string' THEN public.diseno_try_date(v_payload ->> 'fecha') END;
    IF v_date IS NULL OR EXTRACT(year FROM v_date) <> p.year THEN
      RAISE EXCEPTION 'invalid_fecha' USING ERRCODE = '22023';
    END IF;
    v_evid := CASE WHEN jsonb_typeof(v_payload -> 'evidencia') = 'string' THEN v_payload ->> 'evidencia' END;
    IF btrim(COALESCE(v_evid, '')) = '' THEN
      RAISE EXCEPTION 'evidencia_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_evid) > 4000 THEN
      RAISE EXCEPTION 'invalid_evidencia' USING ERRCODE = '22023';
    END IF;

    -- The hitos: at least one, at most 30, each complete, dates in the year.
    v_val := v_payload -> 'hitos';
    IF jsonb_typeof(v_val) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(v_val) = 0 THEN
      RAISE EXCEPTION 'hito_required' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(v_val) > 30 THEN
      RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
    END IF;
    v_keys := '{}'::uuid[];
    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_val) AS x(value) LOOP
      IF jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_object_keys(v_item) AS y(k)
                  WHERE y.k NOT IN ('hito_key', 'nombre', 'mes_inicio', 'fecha_fin', 'evidencia'))
         OR (v_item ? 'nombre' AND jsonb_typeof(v_item -> 'nombre') NOT IN ('string', 'null'))
         OR (v_item ? 'evidencia' AND jsonb_typeof(v_item -> 'evidencia') NOT IN ('string', 'null'))
         OR (v_item ? 'mes_inicio' AND jsonb_typeof(v_item -> 'mes_inicio') NOT IN ('string', 'null'))
         OR (v_item ? 'fecha_fin' AND jsonb_typeof(v_item -> 'fecha_fin') NOT IN ('string', 'null')) THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
      IF btrim(COALESCE(v_item ->> 'nombre', '')) = '' OR btrim(COALESCE(v_item ->> 'evidencia', '')) = ''
         OR (v_item ->> 'mes_inicio') IS NULL OR (v_item ->> 'fecha_fin') IS NULL THEN
        RAISE EXCEPTION 'hito_incomplete' USING ERRCODE = '22023';
      END IF;
      IF char_length(v_item ->> 'nombre') > 300 OR char_length(v_item ->> 'evidencia') > 2000 THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
      v_text := v_item ->> 'mes_inicio';
      v_start := CASE WHEN v_text ~ '^[0-9]{4}-[0-9]{2}$' THEN public.diseno_try_date(v_text || '-01')
                      ELSE public.diseno_try_date(v_text) END;
      v_date2 := public.diseno_try_date(v_item ->> 'fecha_fin');
      IF v_start IS NULL OR v_date2 IS NULL
         OR EXTRACT(year FROM v_start) <> p.year OR EXTRACT(year FROM v_date2) <> p.year
         OR make_date(EXTRACT(year FROM v_start)::integer, EXTRACT(month FROM v_start)::integer, 1) > v_date2 THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_item -> 'hito_key') = 'string' THEN
        v_uuid := public.diseno_try_uuid(v_item ->> 'hito_key');
        IF v_uuid IS NULL OR v_uuid = ANY (v_keys) THEN
          RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.diseno_hito h
                        WHERE h.terms_id = p.current_terms_id AND h.hito_key = v_uuid AND h.removed_at IS NULL) THEN
          RAISE EXCEPTION 'unknown_hito' USING ERRCODE = '22023';
        END IF;
        v_keys := v_keys || v_uuid;
      ELSIF v_item ? 'hito_key' AND jsonb_typeof(v_item -> 'hito_key') <> 'null' THEN
        RAISE EXCEPTION 'invalid_hitos' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    -- The condiciones: at most 20, each with a text and a person with an
    -- active role at the school who is not the caller.
    v_val := v_payload -> 'condiciones';
    IF jsonb_typeof(v_val) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(v_val) > 20 THEN
      RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
    END IF;
    v_keys := '{}'::uuid[];
    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_val) AS x(value) LOOP
      IF jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_object_keys(v_item) AS y(k) WHERE y.k NOT IN ('condicion_key', 'texto', 'provider_id'))
         OR (v_item ? 'texto' AND jsonb_typeof(v_item -> 'texto') NOT IN ('string', 'null'))
         OR char_length(COALESCE(v_item ->> 'texto', '')) > 2000 THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
      IF btrim(COALESCE(v_item ->> 'texto', '')) = '' THEN
        RAISE EXCEPTION 'condicion_incomplete' USING ERRCODE = '22023';
      END IF;
      v_prov := CASE WHEN jsonb_typeof(v_item -> 'provider_id') = 'string'
                     THEN public.diseno_try_uuid(v_item ->> 'provider_id') END;
      IF v_prov IS NULL THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
      IF v_prov = v_uid OR NOT public.diseno_has_school_role_for(v_prov, p.school_id) THEN
        RAISE EXCEPTION 'provider_not_eligible' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_item -> 'condicion_key') = 'string' THEN
        v_uuid := public.diseno_try_uuid(v_item ->> 'condicion_key');
        IF v_uuid IS NULL OR v_uuid = ANY (v_keys) THEN
          RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                        WHERE c.terms_id = p.current_terms_id AND c.condicion_key = v_uuid AND c.removed_at IS NULL) THEN
          RAISE EXCEPTION 'unknown_condicion' USING ERRCODE = '22023';
        END IF;
        v_keys := v_keys || v_uuid;
      ELSIF v_item ? 'condicion_key' AND jsonb_typeof(v_item -> 'condicion_key') <> 'null' THEN
        RAISE EXCEPTION 'invalid_condiciones' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    -- The new terms, proposed; a new round, no acceptance yet.
    v_round := p.proposal_round + 1;
    INSERT INTO public.diseno_promesa_terms
      (promesa_id, school_id, year, terms_no, kind, nivel_prometido, fecha, evidencia, reason, status, created_by)
    VALUES
      (p.id, p.school_id, p.year,
       (SELECT max(t.terms_no) + 1 FROM public.diseno_promesa_terms t WHERE t.promesa_id = p.id),
       'renegotiation', v_nivel, v_date, v_evid, v_reason, 'proposed', v_uid)
    RETURNING id INTO v_new_t;
    -- A7a: a condición of the terms in force keeps its «Cuenta conmigo» only
    -- when its text and its person are those it was given to; every other
    -- condición (changed, or new) is asked.
    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_payload -> 'condiciones') AS x(value) LOOP
      v_prov := public.diseno_try_uuid(v_item ->> 'provider_id');
      v_text := v_item ->> 'texto';
      v_uuid := CASE WHEN jsonb_typeof(v_item -> 'condicion_key') = 'string'
                     THEN public.diseno_try_uuid(v_item ->> 'condicion_key') END;
      IF v_uuid IS NULL THEN
        INSERT INTO public.diseno_condicion
          (terms_id, promesa_id, school_id, year, texto, provider_id, provider_key, provider_name)
        VALUES (v_new_t, p.id, p.school_id, p.year, v_text, v_prov, v_prov, left(public.diseno_person_name(v_prov), 200));
      ELSE
        SELECT c.* INTO v_c FROM public.diseno_condicion c
         WHERE c.terms_id = p.current_terms_id AND c.condicion_key = v_uuid AND c.removed_at IS NULL;
        IF v_c.answer = 'cuenta_conmigo'
           AND v_c.agreed_texto IS NOT DISTINCT FROM v_text
           AND v_c.agreed_provider_key IS NOT DISTINCT FROM v_prov THEN
          INSERT INTO public.diseno_condicion
            (terms_id, promesa_id, school_id, year, condicion_key, texto, provider_id, provider_key, provider_name,
             answer, answer_comment, answered_at, answered_round, agreed_texto, agreed_provider_key)
          VALUES (v_new_t, p.id, p.school_id, p.year, v_uuid, v_text, v_prov, v_prov,
                  left(public.diseno_person_name(v_prov), 200), 'cuenta_conmigo', v_c.answer_comment,
                  COALESCE(v_c.answered_at, v_now), v_c.answered_round, v_c.agreed_texto, v_c.agreed_provider_key);
        ELSE
          INSERT INTO public.diseno_condicion
            (terms_id, promesa_id, school_id, year, condicion_key, texto, provider_id, provider_key, provider_name,
             agreed_texto, agreed_provider_key)
          VALUES (v_new_t, p.id, p.school_id, p.year, v_uuid, v_text, v_prov, v_prov,
                  left(public.diseno_person_name(v_prov), 200), v_c.agreed_texto, v_c.agreed_provider_key);
        END IF;
      END IF;
    END LOOP;
    FOR v_item IN SELECT x.value FROM jsonb_array_elements(v_payload -> 'hitos') AS x(value) LOOP
      v_text := v_item ->> 'mes_inicio';
      v_start := CASE WHEN v_text ~ '^[0-9]{4}-[0-9]{2}$' THEN public.diseno_try_date(v_text || '-01')
                      ELSE public.diseno_try_date(v_text) END;
      v_start := make_date(EXTRACT(year FROM v_start)::integer, EXTRACT(month FROM v_start)::integer, 1);
      v_uuid := CASE WHEN jsonb_typeof(v_item -> 'hito_key') = 'string'
                     THEN public.diseno_try_uuid(v_item ->> 'hito_key') END;
      INSERT INTO public.diseno_hito
        (terms_id, promesa_id, school_id, year, hito_key, nombre, mes_inicio, fecha_fin, evidencia)
      VALUES (v_new_t, p.id, p.school_id, p.year, COALESCE(v_uuid, gen_random_uuid()), v_item ->> 'nombre', v_start,
              public.diseno_try_date(v_item ->> 'fecha_fin'), v_item ->> 'evidencia');
    END LOOP;
    UPDATE public.diseno_promesa pr
       SET state = v_to, proposal_round = v_round, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;

    -- Event 16 (proposed) to the contraparte; event 7 to each person asked.
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 16::smallint, 'diseno_renegociacion', 'reneg:' || v_new_t::text, p.contraparte_id, 'notice_email',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte', 'kind', 'propuesta'), false);
    END IF;
    FOR r IN
      SELECT c.id, c.provider_id FROM public.diseno_condicion c
       WHERE c.terms_id = v_new_t AND c.removed_at IS NULL AND c.answer = 'pending' AND c.provider_id IS NOT NULL
       ORDER BY c.created_at, c.id
    LOOP
      v_asked := v_asked + 1;
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 7::smallint, 'diseno_condicion_pedida', 'ask:' || r.id::text || ':' || v_round::text,
        r.provider_id, 'notice_email', 'provider', r.id::text,
        v_base || jsonb_build_object('to', 'provider', 'round', v_round), false);
    END LOOP;
    PERFORM public.diseno_promesa_log(p.id, 'renegociar', v_uid, 'realizador', p.state, v_to, NULL,
                                      jsonb_build_object('asked', v_asked,
                                                         'renegotiation_terms_no',
                                                         (SELECT t.terms_no FROM public.diseno_promesa_terms t
                                                           WHERE t.id = v_new_t)));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'aceptar_renegociacion' THEN
    -- Row 13: the contraparte accepts the open renegotiation; it is agreed at
    -- once when every condición of the new terms is «Cuenta conmigo» (A7a),
    -- else the acceptance is recorded and it waits for the providers.
    IF v_about IS NULL THEN
      RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
    END IF;
    IF p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round THEN
      RAISE EXCEPTION 'already_accepted' USING ERRCODE = '55000';
    END IF;
    UPDATE public.diseno_promesa pr
       SET contraparte_accepted_round = pr.proposal_round, updated_at = v_now
     WHERE pr.id = p.id;
    v_make := NOT EXISTS (SELECT 1 FROM public.diseno_condicion c
                           WHERE c.terms_id = v_about AND c.removed_at IS NULL AND c.answer <> 'cuenta_conmigo');
    v_to := CASE WHEN v_make THEN v_tr.to_state ELSE v_tr.to_state_else END;
    IF v_make THEN
      PERFORM public.diseno_renegotiation_agree(p.id, v_about);
    END IF;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 16::smallint, 'diseno_renegociacion', 'reneg:' || v_about::text || ':answer',
      v_cargo, 'notice_email', 'realizador', p.id::text,
      v_base || jsonb_build_object('to', 'realizador', 'kind', 'respuesta', 'answer', 'aceptada'), false);
    PERFORM public.diseno_promesa_log(p.id, 'aceptar_renegociacion', v_uid, 'contraparte', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'rechazar_renegociacion' THEN
    -- Row 16: the contraparte refuses; the old terms stand.
    IF v_about IS NULL THEN
      RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
    END IF;
    IF v_comment IS NULL THEN
      RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_promesa pr
       SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'declined', decided_at = v_now WHERE t.id = v_about;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    -- Its own occurrence: an acceptance recorded earlier for these same terms
    -- (a provider still pending) holds ':answer', and the ledger keeps the
    -- first row of a key, so a shared key would lose this notice.
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 16::smallint, 'diseno_renegociacion', 'reneg:' || v_about::text || ':answer:rechazada',
      v_cargo, 'notice_email', 'realizador', p.id::text,
      v_base || jsonb_build_object('to', 'realizador', 'kind', 'respuesta', 'answer', 'rechazada'), false);
    PERFORM public.diseno_promesa_log(p.id, 'rechazar_renegociacion', v_uid, 'contraparte', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'retirar_renegociacion' THEN
    -- Row 17: the realizador withdraws the open renegotiation; the old terms
    -- stand. No notice (PRD 10 names none).
    IF v_about IS NULL THEN
      RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
    END IF;
    UPDATE public.diseno_promesa pr
       SET state = v_to, contraparte_accepted_round = NULL, updated_at = v_now
     WHERE pr.id = p.id;
    UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now WHERE t.id = v_about;
    PERFORM public.diseno_promesa_log(p.id, 'retirar_renegociacion', v_uid, 'realizador', p.state, v_to, v_comment, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'avance' THEN
    -- Row 26: a dated note with links, perhaps about one hito of the terms in
    -- force. Event 14 to the contraparte and the collaborators (notice only).
    v_text := CASE WHEN jsonb_typeof(v_payload -> 'texto') = 'string' THEN btrim(v_payload ->> 'texto') END;
    IF v_text IS NULL OR v_text = '' THEN
      RAISE EXCEPTION 'texto_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_text) > 4000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    v_links := CASE WHEN v_payload ? 'links' AND jsonb_typeof(v_payload -> 'links') <> 'null'
                    THEN v_payload -> 'links' ELSE '[]'::jsonb END;
    IF NOT public.diseno_links_valid(v_links, false) THEN
      RAISE EXCEPTION 'invalid_links' USING ERRCODE = '22023';
    END IF;
    v_hkey := NULL;
    IF v_payload ? 'hito_key' AND jsonb_typeof(v_payload -> 'hito_key') <> 'null' THEN
      v_hkey := CASE WHEN jsonb_typeof(v_payload -> 'hito_key') = 'string'
                     THEN public.diseno_try_uuid(v_payload ->> 'hito_key') END;
      IF v_hkey IS NULL OR NOT EXISTS (SELECT 1 FROM public.diseno_hito h
                                        WHERE h.terms_id = p.current_terms_id AND h.hito_key = v_hkey
                                          AND h.removed_at IS NULL) THEN
        RAISE EXCEPTION 'unknown_hito' USING ERRCODE = '22023';
      END IF;
    END IF;
    INSERT INTO public.diseno_avance (school_id, year, promesa_id, hito_key, texto, links, author_id, author_name)
    VALUES (p.school_id, p.year, p.id, v_hkey, v_text, v_links, v_uid, left(public.diseno_person_name(v_uid), 200))
    RETURNING id INTO v_id;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'avance:' || v_id::text;
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 14::smallint, 'diseno_avance', v_occ, p.contraparte_id, 'notice',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte'), false);
    END IF;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 14::smallint, 'diseno_avance', v_occ, v_base || jsonb_build_object('to', 'collaborator'));
    PERFORM public.diseno_promesa_log(p.id, 'avance', v_uid, 'realizador', p.state, v_to, NULL,
                                      jsonb_build_object('avance_id', v_id, 'hito_key', v_hkey));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'declarar_hito' THEN
    -- Row 26 and the hito cycle: a hito of the terms in force, pendiente or
    -- devuelto, is declared with a note and at least one link. Event 13
    -- (declarado) to the contraparte.
    v_hkey := CASE WHEN jsonb_typeof(v_payload -> 'hito_key') = 'string'
                   THEN public.diseno_try_uuid(v_payload ->> 'hito_key') END;
    IF v_hkey IS NOT NULL THEN
      SELECT h.* INTO v_h FROM public.diseno_hito h
       WHERE h.terms_id = p.current_terms_id AND h.hito_key = v_hkey AND h.removed_at IS NULL
         FOR UPDATE;
    END IF;
    IF v_hkey IS NULL OR v_h.id IS NULL THEN
      RAISE EXCEPTION 'unknown_hito' USING ERRCODE = '22023';
    END IF;
    IF v_h.state NOT IN ('pendiente', 'devuelto') THEN
      RAISE EXCEPTION 'hito_not_open' USING ERRCODE = '55000';
    END IF;
    v_note := CASE WHEN jsonb_typeof(v_payload -> 'note') = 'string' THEN btrim(v_payload ->> 'note') END;
    IF v_note IS NULL OR v_note = '' THEN
      RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_note) > 4000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    v_links := v_payload -> 'links';
    IF v_links IS NULL OR jsonb_typeof(v_links) = 'null'
       OR (jsonb_typeof(v_links) = 'array' AND jsonb_array_length(v_links) = 0) THEN
      RAISE EXCEPTION 'links_required' USING ERRCODE = '22023';
    END IF;
    IF NOT public.diseno_links_valid(v_links, false) THEN
      RAISE EXCEPTION 'invalid_links' USING ERRCODE = '22023';
    END IF;
    v_people := NULL;
    IF v_payload ? 'people_named' AND jsonb_typeof(v_payload -> 'people_named') <> 'null' THEN
      IF jsonb_typeof(v_payload -> 'people_named') <> 'string' THEN
        RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
      END IF;
      v_people := NULLIF(btrim(v_payload ->> 'people_named'), '');
      IF char_length(v_people) > 1000 THEN
        RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
      END IF;
    END IF;
    UPDATE public.diseno_hito h
       SET state = 'cumplimiento_declarado', declared_at = v_now, declared_note = v_note, declared_links = v_links,
           people_named = v_people
     WHERE h.id = v_h.id;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 13::smallint, 'diseno_hito',
        'hito:' || v_hkey::text || ':' || p.current_terms_id::text || ':declarar_hito:' || v_at,
        p.contraparte_id, 'notice_email', 'promesa_contraparte', p.id::text,
        v_base || jsonb_build_object('to', 'contraparte', 'kind', 'declarado'), false);
    END IF;
    PERFORM public.diseno_promesa_log(p.id, 'declarar_hito', v_uid, 'realizador', p.state, v_to, NULL,
                                      jsonb_build_object('hito_key', v_hkey));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'alerta_condicion' THEN
    -- Row 26: «Esta condición no se está cumpliendo», on a condición of the
    -- terms in force (agreed). The comment and the time are the history row;
    -- the state is the condición's alert_state. Event 15 to the provider and
    -- the contraparte.
    v_cid := CASE WHEN jsonb_typeof(v_payload -> 'condicion_id') = 'string'
                  THEN public.diseno_try_uuid(v_payload ->> 'condicion_id') END;
    IF v_cid IS NULL THEN
      RAISE EXCEPTION 'condicion_required' USING ERRCODE = '22023';
    END IF;
    SELECT c.* INTO v_c FROM public.diseno_condicion c
      JOIN public.diseno_promesa_terms t ON t.id = c.terms_id
     WHERE c.id = v_cid AND c.terms_id = p.current_terms_id AND c.removed_at IS NULL AND t.status = 'agreed'
       FOR UPDATE OF c;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown_condicion' USING ERRCODE = '22023';
    END IF;
    IF v_comment IS NULL THEN
      RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
    END IF;
    IF v_c.alert_state = 'not_met' THEN
      RAISE EXCEPTION 'alert_open' USING ERRCODE = '55000';
    END IF;
    UPDATE public.diseno_condicion c SET alert_state = 'not_met' WHERE c.id = v_c.id;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'alert:' || v_c.id::text || ':' || v_at;
    IF v_c.provider_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 15::smallint, 'diseno_condicion_alerta', v_occ, v_c.provider_id, 'notice_email',
        'provider', v_c.id::text, v_base || jsonb_build_object('to', 'provider'), false);
    END IF;
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 15::smallint, 'diseno_condicion_alerta', v_occ, p.contraparte_id, 'notice_email',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte'), false);
    END IF;
    PERFORM public.diseno_promesa_log(p.id, 'alerta_condicion', v_uid, 'realizador', p.state, v_to, v_comment,
                                      jsonb_build_object('condicion_id', v_c.id));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'dicha_ante_claustro' THEN
    -- Row 26: the date it was said before the staff, a date of its year.
    v_date := CASE WHEN jsonb_typeof(v_payload -> 'fecha') = 'string' THEN public.diseno_try_date(v_payload ->> 'fecha') END;
    IF v_date IS NULL OR EXTRACT(year FROM v_date) <> p.year THEN
      RAISE EXCEPTION 'invalid_fecha' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_promesa pr SET dicha_ante_claustro = v_date, updated_at = v_now WHERE pr.id = p.id;
    PERFORM public.diseno_promesa_log(p.id, 'dicha_ante_claustro', v_uid, 'realizador', p.state, v_to, NULL,
                                      jsonb_build_object('fecha', v_date));

  -- ---------------------------------------------------------------------------
  ELSIF p_act IN ('hito_satisfaccion', 'hito_devolver') THEN
    -- Row 27: the contraparte closes a declared hito with a reconocimiento
    -- (event 13 reconocido: the realizador, and the audience by notice) or
    -- returns it with a comment (event 13 devuelto: the realizador).
    v_hkey := CASE WHEN jsonb_typeof(v_payload -> 'hito_key') = 'string'
                   THEN public.diseno_try_uuid(v_payload ->> 'hito_key') END;
    IF v_hkey IS NOT NULL THEN
      SELECT h.* INTO v_h FROM public.diseno_hito h
       WHERE h.terms_id = p.current_terms_id AND h.hito_key = v_hkey AND h.removed_at IS NULL
         FOR UPDATE;
    END IF;
    IF v_hkey IS NULL OR v_h.id IS NULL THEN
      RAISE EXCEPTION 'unknown_hito' USING ERRCODE = '22023';
    END IF;
    IF v_h.state <> 'cumplimiento_declarado' THEN
      RAISE EXCEPTION 'hito_not_declared' USING ERRCODE = '55000';
    END IF;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    IF p_act = 'hito_satisfaccion' THEN
      v_text := CASE WHEN jsonb_typeof(v_payload -> 'reconocimiento') = 'string'
                     THEN btrim(v_payload ->> 'reconocimiento') END;
      IF v_text IS NULL OR v_text = '' THEN
        RAISE EXCEPTION 'reconocimiento_required' USING ERRCODE = '22023';
      END IF;
      IF char_length(v_text) > 2000 THEN
        RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_hito h SET state = 'cerrado', reconocimiento = v_text, closed_at = v_now WHERE h.id = v_h.id;
      v_occ := 'hito:' || v_hkey::text || ':' || p.current_terms_id::text || ':hito_satisfaccion:' || v_at;
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 13::smallint, 'diseno_hito', v_occ, v_cargo, 'notice_email', 'realizador', p.id::text,
        v_base || jsonb_build_object('to', 'realizador', 'kind', 'reconocido'), false);
      FOR r IN SELECT a.person_id FROM public.diseno_promesa_audience(p.id) a ORDER BY a.person_id LOOP
        PERFORM public.diseno_notice_enqueue(
          p.school_id, 13::smallint, 'diseno_hito', v_occ, r.person_id, 'notice', 'audience', p.id::text,
          v_base || jsonb_build_object('to', 'audience', 'kind', 'reconocido'), false);
      END LOOP;
      PERFORM public.diseno_promesa_log(p.id, 'hito_satisfaccion', v_uid, 'contraparte', p.state, v_to, NULL,
                                        jsonb_build_object('hito_key', v_hkey));
    ELSE
      IF v_comment IS NULL THEN
        RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_hito h SET state = 'devuelto', returned_comment = v_comment WHERE h.id = v_h.id;
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 13::smallint, 'diseno_hito',
        'hito:' || v_hkey::text || ':' || p.current_terms_id::text || ':hito_devolver:' || v_at,
        v_cargo, 'notice_email', 'realizador', p.id::text,
        v_base || jsonb_build_object('to', 'realizador', 'kind', 'devuelto'), false);
      PERFORM public.diseno_promesa_log(p.id, 'hito_devolver', v_uid, 'contraparte', p.state, v_to, v_comment,
                                        jsonb_build_object('hito_key', v_hkey));
    END IF;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'responder_avance' THEN
    -- Row 27: the contraparte answers an avance once. No notice.
    v_uuid := CASE WHEN jsonb_typeof(v_payload -> 'avance_id') = 'string'
                   THEN public.diseno_try_uuid(v_payload ->> 'avance_id') END;
    IF v_uuid IS NOT NULL THEN
      SELECT av.* INTO v_av FROM public.diseno_avance av
       WHERE av.id = v_uuid AND av.promesa_id = p.id
         FOR UPDATE;
    END IF;
    IF v_uuid IS NULL OR v_av.id IS NULL THEN
      RAISE EXCEPTION 'unknown_avance' USING ERRCODE = '22023';
    END IF;
    IF v_av.answered_at IS NOT NULL THEN
      RAISE EXCEPTION 'already_answered' USING ERRCODE = '55000';
    END IF;
    IF v_comment IS NULL THEN
      RAISE EXCEPTION 'answer_required' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_avance av
       SET answer_text = v_comment, answered_by = v_uid,
           answered_by_name = left(public.diseno_person_name(v_uid), 200), answered_at = v_now
     WHERE av.id = v_av.id;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    PERFORM public.diseno_promesa_log(p.id, 'responder_avance', v_uid, 'contraparte', p.state, v_to, NULL,
                                      jsonb_build_object('avance_id', v_av.id));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'responder_alerta' THEN
    -- Row 28: the person named in a condición of the terms in force answers
    -- its open alert: «Resuelta» (resolved) or not (it stays open). No notice.
    v_cid := CASE WHEN jsonb_typeof(v_payload -> 'condicion_id') = 'string'
                  THEN public.diseno_try_uuid(v_payload ->> 'condicion_id') END;
    IF v_cid IS NULL THEN
      RAISE EXCEPTION 'condicion_required' USING ERRCODE = '22023';
    END IF;
    SELECT c.* INTO v_c FROM public.diseno_condicion c
     WHERE c.id = v_cid AND c.terms_id = p.current_terms_id AND c.removed_at IS NULL
       FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown_condicion' USING ERRCODE = '22023';
    END IF;
    IF v_c.provider_key IS DISTINCT FROM v_uid OR v_c.provider_id IS NULL THEN
      RAISE EXCEPTION 'not_your_condicion' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_payload -> 'resuelta') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
    END IF;
    v_resuelta := (v_payload ->> 'resuelta')::boolean;
    IF v_c.alert_state <> 'not_met' THEN
      RAISE EXCEPTION 'alert_not_open' USING ERRCODE = '55000';
    END IF;
    IF v_resuelta THEN
      UPDATE public.diseno_condicion c SET alert_state = 'resolved' WHERE c.id = v_c.id;
    END IF;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    PERFORM public.diseno_promesa_log(p.id, 'responder_alerta', v_uid, 'provider', p.state, v_to, v_comment,
                                      jsonb_build_object('condicion_id', v_c.id, 'resuelta', v_resuelta));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'declarar_cumplimiento' THEN
    -- Row 18: the realizador declares the promesa fulfilled with the level
    -- reached (0 to 4), at least one evidence link, at least one link of
    -- material de legado (each with its line) and the three texts of the
    -- evaluación cualitativa, all required; they become its closing row.
    -- Event 19 (declarado) to the contraparte. No text in the history row.
    -- R4-DECISIONS doubt 12, built on the narrower option until the owner
    -- answers: refused while a hito of the terms in force is not «Cerrado».
    -- The whole rule is the one function diseno_cumplimiento_blocked, which
    -- the page reads too; giving it the body "false" removes it.
    IF public.diseno_cumplimiento_blocked(p.id) THEN
      RAISE EXCEPTION 'hitos_abiertos' USING ERRCODE = '55000';
    END IF;
    v_val := v_payload -> 'nivel_alcanzado';
    IF v_val IS NULL OR jsonb_typeof(v_val) = 'null' THEN
      RAISE EXCEPTION 'nivel_alcanzado_required' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_val) <> 'number' THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    IF (v_val #>> '{}')::numeric <> trunc((v_val #>> '{}')::numeric)
       OR (v_val #>> '{}')::numeric < 0 OR (v_val #>> '{}')::numeric > 4 THEN
      RAISE EXCEPTION 'invalid_niveles' USING ERRCODE = '22023';
    END IF;
    v_nivel := (v_val #>> '{}')::smallint;
    v_ev := v_payload -> 'evidence_links';
    IF v_ev IS NULL OR jsonb_typeof(v_ev) = 'null'
       OR (CASE WHEN jsonb_typeof(v_ev) = 'array' THEN jsonb_array_length(v_ev) = 0 ELSE false END) THEN
      RAISE EXCEPTION 'links_required' USING ERRCODE = '22023';
    END IF;
    IF NOT public.diseno_links_valid(v_ev, false) THEN
      RAISE EXCEPTION 'invalid_links' USING ERRCODE = '22023';
    END IF;
    v_mat := v_payload -> 'material_legado';
    IF v_mat IS NULL OR jsonb_typeof(v_mat) = 'null'
       OR (CASE WHEN jsonb_typeof(v_mat) = 'array' THEN jsonb_array_length(v_mat) = 0 ELSE false END) THEN
      RAISE EXCEPTION 'material_required' USING ERRCODE = '22023';
    END IF;
    IF NOT public.diseno_links_valid(v_mat, true) THEN
      RAISE EXCEPTION 'invalid_links' USING ERRCODE = '22023';
    END IF;
    v_q1 := CASE WHEN jsonb_typeof(v_payload -> 'que_funciono') = 'string' THEN btrim(v_payload ->> 'que_funciono') END;
    v_q2 := CASE WHEN jsonb_typeof(v_payload -> 'que_no_funciono') = 'string' THEN btrim(v_payload ->> 'que_no_funciono') END;
    v_q3 := CASE WHEN jsonb_typeof(v_payload -> 'que_recomiendo') = 'string' THEN btrim(v_payload ->> 'que_recomiendo') END;
    IF COALESCE(v_q1, '') = '' OR COALESCE(v_q2, '') = '' OR COALESCE(v_q3, '') = '' THEN
      RAISE EXCEPTION 'texts_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_q1) > 4000 OR char_length(v_q2) > 4000 OR char_length(v_q3) > 4000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.diseno_promesa_closing
      (promesa_id, school_id, year, nivel_alcanzado, evidence_links, material_legado,
       que_funciono, que_no_funciono, que_recomiendo, declared_at)
    VALUES (p.id, p.school_id, p.year, v_nivel, v_ev, v_mat, v_q1, v_q2, v_q3, v_now);
    UPDATE public.diseno_promesa pr SET state = v_to, updated_at = v_now WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 19::smallint, 'diseno_cumplimiento', 'cump:' || p.id::text, p.contraparte_id, 'notice_email',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte', 'kind', 'declarado'), false);
    END IF;
    PERFORM public.diseno_promesa_log(p.id, 'declarar_cumplimiento', v_uid, 'realizador', p.state, v_to, NULL, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'abrir_reclamo' THEN
    -- Rows 19 and 21: the contraparte writes the difference between what was
    -- promised and what was received. From «Prometida» or «En renegociación»
    -- only once the agreed date has passed (Chile time, «Plazo vencido»); from
    -- «En renegociación» the open terms are abandoned (the agreed ones stand).
    -- From «Cumplimiento declarado» there is no date guard. The words live
    -- only in diseno_reclamo; the history row holds none (R4-DECISIONS (f)).
    -- Event 20 (reclamo) to the realizador.
    IF p.state IN ('prometida', 'en_renegociacion') AND NOT COALESCE(v_terms.fecha < v_today, false) THEN
      RAISE EXCEPTION 'plazo_vigente' USING ERRCODE = '55000';
    END IF;
    v_text := CASE WHEN jsonb_typeof(v_payload -> 'texto') = 'string' THEN btrim(v_payload ->> 'texto') END;
    IF v_text IS NULL OR v_text = '' THEN
      RAISE EXCEPTION 'texto_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_text) > 4000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    IF p.state = 'en_renegociacion' THEN
      UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now
       WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status IN ('editing', 'proposed');
      UPDATE public.diseno_promesa pr SET contraparte_accepted_round = NULL WHERE pr.id = p.id;
    END IF;
    INSERT INTO public.diseno_reclamo (school_id, year, promesa_id, texto, opened_by, opened_by_name)
    VALUES (p.school_id, p.year, p.id, v_text, v_uid, left(public.diseno_person_name(v_uid), 200))
    RETURNING id INTO v_id;
    UPDATE public.diseno_promesa pr SET state = v_to, updated_at = v_now WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 20::smallint, 'diseno_reclamo', 'reclamo:' || v_id::text, v_cargo, 'notice_email',
      'realizador', p.id::text, v_base || jsonb_build_object('to', 'realizador', 'kind', 'reclamo'), false);
    PERFORM public.diseno_promesa_log(p.id, 'abrir_reclamo', v_uid, 'contraparte', p.state, v_to, NULL,
                                      jsonb_build_object('reclamo_id', v_id));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'declarar_satisfaccion' THEN
    -- Row 20: the contraparte declares satisfacción with a reconocimiento; the
    -- promesa is «Cumplida», its realizador and growth communities frozen:
    -- the person a cargo now, not the caller. Event 19 (satisfaccion) to the
    -- realizador (notice and email) and the audience (notice).
    v_text := CASE WHEN jsonb_typeof(v_payload -> 'reconocimiento') = 'string'
                   THEN btrim(v_payload ->> 'reconocimiento') END;
    IF v_text IS NULL OR v_text = '' THEN
      RAISE EXCEPTION 'reconocimiento_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_text) > 2000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_promesa_closing cl
       SET satisfaccion_at = v_now, reconocimiento = v_text
     WHERE cl.promesa_id = p.id AND cl.declared_at IS NOT NULL AND cl.satisfaccion_at IS NULL;
    IF NOT FOUND THEN
      -- A promesa put in «Cumplimiento declarado» without its closing row
      -- (never by these functions) takes no satisfacción.
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
    END IF;
    UPDATE public.diseno_promesa pr
       SET state = v_to,
           final_realizador_key = v_cargo,
           final_realizador_id = v_cargo,
           final_realizador_name = left(public.diseno_person_name(v_cargo), 200),
           final_community_ids = public.diseno_person_communities(v_cargo, p.school_id),
           closed_at = v_now,
           updated_at = v_now
     WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'satis:' || p.id::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 19::smallint, 'diseno_cumplimiento', v_occ, v_cargo, 'notice_email', 'realizador', p.id::text,
      v_base || jsonb_build_object('to', 'realizador', 'kind', 'satisfaccion'), false);
    FOR r IN SELECT a.person_id FROM public.diseno_promesa_audience(p.id) a ORDER BY a.person_id LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 19::smallint, 'diseno_cumplimiento', v_occ, r.person_id, 'notice', 'audience', p.id::text,
        v_base || jsonb_build_object('to', 'audience', 'kind', 'satisfaccion'), false);
    END LOOP;
    PERFORM public.diseno_promesa_log(p.id, 'declarar_satisfaccion', v_uid, 'contraparte', p.state, v_to, NULL, NULL);

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'proponer_reparacion' THEN
    -- Row 22: the realizador answers the reclamo with a reparación (how they
    -- take charge of the consequences, and whether a new promesa follows);
    -- one pending at a time, in numbered rounds. Event 20 (reparacion) to the
    -- contraparte. The history row holds no text.
    v_text := CASE WHEN jsonb_typeof(v_payload -> 'texto') = 'string' THEN btrim(v_payload ->> 'texto') END;
    IF v_text IS NULL OR v_text = '' THEN
      RAISE EXCEPTION 'texto_required' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_text) > 4000 THEN
      RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_payload -> 'nueva_promesa_follows') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
    END IF;
    v_follows := (v_payload ->> 'nueva_promesa_follows')::boolean;
    SELECT rc.* INTO v_rc FROM public.diseno_reclamo rc WHERE rc.promesa_id = p.id;
    IF NOT FOUND THEN
      -- A promesa put in «En reclamo» without its reclamo (never by these
      -- functions) takes no reparación.
      RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diseno_reparacion rp WHERE rp.reclamo_id = v_rc.id AND rp.decision = 'pending') THEN
      RAISE EXCEPTION 'reparacion_pending' USING ERRCODE = '55000';
    END IF;
    SELECT COALESCE(max(rp.round_no), 0) + 1 INTO v_rno FROM public.diseno_reparacion rp WHERE rp.reclamo_id = v_rc.id;
    INSERT INTO public.diseno_reparacion
      (school_id, year, promesa_id, reclamo_id, round_no, texto, nueva_promesa_follows, proposed_by, proposed_by_name)
    VALUES (p.school_id, p.year, p.id, v_rc.id, v_rno, v_text, v_follows, v_uid, left(public.diseno_person_name(v_uid), 200))
    RETURNING id INTO v_id;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    IF p.contraparte_id IS NOT NULL THEN
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 20::smallint, 'diseno_reclamo', 'repar:' || v_id::text, p.contraparte_id, 'notice_email',
        'promesa_contraparte', p.id::text, v_base || jsonb_build_object('to', 'contraparte', 'kind', 'reparacion'), false);
    END IF;
    PERFORM public.diseno_promesa_log(p.id, 'proponer_reparacion', v_uid, 'realizador', p.state, v_to, NULL,
                                      jsonb_build_object('reparacion_id', v_id, 'round_no', v_rno));

  -- ---------------------------------------------------------------------------
  ELSIF p_act IN ('aceptar_reparacion', 'devolver_reparacion') THEN
    -- Rows 23 and 24: the contraparte accepts the pending reparación (the
    -- promesa is «Cerrada con reparación», frozen as in row 20: the person a
    -- cargo now, not the caller) or returns it with a comment (it stays «En
    -- reclamo» for a new round). Event 20 (respuesta, aceptada or devuelta)
    -- to the realizador. The history row holds no text.
    SELECT rp.* INTO v_rp
      FROM public.diseno_reparacion rp
      JOIN public.diseno_reclamo rc ON rc.id = rp.reclamo_id
     WHERE rc.promesa_id = p.id AND rp.decision = 'pending'
       FOR UPDATE OF rp;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'no_pending_reparacion' USING ERRCODE = '55000';
    END IF;
    IF p_act = 'devolver_reparacion' THEN
      IF v_comment IS NULL THEN
        RAISE EXCEPTION 'comment_required' USING ERRCODE = '22023';
      END IF;
      UPDATE public.diseno_reparacion rp
         SET decision = 'returned', decision_comment = v_comment, decided_at = v_now
       WHERE rp.id = v_rp.id;
      UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    ELSE
      UPDATE public.diseno_reparacion rp
         SET decision = 'accepted', decision_comment = v_comment, decided_at = v_now
       WHERE rp.id = v_rp.id;
      UPDATE public.diseno_promesa pr
         SET state = v_to,
             final_realizador_key = v_cargo,
             final_realizador_id = v_cargo,
             final_realizador_name = left(public.diseno_person_name(v_cargo), 200),
             final_community_ids = public.diseno_person_communities(v_cargo, p.school_id),
             closed_at = v_now,
             updated_at = v_now
       WHERE pr.id = p.id;
    END IF;
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 20::smallint, 'diseno_reclamo', 'reparans:' || v_rp.id::text, v_cargo, 'notice_email',
      'realizador', p.id::text,
      v_base || jsonb_build_object('to', 'realizador', 'kind', 'respuesta',
                                   'answer', CASE WHEN p_act = 'aceptar_reparacion' THEN 'aceptada' ELSE 'devuelta' END),
      false);
    PERFORM public.diseno_promesa_log(p.id, p_act, v_uid, 'contraparte', p.state, v_to, NULL,
                                      jsonb_build_object('reparacion_id', v_rp.id));

  -- ---------------------------------------------------------------------------
  ELSIF p_act = 'nueva_promesa' THEN
    -- Row 25: from «Cerrada con reparación» the person a cargo now of the
    -- same diseño starts a new promesa in «Borrador», born of this one
    -- (nace_de), for the same práctica (its columns copied), with terms 1
    -- being edited; refused while an open promesa holds the práctica. This
    -- promesa stays as it is; its history keeps the act. No notice.
    PERFORM pg_advisory_xact_lock(hashtext('diseno_promesa'), hashtext(p.diseno_id::text || ':' || p.practica_key));
    IF EXISTS (SELECT 1 FROM public.diseno_promesa pr
                WHERE pr.diseno_id = p.diseno_id AND pr.practica_key = p.practica_key AND pr.open_mark) THEN
      RAISE EXCEPTION 'practica_taken' USING ERRCODE = '55000';
    END IF;
    INSERT INTO public.diseno_promesa
      (diseno_id, school_id, year, practica_key, module_id, area, via_name, proceso_name, practica_name, nace_de,
       created_by, created_by_name, revision)
    VALUES
      (p.diseno_id, p.school_id, p.year, p.practica_key, p.module_id, p.area, p.via_name, p.proceso_name,
       p.practica_name, p.id, v_uid, left(public.diseno_person_name(v_uid), 200), 1)
    RETURNING id INTO v_nueva;
    INSERT INTO public.diseno_promesa_terms (promesa_id, school_id, year, terms_no, kind, status, created_by)
    VALUES (v_nueva, p.school_id, p.year, 1, 'original', 'editing', v_uid)
    RETURNING id INTO v_new_t;
    UPDATE public.diseno_promesa pr SET current_terms_id = v_new_t WHERE pr.id = v_nueva;
    UPDATE public.diseno_promesa pr SET updated_at = v_now WHERE pr.id = p.id;
    PERFORM public.diseno_promesa_log(p.id, 'nueva_promesa', v_uid, 'realizador', p.state, v_to, NULL,
                                      jsonb_build_object('nueva_promesa_id', v_nueva));

  ELSE
    RAISE EXCEPTION 'invalid_transition' USING ERRCODE = '55000';
  END IF;

  -- Event 10: the promesa is made (only from «Propuesta»: a renegotiation
  -- that ends in «Prometida» does not make it again).
  IF v_to = 'prometida' AND p.state = 'propuesta' THEN
    v_base := public.diseno_promesa_payload(p.id, v_uid);
    v_occ := 'made:' || p.id::text;
    PERFORM public.diseno_notice_enqueue(
      p.school_id, 10::smallint, 'diseno_promesa_hecha', v_occ, v_cargo, 'notice_email',
      'realizador', p.id::text, v_base || jsonb_build_object('to', 'realizador'), false);
    FOR r IN SELECT a.person_id FROM public.diseno_promesa_audience(p.id) a ORDER BY a.person_id LOOP
      PERFORM public.diseno_notice_enqueue(
        p.school_id, 10::smallint, 'diseno_promesa_hecha', v_occ, r.person_id, 'notice',
        'audience', p.id::text, v_base || jsonb_build_object('to', 'audience'), false);
    END LOOP;
    PERFORM public.diseno_promesa_notify_collaborators(
      p.id, 10::smallint, 'diseno_promesa_hecha', v_occ, v_base || jsonb_build_object('to', 'collaborator'));
  END IF;

  -- Every act raises the revision by exactly 1.
  UPDATE public.diseno_promesa pr SET revision = pr.revision + 1 WHERE pr.id = p.id;

  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  RETURN jsonb_build_object(
    'promesa_id', p.id,
    'state', p.state,
    'proposal_round', p.proposal_round,
    'terms_id', p.current_terms_id,
    'revision', p.revision,
    'deleted', p.deleted_at IS NOT NULL,
    'nueva_promesa_id', v_nueva);
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) IS
  'Diseño 2027: every act on a promesa but the edit (rows 1, 2 and 4 to 28 of the state table). Locks the diseño row (FOR NO KEY UPDATE) and then the promesa row, the order diseno_contraparte_assign, diseno_contraparte_choose, diseno_on_contraparte_changed and the change of person a cargo keep; refuses stale when its state, proposal_round or the id of the terms the act is about (the open renegotiation''s in «En renegociación», the terms in force otherwise) are not p_expected_state, p_expected_round and p_expected_terms_id, or when p_payload.expected_revision (an integer: required for proponer, renegociar, declarar_cumplimiento and nueva_promesa, checked for any other act when given) is not the promesa''s revision now; works out the caller''s parts from the data (realizador = the person a cargo now, of an open promesa, or of one «Cerrada con reparación» for nueva_promesa only; contraparte = the stored contraparte with the tie, not the person a cargo; provider = named in a condición of the terms the act is about, and for responder_alerta of the terms in force); looks up diseno_transition. Release 3 acts as before: proponer, eliminar, aceptar, devolver, cuenta_conmigo, no_puedo, retirar, revocar (which also writes the closing row with its reason). Release 4 acts: renegociar (prometida; realizador; {"reason", "nivel_prometido", "fecha", "evidencia", "condiciones": [{"condicion_key"?, "texto", "provider_id"}], "hitos": [{"hito_key"?, "nombre", "mes_inicio", "fecha_fin", "evidencia"}]} all required; new terms renegotiation/proposed, a new round; A7a; events 16 and 7), aceptar_renegociacion (contraparte; {"comment"} optional; agreed at once when every condición of the new terms is «Cuenta conmigo», else recorded; event 16), cuenta_conmigo and no_puedo in «En renegociación» (provider of the new terms; as rows 6 and 7; a «No puedo» ends the renegotiation with the old terms; events 8, and 16 for no_puedo), rechazar_renegociacion (contraparte; {"comment"} required; event 16), retirar_renegociacion (realizador; no notice), avance ({"texto"} required, {"links", "hito_key"} optional; event 14), declarar_hito ({"hito_key", "note", "links" (at least one)} required, {"people_named"} optional; a hito pendiente or devuelto; event 13), alerta_condicion ({"condicion_id", "comment"} required; an agreed condición; event 15), dicha_ante_claustro ({"fecha"} of the promesa''s year), hito_satisfaccion ({"hito_key", "reconocimiento"}; a declared hito becomes cerrado; event 13), hito_devolver ({"hito_key", "comment"}; event 13), responder_avance ({"avance_id", "comment"}; once), responder_alerta ({"condicion_id", "resuelta" boolean} required, {"comment"} optional; an open alert of the caller''s condición); closing part: declarar_cumplimiento (prometida; realizador; refused while a hito of the terms in force is not cerrado, diseno_cumplimiento_blocked; {"nivel_alcanzado" 0 to 4, "evidence_links" (at least one), "material_legado" (at least one, each with its label), "que_funciono", "que_no_funciono", "que_recomiendo"} all required; the closing row; event 19 declarado), abrir_reclamo (contraparte; from prometida or en_renegociacion only once the agreed fecha has passed, Chile time, and the open renegotiation is then abandoned; from cumplimiento_declarado at any time; {"texto"} required; the reclamo; event 20 reclamo), declarar_satisfaccion (contraparte; {"reconocimiento"} required; cumplida, frozen to the person a cargo now; event 19 satisfaccion), proponer_reparacion (realizador; {"texto", "nueva_promesa_follows" boolean} required; one pending at a time, numbered rounds; event 20 reparacion), aceptar_reparacion (contraparte; {"comment"} optional; cerrada_con_reparacion, frozen to the person a cargo now; event 20 respuesta aceptada), devolver_reparacion (contraparte; {"comment"} required; stays en_reclamo; event 20 respuesta devuelta), nueva_promesa (cerrada_con_reparacion; the person a cargo now; a new promesa in borrador born of this one, the same práctica, terms 1 being edited; no notice). The history rows of the reclamo and reparación acts and of the cumplimiento and the satisfacción hold no text. When new terms are agreed the old ones are superseded and a hito of the new terms takes the cycle of the old row with the same key and the same content (diseno_renegotiation_agree). Event 10 only from «Propuesta». Every act raises the revision of the promesa acted on by exactly 1. Returns {"promesa_id", "state", "proposal_round", "terms_id", "revision", "deleted", "nueva_promesa_id" (the new promesa for nueva_promesa, else null)}. Errors: P0002 not_found; 55000 stale, invalid_transition, promesa_waits, no_contraparte, already_accepted, renegotiation_open, hito_not_open, hito_not_declared, already_answered, alert_open, alert_not_open, hitos_abiertos, plazo_vigente, reparacion_pending, no_pending_reparacion, practica_taken; 22023 invalid_payload, comment_too_long, comment_required, reason_required, condicion_required, not_your_condicion, condicion_not_pending, invalid_niveles, invalid_fecha, evidencia_required, invalid_evidencia, hito_required, hito_incomplete, condicion_incomplete, provider_not_eligible, invalid_hitos, invalid_condiciones, texto_required, text_too_long, links_required, invalid_links, unknown_hito, unknown_avance, unknown_condicion, reconocimiento_required, answer_required, note_required, nivel_alcanzado_required, material_required, texts_required. Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Adding a reconocimiento
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_reconocimiento_add(p_promesa_id uuid, p_hito_key uuid, p_texto text)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid  uuid := auth.uid();
  p      public.diseno_promesa%ROWTYPE;
  v_text text := btrim(COALESCE(p_texto, ''));
  v_id   uuid;
BEGIN
  -- Off, absent, not readable and not allowed answer alike.
  IF v_uid IS NULL OR p_promesa_id IS NULL OR NOT public.diseno_recognise_allowed_for(v_uid, p_promesa_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  IF p_hito_key IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.diseno_hito h
                      WHERE h.terms_id = p.current_terms_id AND h.hito_key = p_hito_key AND h.removed_at IS NULL) THEN
    RAISE EXCEPTION 'unknown_hito' USING ERRCODE = '22023';
  END IF;
  IF NOT public.diseno_can_recognise_for(v_uid, p.id, p_hito_key) THEN
    RAISE EXCEPTION 'not_closed' USING ERRCODE = '55000';
  END IF;
  IF v_text = '' THEN
    RAISE EXCEPTION 'texto_required' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_text) > 280 THEN
    RAISE EXCEPTION 'text_too_long' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.diseno_reconocimiento (school_id, year, promesa_id, hito_key, author_id, author_name, texto)
  VALUES (p.school_id, p.year, p.id, p_hito_key, v_uid, left(public.diseno_person_name(v_uid), 200), v_text)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_reconocimiento_add(uuid, uuid, text) IS
  'Diseño 2027: the caller adds a reconocimiento (1 to 280 characters, with their name) to a promesa «Cumplida» or «Cerrada con reparación» (p_hito_key null) or to a hito «Cerrado» of its agreed terms in force. Who may: diseno_recognise_allowed_for (a reader of the promesa while the setting audience_reconocimientos is true, else its contraparte only; never an active collaborator of its diseño, unless also its person a cargo now or the promesa''s stored contraparte). No notice; the promesa''s revision does not change. Returns the new id. Errors: P0002 not_found (absent, off, not readable, not allowed: alike); 22023 unknown_hito (no hito with that key in the terms in force), texto_required, text_too_long; 55000 not_closed. Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_reconocimiento_add(uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_reconocimiento_add(uuid, uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. The closings of the year before (the legado of closings)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_legado_cierres(p_diseno_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH d AS (
    SELECT x.id, x.school_id, x.year, x.subject_kind, x.course_year_id, x.area
      FROM public.diseno x
     WHERE x.id = p_diseno_id
       AND auth.uid() IS NOT NULL
       AND public.diseno_can_read_legado_for(auth.uid(), x.id)
  ), e AS (
    SELECT y.id, y.year
      FROM d
      JOIN public.diseno_course_year cy ON cy.id = d.course_year_id
      JOIN public.diseno y ON y.course_year_id = cy.previous_course_year_id
     WHERE d.subject_kind = 'course'
       AND cy.previous_course_year_id IS NOT NULL
    UNION ALL
    SELECT y.id, y.year
      FROM d
      JOIN public.diseno y
        ON y.school_id = d.school_id AND y.year = d.year - 1 AND y.area = d.area AND y.subject_kind = 'via'
     WHERE d.subject_kind = 'via'
  )
  SELECT jsonb_build_object(
           'diseno_id', e.id,
           'year', e.year,
           'cierres', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                      'state', q.state,
                      'via_name', q.via_name,
                      'proceso_name', q.proceso_name,
                      'practica_name', q.practica_name,
                      'realizador_name', q.final_realizador_name,
                      'nivel_partida', q.nivel_partida,
                      'nivel_prometido', t.nivel_prometido,
                      'nivel_alcanzado', cl.nivel_alcanzado,
                      'evidence_links', cl.evidence_links,
                      'material_legado', cl.material_legado,
                      'que_funciono', cl.que_funciono,
                      'que_no_funciono', cl.que_no_funciono,
                      'que_recomiendo', cl.que_recomiendo,
                      'revoke_reason', CASE WHEN q.state = 'revocada' THEN COALESCE(cl.revoke_reason, (
                                         SELECT h.comment FROM public.diseno_promesa_act h
                                          WHERE h.promesa_id = q.id AND h.to_state = 'revocada'
                                          ORDER BY h.id DESC LIMIT 1)) END,
                      'closed_at', q.closed_at)
                      ORDER BY q.closed_at, q.id)
               FROM public.diseno_promesa q
               LEFT JOIN public.diseno_promesa_closing cl ON cl.promesa_id = q.id
               LEFT JOIN public.diseno_promesa_terms t ON t.id = q.current_terms_id
              WHERE q.diseno_id = e.id
                AND q.deleted_at IS NULL
                AND q.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')), '[]'::jsonb))
    FROM e
   LIMIT 1
$$;

COMMENT ON FUNCTION public.diseno_legado_cierres(uuid) IS
  'Diseño 2027: for a legado reader of a diseño (diseno_can_read_legado_for), the closed promesas of the diseño of the same subject the year before (a course: previous_course_year_id; a vía: the same school and area, the year before): {"diseno_id" and "year" (of that earlier diseño), "cierres": [{"state" (revocada, cumplida or cerrada_con_reparacion), "via_name", "proceso_name", "practica_name", "realizador_name" (frozen), "nivel_partida", "nivel_prometido", "nivel_alcanzado", "evidence_links", "material_legado", "que_funciono", "que_no_funciono", "que_recomiendo", "revoke_reason" (the closing row''s, else the comment of the history row that revoked it), "closed_at"}] oldest closing first}. NULL when the caller may not read the legado, when there is no earlier diseño, or the school is off.';

REVOKE ALL ON FUNCTION public.diseno_legado_cierres(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_legado_cierres(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 9. The readers: the page of a promesa, «Esperan tu respuesta»
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.diseno_promesa_view(p_promesa_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  p         public.diseno_promesa%ROWTYPE;
  v_terms   public.diseno_promesa_terms%ROWTYPE;
  v_kind    text;
  v_label   text;
  v_about   uuid;
  v_cargo   uuid;
  v_is_rz   boolean;
  v_is_cp   boolean;
  v_is_pv   boolean;
  v_early   boolean;
  v_waits   boolean;
  v_block   text;
  v_how     text;
  v_today   date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_puede   jsonb;
  v_cond    jsonb;
  v_hitos   jsonb;
  v_parent  jsonb;
  v_sost    jsonb;
  v_hist    jsonb;
  v_is_pv_ag boolean;
  v_reneg   public.diseno_promesa_terms%ROWTYPE;
  v_rn      jsonb;
  v_rn_cond jsonb;
  v_rn_hit  jsonb;
  v_avances jsonb;
  v_prev    jsonb;
  v_rz25    boolean;
  v_pending boolean;
  v_taken   boolean;
  v_plazo   boolean;
  v_blocked boolean;
  v_cierre  jsonb;
  v_reclamo jsonb;
  v_recs    jsonb;
  v_prec    jsonb;
  v_nace    jsonb;
  v_regp    jsonb;
BEGIN
  IF v_uid IS NULL OR p_promesa_id IS NULL OR NOT public.diseno_can_read_promesa_for(v_uid, p_promesa_id) THEN
    RETURN NULL;
  END IF;
  SELECT pr.* INTO p FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  SELECT d.subject_kind, d.subject_label INTO v_kind, v_label FROM public.diseno d WHERE d.id = p.diseno_id;
  SELECT t.* INTO v_terms FROM public.diseno_promesa_terms t WHERE t.id = p.current_terms_id;
  IF p.state = 'en_renegociacion' THEN
    SELECT t.id INTO v_about FROM public.diseno_promesa_terms t
     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
     ORDER BY t.terms_no DESC LIMIT 1;
  ELSE
    v_about := p.current_terms_id;
  END IF;

  v_cargo := public.diseno_a_cargo_person(p.diseno_id);
  v_is_rz := COALESCE(p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                      AND public.diseno_is_a_cargo_for(v_uid, p.diseno_id), false);
  -- Row 25 is the one act of a final promesa: «Hacer una nueva promesa» from
  -- «Cerrada con reparación», by the person a cargo now of the same diseño,
  -- while no open promesa holds the práctica.
  v_rz25 := COALESCE(p.state = 'cerrada_con_reparacion' AND public.diseno_is_a_cargo_for(v_uid, p.diseno_id), false);
  v_taken := EXISTS (SELECT 1 FROM public.diseno_promesa q
                      WHERE q.diseno_id = p.diseno_id AND q.practica_key = p.practica_key AND q.open_mark);
  v_pending := EXISTS (SELECT 1 FROM public.diseno_reparacion rp
                        WHERE rp.promesa_id = p.id AND rp.decision = 'pending');
  v_plazo := p.state IN ('prometida', 'en_renegociacion') AND v_terms.fecha IS NOT NULL AND v_terms.fecha < v_today;
  v_blocked := public.diseno_cumplimiento_blocked(p.id);
  v_is_cp := COALESCE(p.state <> 'borrador' AND p.contraparte_id = v_uid AND v_uid IS DISTINCT FROM v_cargo
                      AND public.diseno_has_school_tie_for(v_uid, p.school_id), false);
  v_is_pv := COALESCE(p.state <> 'borrador' AND public.diseno_has_school_tie_for(v_uid, p.school_id)
                      AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                   WHERE c.terms_id = v_about AND c.removed_at IS NULL
                                     AND c.provider_key = v_uid AND c.provider_id IS NOT NULL), false);
  -- Row 28: the person named in a condición of the terms in force answers
  -- its alert, also while a renegotiation is open.
  v_is_pv_ag := COALESCE(p.state <> 'borrador' AND public.diseno_has_school_tie_for(v_uid, p.school_id)
                         AND EXISTS (SELECT 1 FROM public.diseno_condicion c
                                      WHERE c.terms_id = p.current_terms_id AND c.removed_at IS NULL
                                        AND c.provider_key = v_uid AND c.provider_id IS NOT NULL), false);
  v_early := public.diseno_sees_early_history_for(v_uid, p.id);
  v_waits := p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
             AND (v_cargo IS NULL OR NOT public.diseno_has_school_tie_for(v_cargo, p.school_id));
  IF v_is_rz AND p.state IN ('borrador', 'devuelta') THEN
    SELECT r.how INTO v_how FROM public.diseno_contraparte_resolution(p.diseno_id) r;
    v_block := CASE WHEN v_how IN ('assigned', 'chosen', 'leader') THEN NULL
                    WHEN v_how = 'choice_pending' THEN 'choice_pending'
                    ELSE 'no_contraparte' END;
  END IF;

  -- What this caller may do now, by the state table: the acts of releases 3
  -- and 4 (rows 18 to 25 with the conditions the act function checks: no
  -- open hito for declarar_cumplimiento, R4-DECISIONS doubt 12; the agreed
  -- date passed for a reclamo from «Prometida» or «En renegociación»; one
  -- pending reparación at a time; row 25 below). An act about one hito,
  -- avance or condición is listed once for each, with its key.
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.ord, x.act, x.cid), '[]'::jsonb)
    INTO v_puede
    FROM (
      SELECT 1 AS ord, t.act, NULL::text AS cid, jsonb_build_object('act', t.act) AS j
        FROM public.diseno_transition t
       WHERE v_is_rz AND t.from_state = p.state AND t.actor_kind = 'realizador'
         AND t.release <= 4
         AND t.act NOT IN ('declarar_hito', 'alerta_condicion')
         AND (t.act <> 'proponer' OR v_block IS NULL)
         AND (t.act <> 'declarar_cumplimiento' OR NOT v_blocked)
         AND (t.act <> 'proponer_reparacion' OR NOT v_pending)
      UNION ALL
      SELECT 1, t.act, NULL::text, jsonb_build_object('act', t.act)
        FROM public.diseno_transition t
       WHERE v_rz25 AND NOT v_taken AND t.from_state = p.state AND t.actor_kind = 'realizador'
         AND t.release = 4 AND t.act = 'nueva_promesa'
      UNION ALL
      SELECT 1, t.act, h.hito_key::text, jsonb_build_object('act', t.act, 'hito_key', h.hito_key)
        FROM public.diseno_transition t
        JOIN public.diseno_hito h
          ON h.terms_id = p.current_terms_id AND h.removed_at IS NULL AND h.state IN ('pendiente', 'devuelto')
       WHERE v_is_rz AND t.from_state = p.state AND t.actor_kind = 'realizador' AND t.release = 4
         AND t.act = 'declarar_hito'
      UNION ALL
      SELECT 1, t.act, c.id::text, jsonb_build_object('act', t.act, 'condicion_id', c.id)
        FROM public.diseno_transition t
        JOIN public.diseno_condicion c
          ON c.terms_id = p.current_terms_id AND c.removed_at IS NULL AND c.alert_state <> 'not_met'
       WHERE v_is_rz AND t.from_state = p.state AND t.actor_kind = 'realizador' AND t.release = 4
         AND t.act = 'alerta_condicion' AND v_terms.status = 'agreed'
      UNION ALL
      SELECT 2, t.act, NULL::text, jsonb_build_object('act', t.act)
        FROM public.diseno_transition t
       WHERE v_is_cp AND t.from_state = p.state AND t.actor_kind = 'contraparte'
         AND t.release <= 4
         AND t.act NOT IN ('hito_satisfaccion', 'hito_devolver', 'responder_avance')
         AND (t.act <> 'abrir_reclamo' OR p.state = 'cumplimiento_declarado' OR v_plazo)
         AND (t.act NOT IN ('aceptar_reparacion', 'devolver_reparacion') OR v_pending)
         AND (t.act NOT IN ('aceptar', 'aceptar_renegociacion')
              OR p.contraparte_accepted_round IS DISTINCT FROM p.proposal_round)
      UNION ALL
      SELECT 2, t.act, h.hito_key::text, jsonb_build_object('act', t.act, 'hito_key', h.hito_key)
        FROM public.diseno_transition t
        JOIN public.diseno_hito h
          ON h.terms_id = p.current_terms_id AND h.removed_at IS NULL AND h.state = 'cumplimiento_declarado'
       WHERE v_is_cp AND t.from_state = p.state AND t.actor_kind = 'contraparte' AND t.release = 4
         AND t.act IN ('hito_satisfaccion', 'hito_devolver')
      UNION ALL
      SELECT 2, t.act, av.id::text, jsonb_build_object('act', t.act, 'avance_id', av.id)
        FROM public.diseno_transition t
        JOIN public.diseno_avance av ON av.promesa_id = p.id AND av.answered_at IS NULL
       WHERE v_is_cp AND t.from_state = p.state AND t.actor_kind = 'contraparte' AND t.release = 4
         AND t.act = 'responder_avance'
      UNION ALL
      SELECT 3, t.act, c.id::text, jsonb_build_object('act', t.act, 'condicion_id', c.id)
        FROM public.diseno_transition t
        JOIN public.diseno_condicion c
          ON c.terms_id = v_about AND c.removed_at IS NULL AND c.provider_key = v_uid AND c.provider_id IS NOT NULL
       WHERE v_is_pv AND t.from_state = p.state AND t.actor_kind = 'provider'
         AND t.release <= 4
         AND t.act IN ('cuenta_conmigo', 'no_puedo')
         AND (t.act <> 'cuenta_conmigo' OR c.answer = 'pending')
      UNION ALL
      SELECT 3, t.act, c.id::text, jsonb_build_object('act', t.act, 'condicion_id', c.id)
        FROM public.diseno_transition t
        JOIN public.diseno_condicion c
          ON c.terms_id = p.current_terms_id AND c.removed_at IS NULL AND c.provider_key = v_uid
         AND c.provider_id IS NOT NULL AND c.alert_state = 'not_met'
       WHERE v_is_pv_ag AND t.from_state = p.state AND t.actor_kind = 'provider' AND t.release = 4
         AND t.act = 'responder_alerta') x
   WHERE NOT v_waits;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'condicion_id', c.id,
           'condicion_key', c.condicion_key,
           'texto', c.texto,
           'provider_id', CASE WHEN v_is_rz THEN c.provider_id END,
           'provider_name', c.provider_name,
           'answer', c.answer,
           'answer_comment', CASE WHEN v_early THEN c.answer_comment END,
           'answered_at', c.answered_at,
           'mine', c.provider_key = v_uid,
           'alert_state', c.alert_state,
           'alert_comment', al.comment,
           'alert_at', al.acted_at,
           'alert_answer_comment', an.comment)
           ORDER BY c.created_at, c.id), '[]'::jsonb)
    INTO v_cond
    FROM public.diseno_condicion c
    -- The alert's comment and time are its history row (no alert table);
    -- the answer's comment is the latest answer after it.
    LEFT JOIN LATERAL (SELECT a.id, a.comment, a.acted_at FROM public.diseno_promesa_act a
                        WHERE a.promesa_id = p.id AND a.act = 'alerta_condicion'
                          AND a.detail ->> 'condicion_id' = c.id::text
                        ORDER BY a.id DESC LIMIT 1) al ON c.alert_state <> 'none'
    LEFT JOIN LATERAL (SELECT a.comment FROM public.diseno_promesa_act a
                        WHERE a.promesa_id = p.id AND a.act = 'responder_alerta'
                          AND a.detail ->> 'condicion_id' = c.id::text AND a.id > al.id
                        ORDER BY a.id DESC LIMIT 1) an ON al.id IS NOT NULL
   WHERE c.terms_id = p.current_terms_id AND c.removed_at IS NULL;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'hito_id', h.id,
           'hito_key', h.hito_key,
           'nombre', h.nombre,
           'mes_inicio', h.mes_inicio,
           'fecha_fin', h.fecha_fin,
           'evidencia', h.evidencia,
           'state', h.state,
           'declared_at', h.declared_at,
           'declared_note', h.declared_note,
           'declared_links', h.declared_links,
           'people_named', h.people_named,
           'reconocimiento', h.reconocimiento,
           'closed_at', h.closed_at,
           'returned_comment', h.returned_comment)
           ORDER BY h.mes_inicio NULLS LAST, h.fecha_fin NULLS LAST, h.created_at, h.id), '[]'::jsonb)
    INTO v_hitos
    FROM public.diseno_hito h
   WHERE h.terms_id = p.current_terms_id AND h.removed_at IS NULL;

  -- The open renegotiation (null when none), as every reader of the
  -- promesa reads its terms.
  IF p.state = 'en_renegociacion' AND v_about IS NOT NULL THEN
    SELECT t.* INTO v_reneg FROM public.diseno_promesa_terms t WHERE t.id = v_about;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'condicion_id', c.id,
             'condicion_key', c.condicion_key,
             'texto', c.texto,
             'provider_id', CASE WHEN v_is_rz THEN c.provider_id END,
             'provider_name', c.provider_name,
             'answer', c.answer,
             'answer_comment', CASE WHEN v_early THEN c.answer_comment END,
             'answered_at', c.answered_at,
             'mine', c.provider_key = v_uid,
             'alert_state', c.alert_state,
             'alert_comment', al.comment,
             'alert_at', al.acted_at,
             'alert_answer_comment', an.comment)
             ORDER BY c.created_at, c.id), '[]'::jsonb)
      INTO v_rn_cond
      FROM public.diseno_condicion c
      -- The alert's comment and time are its history row (no alert table);
      -- the answer's comment is the latest answer after it.
      LEFT JOIN LATERAL (SELECT a.id, a.comment, a.acted_at FROM public.diseno_promesa_act a
                          WHERE a.promesa_id = p.id AND a.act = 'alerta_condicion'
                            AND a.detail ->> 'condicion_id' = c.id::text
                          ORDER BY a.id DESC LIMIT 1) al ON c.alert_state <> 'none'
      LEFT JOIN LATERAL (SELECT a.comment FROM public.diseno_promesa_act a
                          WHERE a.promesa_id = p.id AND a.act = 'responder_alerta'
                            AND a.detail ->> 'condicion_id' = c.id::text AND a.id > al.id
                          ORDER BY a.id DESC LIMIT 1) an ON al.id IS NOT NULL
     WHERE c.terms_id = v_about AND c.removed_at IS NULL;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'hito_id', h.id,
             'hito_key', h.hito_key,
             'nombre', h.nombre,
             'mes_inicio', h.mes_inicio,
             'fecha_fin', h.fecha_fin,
             'evidencia', h.evidencia,
             'state', h.state,
             'declared_at', h.declared_at,
             'declared_note', h.declared_note,
             'declared_links', h.declared_links,
             'people_named', h.people_named,
             'reconocimiento', h.reconocimiento,
             'closed_at', h.closed_at,
             'returned_comment', h.returned_comment)
             ORDER BY h.mes_inicio NULLS LAST, h.fecha_fin NULLS LAST, h.created_at, h.id), '[]'::jsonb)
      INTO v_rn_hit
      FROM public.diseno_hito h
     WHERE h.terms_id = v_about AND h.removed_at IS NULL;

    v_rn := jsonb_build_object(
      'terms_id', v_reneg.id,
      'terms_no', v_reneg.terms_no,
      'reason', v_reneg.reason,
      'nivel_prometido', v_reneg.nivel_prometido,
      'fecha', v_reneg.fecha,
      'evidencia', v_reneg.evidencia,
      'created_at', v_reneg.created_at,
      'contraparte_accepted', p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round,
      'condiciones', v_rn_cond,
      'hitos', v_rn_hit);
  END IF;

  -- The terms that no longer hold (superseded, declined, abandoned).
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'terms_id', t.id,
           'terms_no', t.terms_no,
           'kind', t.kind,
           'status', t.status,
           'nivel_prometido', t.nivel_prometido,
           'fecha', t.fecha,
           'evidencia', t.evidencia,
           'reason', t.reason,
           'decided_at', t.decided_at)
           ORDER BY t.terms_no), '[]'::jsonb)
    INTO v_prev
    FROM public.diseno_promesa_terms t
   WHERE t.promesa_id = p.id AND t.status IN ('superseded', 'declined', 'abandoned');

  -- The avances, newest first, with their answer.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'avance_id', av.id,
           'hito_key', av.hito_key,
           'texto', av.texto,
           'links', av.links,
           'author_name', av.author_name,
           'created_at', av.created_at,
           'answer_text', av.answer_text,
           'answered_by_name', av.answered_by_name,
           'answered_at', av.answered_at)
           ORDER BY av.created_at DESC, av.id), '[]'::jsonb)
    INTO v_avances
    FROM public.diseno_avance av
   WHERE av.promesa_id = p.id;

  IF p.en_apoyo_de IS NOT NULL AND public.diseno_can_read_promesa_for(v_uid, p.en_apoyo_de) THEN
    SELECT jsonb_build_object(
             'promesa_id', q.id,
             'subject_kind', d.subject_kind,
             'subject_label', d.subject_label,
             'realizador_name', CASE WHEN q.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                     THEN q.final_realizador_name
                                     ELSE public.diseno_person_name(public.diseno_a_cargo_person(q.diseno_id)) END,
             'via_name', q.via_name,
             'practica_name', q.practica_name,
             'state', q.state)
      INTO v_parent
      FROM public.diseno_promesa q
      JOIN public.diseno d ON d.id = q.diseno_id
     WHERE q.id = p.en_apoyo_de;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'promesa_id', q.id,
           'subject_kind', d.subject_kind,
           'subject_label', d.subject_label,
           'realizador_name', CASE WHEN q.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                                   THEN q.final_realizador_name
                                   ELSE public.diseno_person_name(public.diseno_a_cargo_person(q.diseno_id)) END,
           'practica_name', q.practica_name,
           'nivel_partida', q.nivel_partida,
           'nivel_prometido', t.nivel_prometido,
           'state', q.state)
           ORDER BY d.subject_label, q.created_at, q.id), '[]'::jsonb)
    INTO v_sost
    FROM public.diseno_promesa q
    JOIN public.diseno d ON d.id = q.diseno_id
    LEFT JOIN public.diseno_promesa_terms t ON t.id = q.current_terms_id
   WHERE q.en_apoyo_de = p.id
     AND q.deleted_at IS NULL
     AND public.diseno_can_read_promesa_for(v_uid, q.id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'acted_at', a.acted_at,
           'act', a.act,
           'actor_name', a.actor_name,
           'actor_kind', a.actor_kind,
           'from_state', a.from_state,
           'to_state', a.to_state,
           'proposal_round', a.proposal_round,
           'comment', a.comment)
           ORDER BY a.id), '[]'::jsonb)
    INTO v_hist
    FROM public.diseno_promesa_act a
   WHERE a.promesa_id = p.id
     AND (v_early OR a.to_state NOT IN ('borrador', 'propuesta', 'devuelta'));

  -- Release 4, closing part. The closing row (any reader of the promesa).
  SELECT jsonb_build_object(
           'nivel_alcanzado', cl.nivel_alcanzado,
           'evidence_links', cl.evidence_links,
           'material_legado', cl.material_legado,
           'que_funciono', cl.que_funciono,
           'que_no_funciono', cl.que_no_funciono,
           'que_recomiendo', cl.que_recomiendo,
           'declared_at', cl.declared_at,
           'satisfaccion_at', cl.satisfaccion_at,
           'reconocimiento', cl.reconocimiento,
           'revoke_reason', cl.revoke_reason)
    INTO v_cierre
    FROM public.diseno_promesa_closing cl
   WHERE cl.promesa_id = p.id;

  -- The reclamo and its reparaciones: only for those diseno_sees_reclamo_for
  -- lets read them (R4-DECISIONS (f)); null for everyone else.
  IF public.diseno_sees_reclamo_for(v_uid, p.id) THEN
    SELECT jsonb_build_object(
             'texto', rc.texto,
             'opened_by_name', rc.opened_by_name,
             'opened_at', rc.opened_at,
             'reparaciones', COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                        'reparacion_id', rp.id,
                        'round_no', rp.round_no,
                        'texto', rp.texto,
                        'nueva_promesa_follows', rp.nueva_promesa_follows,
                        'proposed_at', rp.proposed_at,
                        'decision', rp.decision,
                        'decision_comment', rp.decision_comment,
                        'decided_at', rp.decided_at)
                        ORDER BY rp.round_no)
                 FROM public.diseno_reparacion rp
                WHERE rp.reclamo_id = rc.id), '[]'::jsonb))
      INTO v_reclamo
      FROM public.diseno_reclamo rc
     WHERE rc.promesa_id = p.id;
  END IF;

  -- The reconocimientos (any reader of the promesa), oldest first.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'reconocimiento_id', rk.id,
           'hito_key', rk.hito_key,
           'author_name', rk.author_name,
           'texto', rk.texto,
           'created_at', rk.created_at,
           'mine', rk.author_id IS NOT DISTINCT FROM v_uid)
           ORDER BY rk.created_at, rk.id), '[]'::jsonb)
    INTO v_recs
    FROM public.diseno_reconocimiento rk
   WHERE rk.promesa_id = p.id;

  -- What this caller may recognise: the promesa once it is fulfilled or
  -- closed with a reparación, and each closed hito of the terms in force.
  v_prec := jsonb_build_object(
    'promesa', public.diseno_can_recognise_for(v_uid, p.id, NULL),
    'hito_keys', COALESCE((SELECT jsonb_agg(h.hito_key ORDER BY h.mes_inicio NULLS LAST, h.fecha_fin NULLS LAST,
                                                              h.created_at, h.id)
                             FROM public.diseno_hito h
                            WHERE h.terms_id = p.current_terms_id AND h.removed_at IS NULL
                              AND public.diseno_can_recognise_for(v_uid, p.id, h.hito_key)), '[]'::jsonb));

  -- The promesa this one was born of (row 25), when the caller may read it.
  IF p.nace_de IS NOT NULL AND public.diseno_can_read_promesa_for(v_uid, p.nace_de) THEN
    SELECT jsonb_build_object('promesa_id', q.id, 'practica_name', q.practica_name, 'state', q.state)
      INTO v_nace
      FROM public.diseno_promesa q
     WHERE q.id = p.nace_de;
  END IF;

  -- The level of a registro completed after the promesa was made (legado
  -- readers only; null otherwise).
  v_regp := public.diseno_registro_posterior_for(v_uid, p.id);

  RETURN jsonb_build_object(
    'promesa_id', p.id,
    'diseno_id', p.diseno_id,
    'school_id', p.school_id,
    'year', p.year,
    'subject_kind', v_kind,
    'subject_label', v_label,
    'state', p.state,
    'proposal_round', p.proposal_round,
    'revision', p.revision,
    'terms_id', v_about,
    'practica_key', p.practica_key,
    'area', p.area,
    'via_name', p.via_name,
    'proceso_name', p.proceso_name,
    'practica_name', p.practica_name,
    'nivel_partida', p.nivel_partida,
    'nivel_prometido', v_terms.nivel_prometido,
    'fecha', v_terms.fecha,
    'evidencia', v_terms.evidencia,
    'dicha_ante_claustro', p.dicha_ante_claustro,
    'proposed_at', p.proposed_at,
    'made_at', p.made_at,
    'closed_at', p.closed_at,
    'realizador_name', CASE WHEN p.state IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
                            THEN p.final_realizador_name
                            WHEN v_cargo IS NULL THEN NULL
                            ELSE public.diseno_person_name(v_cargo) END,
    'contraparte_name', p.contraparte_name,
    'contraparte_accepted', p.state = 'propuesta' AND p.contraparte_accepted_round IS NOT DISTINCT FROM p.proposal_round,
    'necesita_contraparte', public.diseno_promesa_needs_contraparte(p.id),
    'espera_realizador', v_waits,
    'proponer_bloqueado', v_block,
    'plazo_vencido', p.state IN ('prometida', 'en_renegociacion') AND v_terms.fecha IS NOT NULL AND v_terms.fecha < v_today,
    'condiciones', v_cond,
    'hitos', v_hitos,
    'avances', v_avances,
    'renegociacion', v_rn,
    'terminos_anteriores', v_prev,
    'en_apoyo_de', v_parent,
    'sostienen', v_sost,
    'historia', v_hist,
    'puede', v_puede,
    'caller', jsonb_build_object('is_realizador', v_is_rz, 'is_contraparte', v_is_cp, 'is_provider', v_is_pv),
    'cierre', v_cierre,
    'reclamo', v_reclamo,
    'reconocimientos', v_recs,
    'puede_reconocer', v_prec,
    'nace_de', v_nace,
    'registro_posterior', v_regp);
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_view(uuid) IS
  'Diseño 2027: one promesa for its page, for a caller who may read it now (diseno_can_read_promesa_for); NULL for anybody else, a promesa that does not exist or is deleted, or a school that is off. Fields: promesa_id, diseno_id, school_id, year, subject_kind, subject_label (as stored), state, proposal_round, revision (send back as expected_revision with a save or an act), terms_id (send back with an act), practica_key, area, via_name, proceso_name, practica_name, nivel_partida, nivel_prometido, fecha, evidencia, dicha_ante_claustro, proposed_at, made_at, closed_at, realizador_name, contraparte_name, contraparte_accepted, necesita_contraparte, espera_realizador (guard 31), proponer_bloqueado (null, no_contraparte or choice_pending; for the person a cargo in borrador or devuelta), plazo_vencido, condiciones [{condicion_id, condicion_key, texto, provider_id (only for the person a cargo), provider_name, answer, answer_comment (only for the people who read the early history), answered_at, mine, alert_state (none, not_met or resolved), alert_comment and alert_at (of the latest alert), alert_answer_comment (of the latest answer to it)}], hitos [{hito_id, hito_key, nombre, mes_inicio, fecha_fin, evidencia, state, declared_at, declared_note, declared_links, people_named, reconocimiento, closed_at, returned_comment}], avances [{avance_id, hito_key, texto, links, author_name, created_at, answer_text, answered_by_name, answered_at}] (newest first), renegociacion (null, or in «En renegociación» {terms_id, terms_no, reason, nivel_prometido, fecha, evidencia, created_at, contraparte_accepted, condiciones [as above], hitos [as above]}), terminos_anteriores [{terms_id, terms_no, kind, status, nivel_prometido, fecha, evidencia, reason, decided_at}] (superseded, declined or abandoned terms), en_apoyo_de (null or {promesa_id, subject_kind, subject_label, realizador_name, via_name, practica_name, state}, only when the caller may read it), sostienen [{promesa_id, subject_kind, subject_label, realizador_name, practica_name, nivel_partida, nivel_prometido, state}] (only those the caller may read), historia [{acted_at, act, actor_name, actor_kind, from_state, to_state, proposal_round, comment}] (the audience: only rows from the making on), puede [{act}, {act, hito_key}, {act, avance_id} or {act, condicion_id}] (the acts this caller may do now, rows 1 to 28 of the state table: declarar_cumplimiento only when no hito of the terms in force is open, abrir_reclamo from prometida or en_renegociacion only once the agreed date has passed, proponer_reparacion only with no reparación pending, aceptar_reparacion and devolver_reparacion only with one pending, nueva_promesa only while no open promesa holds the práctica), caller {is_realizador, is_contraparte, is_provider}, cierre (null or {nivel_alcanzado, evidence_links, material_legado, que_funciono, que_no_funciono, que_recomiendo, declared_at, satisfaccion_at, reconocimiento, revoke_reason}), reclamo (null, or for those diseno_sees_reclamo_for lets read it {texto, opened_by_name, opened_at, reparaciones [{reparacion_id, round_no, texto, nueva_promesa_follows, proposed_at, decision, decision_comment, decided_at}]}), reconocimientos [{reconocimiento_id, hito_key, author_name, texto, created_at, mine}] (oldest first), puede_reconocer {promesa (boolean), hito_keys [uuid]} (diseno_can_recognise_for), nace_de (null or {promesa_id, practica_name, state}, only when the caller may read it), registro_posterior (null or {nivel, registered_month}, diseno_registro_posterior_for: legado readers only). No registro or score but registro_posterior''s level.';

REVOKE ALL ON FUNCTION public.diseno_promesa_view(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_view(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.diseno_esperan_respuesta()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.since, x.pid, x.how, x.cid, x.kind), '[]'::jsonb)
    FROM (
      SELECT pr.proposed_at AS since, pr.id AS pid, 'contraparte'::text AS how, NULL::text AS cid,
             'propuesta'::text AS kind,
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'contraparte',
               'condicion_id', NULL,
               'condicion_texto', NULL,
               'since', pr.proposed_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'propuesta',
               'hito_key', NULL) AS j
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'propuesta'
         AND pr.deleted_at IS NULL
         AND pr.contraparte_id = auth.uid()
         AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
         AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      SELECT pr.proposed_at, pr.id, 'provider', c.id::text, 'propuesta',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'provider',
               'condicion_id', c.id,
               'condicion_texto', c.texto,
               'since', pr.proposed_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'propuesta',
               'hito_key', NULL)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_condicion c
          ON c.terms_id = pr.current_terms_id AND c.removed_at IS NULL AND c.answer = 'pending'
         AND c.provider_key = auth.uid() AND c.provider_id IS NOT NULL
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'propuesta'
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      -- A renegotiation waiting for the contraparte (not accepted this round).
      SELECT t.created_at, pr.id, 'contraparte', NULL::text, 'renegociacion',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'contraparte',
               'condicion_id', NULL,
               'condicion_texto', NULL,
               'since', t.created_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'renegociacion',
               'hito_key', NULL)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_promesa_terms t
          ON t.promesa_id = pr.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'en_renegociacion'
         AND pr.contraparte_id = auth.uid()
         AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
         AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      -- A pending condición of the open renegotiation, for its provider.
      SELECT t.created_at, pr.id, 'provider', c.id::text, 'renegociacion',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'provider',
               'condicion_id', c.id,
               'condicion_texto', c.texto,
               'since', t.created_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'renegociacion',
               'hito_key', NULL)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_promesa_terms t
          ON t.promesa_id = pr.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
        JOIN public.diseno_condicion c
          ON c.terms_id = t.id AND c.removed_at IS NULL AND c.answer = 'pending'
         AND c.provider_key = auth.uid() AND c.provider_id IS NOT NULL
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'en_renegociacion'
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      -- A hito declared, for the contraparte (one entry per hito).
      SELECT h.declared_at, pr.id, 'contraparte', h.hito_key::text, 'hito',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'contraparte',
               'condicion_id', NULL,
               'condicion_texto', NULL,
               'since', h.declared_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'hito',
               'hito_key', h.hito_key)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_hito h
          ON h.terms_id = pr.current_terms_id AND h.removed_at IS NULL AND h.state = 'cumplimiento_declarado'
       WHERE auth.uid() IS NOT NULL
         AND pr.state IN ('prometida', 'en_renegociacion')
         AND pr.contraparte_id = auth.uid()
         AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      -- An open alert on a condición of the terms in force, for its provider;
      -- since: the time of the latest alert (its history row).
      SELECT COALESCE(al.acted_at, pr.updated_at), pr.id, 'provider', c.id::text, 'alerta',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'provider',
               'condicion_id', c.id,
               'condicion_texto', c.texto,
               'since', COALESCE(al.acted_at, pr.updated_at),
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'alerta',
               'hito_key', NULL)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_condicion c
          ON c.terms_id = pr.current_terms_id AND c.removed_at IS NULL AND c.alert_state = 'not_met'
         AND c.provider_key = auth.uid() AND c.provider_id IS NOT NULL
        LEFT JOIN LATERAL (SELECT a.acted_at FROM public.diseno_promesa_act a
                            WHERE a.promesa_id = pr.id AND a.act = 'alerta_condicion'
                              AND a.detail ->> 'condicion_id' = c.id::text
                            ORDER BY a.id DESC LIMIT 1) al ON true
       WHERE auth.uid() IS NOT NULL
         AND pr.state IN ('prometida', 'en_renegociacion')
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      -- The cumplimiento declared, for the contraparte (release 4, closing);
      -- since: the declaration.
      SELECT COALESCE(cl.declared_at, pr.updated_at), pr.id, 'contraparte', NULL::text, 'cumplimiento',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'contraparte',
               'condicion_id', NULL,
               'condicion_texto', NULL,
               'since', COALESCE(cl.declared_at, pr.updated_at),
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'cumplimiento',
               'hito_key', NULL)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        LEFT JOIN public.diseno_promesa_closing cl ON cl.promesa_id = pr.id
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'cumplimiento_declarado'
         AND pr.contraparte_id = auth.uid()
         AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
      UNION ALL
      -- A pending reparación, for the contraparte; since: its proposal.
      SELECT rp.proposed_at, pr.id, 'contraparte', NULL::text, 'reparacion',
             jsonb_build_object(
               'promesa_id', pr.id,
               'diseno_id', pr.diseno_id,
               'subject_kind', d.subject_kind,
               'subject_label', d.subject_label,
               'realizador_name', public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)),
               'practica_name', pr.practica_name,
               'as', 'contraparte',
               'condicion_id', NULL,
               'condicion_texto', NULL,
               'since', rp.proposed_at,
               'proposal_round', pr.proposal_round,
               'revision', pr.revision,
               'kind', 'reparacion',
               'hito_key', NULL)
        FROM public.diseno_promesa pr
        JOIN public.diseno d ON d.id = pr.diseno_id
        JOIN public.diseno_reparacion rp ON rp.promesa_id = pr.id AND rp.decision = 'pending'
       WHERE auth.uid() IS NOT NULL
         AND pr.state = 'en_reclamo'
         AND pr.contraparte_id = auth.uid()
         AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
         AND pr.deleted_at IS NULL
         AND public.diseno_switch_enabled(pr.school_id)
         AND public.diseno_has_school_tie_for(auth.uid(), pr.school_id)
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)) x
$$;

COMMENT ON FUNCTION public.diseno_esperan_respuesta() IS
  'Diseño 2027: «Esperan tu respuesta» for the caller, in switched-on schools, while both the caller and the realizador have an active role at the school: [{"promesa_id", "diseno_id", "subject_kind", "subject_label", "realizador_name", "practica_name", "as" (contraparte or provider), "condicion_id" and "condicion_texto" (provider only, else null), "since" (when the wait began), "proposal_round", "revision", "kind", "hito_key" (hito only, else null)}], oldest first. Kinds: propuesta (a promesa in «Propuesta» waiting for the caller as its contraparte, not yet accepted in this round, or as the provider of a pending condición, one entry per condición; since: when the round was proposed), renegociacion (an open renegotiation waiting for the caller as its contraparte, not yet accepted in this round, or as the provider of a pending condición of the new terms; since: when it was proposed), hito (a hito of the terms in force declared, waiting for the caller as the contraparte, one entry per hito; since: when it was declared), alerta (an open alert on a condición of the terms in force that names the caller; since: the latest alert), cumplimiento (a promesa in «Cumplimiento declarado» waiting for the caller as its contraparte; since: the declaration), reparacion (a pending reparación of a promesa «En reclamo» waiting for the caller as its contraparte; since: its proposal). [] when nothing waits.';

REVOKE ALL ON FUNCTION public.diseno_esperan_respuesta() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_esperan_respuesta() TO authenticated;

CREATE OR REPLACE FUNCTION public.diseno_esperan_any_for(p_person uuid)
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
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                WHERE pr.contraparte_id = p_person
                  AND pr.state = 'en_renegociacion'
                  AND pr.contraparte_accepted_round IS DISTINCT FROM pr.proposal_round
                  AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
                  AND EXISTS (SELECT 1 FROM public.diseno_promesa_terms t
                               WHERE t.promesa_id = pr.id AND t.kind = 'renegotiation' AND t.status = 'proposed')
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                 JOIN public.diseno_promesa_terms t
                   ON t.promesa_id = pr.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
                 JOIN public.diseno_condicion c ON c.terms_id = t.id
                WHERE c.provider_key = p_person
                  AND c.provider_id IS NOT NULL
                  AND c.removed_at IS NULL
                  AND c.answer = 'pending'
                  AND pr.state = 'en_renegociacion'
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                 JOIN public.diseno_hito h ON h.terms_id = pr.current_terms_id
                WHERE pr.contraparte_id = p_person
                  AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
                  AND h.removed_at IS NULL
                  AND h.state = 'cumplimiento_declarado'
                  AND pr.state IN ('prometida', 'en_renegociacion')
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                 JOIN public.diseno_condicion c ON c.terms_id = pr.current_terms_id
                WHERE c.provider_key = p_person
                  AND c.provider_id IS NOT NULL
                  AND c.removed_at IS NULL
                  AND c.alert_state = 'not_met'
                  AND pr.state IN ('prometida', 'en_renegociacion')
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                WHERE pr.contraparte_id = p_person
                  AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
                  AND pr.state = 'cumplimiento_declarado'
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id))
    OR EXISTS (SELECT 1
                 FROM public.diseno_promesa pr
                 JOIN public.diseno_reparacion rp ON rp.promesa_id = pr.id AND rp.decision = 'pending'
                WHERE pr.contraparte_id = p_person
                  AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)
                  AND pr.state = 'en_reclamo'
                  AND pr.deleted_at IS NULL
                  AND public.diseno_switch_enabled(pr.school_id)
                  AND public.diseno_has_school_tie_for(p_person, pr.school_id)
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)))
$$;

COMMENT ON FUNCTION public.diseno_esperan_any_for(uuid) IS
  'Diseño 2027, internal: whether «Esperan tu respuesta» holds anything for a given person, by the predicate of diseno_esperan_respuesta: a promesa in «Propuesta» waiting for them as its contraparte (not yet accepted in this round) or a pending condición of theirs; an open renegotiation waiting for them as its contraparte (not yet accepted in this round) or a pending condición of theirs in the new terms; a declared hito of the terms in force waiting for them as the contraparte; an open alert on a condición of the terms in force that names them; a promesa in «Cumplimiento declarado» or a pending reparación waiting for them as the contraparte; always in a switched-on school, while both they and the realizador are tied to the school. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_esperan_any_for(uuid) FROM PUBLIC, anon, authenticated, service_role;
