-- =============================================================================
-- 20261214100000_diseno_realising.sql — Diseño 2027, release 4, part 1 of 2
-- (realising a promesa: renegotiation, avances, hitos, alerts on condiciones,
-- the change of the person a cargo, reminders 12 and 18).
--
-- WHAT
--   * public.diseno_avance          a dated note of the realizador about a
--                                   promesa that is made, with links, perhaps
--                                   about one hito; the contraparte answers
--                                   it once
--   * new bodies, with the same signatures, of
--       diseno_promesa_act          opens rows 12 to 17 and 26 to 28 of the
--                                   state table (renegociar,
--                                   aceptar_renegociacion, cuenta_conmigo and
--                                   no_puedo in «En renegociación»,
--                                   rechazar_renegociacion,
--                                   retirar_renegociacion, avance,
--                                   declarar_hito, alerta_condicion,
--                                   dicha_ante_claustro, hito_satisfaccion,
--                                   hito_devolver, responder_avance,
--                                   responder_alerta); rows 18 to 25 stay
--                                   refused (invalid_transition) until the
--                                   closing part; the seeded state table is
--                                   not changed
--       diseno_on_ground_change     after the ensure step of an assignment,
--                                   row 29 (diseno_on_cargo_change)
--       diseno_promesa_notify_collaborators   adds event 14
--       diseno_notice_check         every branch kept; adds former_a_cargo
--                                   and the items of reminders 12 and 18
--       diseno_sweep                its three parts kept; the daily reminder
--                                   row gathers reminders 11, 12 and 18
--       diseno_promesa_view         every key kept; adds avances,
--                                   renegociacion, terminos_anteriores, the
--                                   hito and alert columns, and the new acts
--                                   in puede
--       diseno_esperan_respuesta    every key kept; adds kind and hito_key,
--       diseno_esperan_any_for      and the renegotiation, hito and alert
--                                   waits
--   * new internal functions (EXECUTE: nobody): diseno_links_valid,
--     diseno_renegotiation_agree, diseno_on_cargo_change,
--     diseno_reminder12_18_due, diseno_reminder_due
--   * events 13 (diseno_hito), 14 (diseno_avance), 15
--     (diseno_condicion_alerta), 16 (diseno_renegociacion) and 22
--     (diseno_cambio_a_cargo) through diseno_notice_enqueue; the new
--     entitlement kind former_a_cargo
--
-- DELETIONS THAT WORK TODAY KEEP WORKING
--   diseno_avance goes with its school (CASCADE) and with its promesa; the
--   people who wrote or answered: SET NULL, with the name kept beside them.
--   Nothing new references a course, a community or a registro.
--
-- RIGHTS
--   The new table: row security on, the forced-password-change guard,
--   everything revoked, then SELECT to authenticated under one rule (the
--   readers of the promesa). No role writes it directly; only the definer act
--   does. Every new function: fixed search path, everything revoked, then only
--   the EXECUTE grants named beside it. With a school's switch off every
--   function refuses or answers nothing for it, exactly as for a school that
--   is not the caller's.
--
-- TEST
--   supabase/tests/203-diseno-realising.sql
--
-- Additive only: a new table, its indexes, trigger and rule, functions,
-- grants and comments. No existing table or column changes; the replaced
-- functions keep their signatures.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. The avances of a promesa
-- -----------------------------------------------------------------------------
-- A dated note of the realizador about a promesa that is made, perhaps about
-- one of its hitos, with links; the contraparte may answer it once.
CREATE TABLE public.diseno_avance (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  year             smallint NOT NULL CHECK (year >= 2027 AND year <= 2100),
  promesa_id       uuid NOT NULL REFERENCES public.diseno_promesa(id) ON DELETE CASCADE,
  hito_key         uuid,
  texto            text NOT NULL CHECK (char_length(texto) >= 1 AND char_length(texto) <= 4000),
  links            jsonb NOT NULL DEFAULT '[]'::jsonb
                   CHECK (jsonb_typeof(links) = 'array' AND octet_length(links::text) <= 8192),
  author_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name      text NOT NULL CHECK (char_length(author_name) >= 1 AND char_length(author_name) <= 200),
  answer_text      text CHECK (char_length(answer_text) >= 1 AND char_length(answer_text) <= 2000),
  answered_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  answered_by_name text CHECK (char_length(answered_by_name) >= 1 AND char_length(answered_by_name) <= 200),
  answered_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_avance_answered CHECK ((answer_text IS NULL) = (answered_at IS NULL)),
  CONSTRAINT diseno_avance_answer_named CHECK ((answered_at IS NULL) = (answered_by_name IS NULL))
);

CREATE INDEX diseno_avance_promesa_idx ON public.diseno_avance (promesa_id, created_at);
CREATE INDEX diseno_avance_school_idx ON public.diseno_avance (school_id);
CREATE INDEX diseno_avance_author_idx ON public.diseno_avance (author_id);
CREATE INDEX diseno_avance_answered_by_idx ON public.diseno_avance (answered_by);

-- What was written never changes (only the one answer is added), and an
-- avance is removed only with its school.
CREATE TRIGGER diseno_avance_identity
  BEFORE UPDATE OR DELETE ON public.diseno_avance
  FOR EACH ROW EXECUTE FUNCTION public.diseno_guard_identity(
    'frozen=id,school_id,year,promesa_id,hito_key,texto,links,author_name,created_at',
    'author_id:profiles');

ALTER TABLE public.diseno_avance ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_avance');

REVOKE ALL ON TABLE public.diseno_avance FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.diseno_avance TO authenticated;

-- An avance: the readers of its promesa (DD 8.2; the switch and the tie are
-- inside the helper).
CREATE POLICY diseno_avance_read ON public.diseno_avance
  FOR SELECT TO authenticated
  USING (public.diseno_can_read_promesa(promesa_id));

COMMENT ON TABLE public.diseno_avance IS
  'Diseño 2027: the avances of a promesa (row 26 of the state table: a dated note of the realizador, perhaps about one hito, with links) and the one answer of the contraparte (row 27). Written only by diseno_promesa_act; read by the readers of the promesa.';
COMMENT ON COLUMN public.diseno_avance.id IS 'The avance.';
COMMENT ON COLUMN public.diseno_avance.school_id IS 'The school of the promesa. The row goes with the school.';
COMMENT ON COLUMN public.diseno_avance.year IS 'The year of the promesa.';
COMMENT ON COLUMN public.diseno_avance.promesa_id IS 'The promesa.';
COMMENT ON COLUMN public.diseno_avance.hito_key IS 'The hito it is about (the hito_key of a hito of the terms in force when written), or empty.';
COMMENT ON COLUMN public.diseno_avance.texto IS 'What the realizador wrote (1 to 4000 characters).';
COMMENT ON COLUMN public.diseno_avance.links IS 'The links: [{"url": "https://...", "label"?}], checked by diseno_links_valid.';
COMMENT ON COLUMN public.diseno_avance.author_id IS 'Who wrote it (live link; empty once the person is gone).';
COMMENT ON COLUMN public.diseno_avance.author_name IS 'The name of who wrote it, at the time.';
COMMENT ON COLUMN public.diseno_avance.answer_text IS 'The contraparte''s answer (once), or empty.';
COMMENT ON COLUMN public.diseno_avance.answered_by IS 'Who answered (live link).';
COMMENT ON COLUMN public.diseno_avance.answered_by_name IS 'The name of who answered, at the time.';
COMMENT ON COLUMN public.diseno_avance.answered_at IS 'When it was answered.';
COMMENT ON COLUMN public.diseno_avance.created_at IS 'When it was written.';

-- -----------------------------------------------------------------------------
-- 2. Internal helpers: links, the agreement of new terms, the collaborators' hook
-- -----------------------------------------------------------------------------
-- Whether a list of links is well formed: an array of at most 20 objects
-- (8192 bytes at most), each {"url": "https://..." (no spaces, at most 2000
-- characters), "label": text of at most 200 characters (or absent or null)};
-- with p_label_required every label must be given.
CREATE FUNCTION public.diseno_links_valid(p_links jsonb, p_label_required boolean)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item jsonb;
BEGIN
  IF p_links IS NULL OR jsonb_typeof(p_links) IS DISTINCT FROM 'array' THEN
    RETURN false;
  END IF;
  IF octet_length(p_links::text) > 8192 OR jsonb_array_length(p_links) > 20 THEN
    RETURN false;
  END IF;
  FOR v_item IN SELECT x.value FROM jsonb_array_elements(p_links) AS x(value) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RETURN false;
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(v_item) AS k(name) WHERE k.name NOT IN ('url', 'label')) THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(v_item -> 'url') IS DISTINCT FROM 'string' THEN
      RETURN false;
    END IF;
    IF NOT ((v_item ->> 'url') ~ '^https://[^[:space:]]+$') OR char_length(v_item ->> 'url') > 2000 THEN
      RETURN false;
    END IF;
    IF v_item ? 'label' AND jsonb_typeof(v_item -> 'label') NOT IN ('string', 'null') THEN
      RETURN false;
    END IF;
    IF char_length(COALESCE(v_item ->> 'label', '')) > 200 THEN
      RETURN false;
    END IF;
    IF COALESCE(p_label_required, false) AND btrim(COALESCE(v_item ->> 'label', '')) = '' THEN
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.diseno_links_valid(jsonb, boolean) IS
  'Diseño 2027, internal: whether a list of links is well formed: a JSON array of at most 20 objects and 8192 bytes, each {"url" (https://, no spaces, at most 2000 characters), "label" (at most 200 characters; optional unless p_label_required)} and no other key. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_links_valid(jsonb, boolean) FROM PUBLIC, anon, authenticated, service_role;

-- New terms of a promesa are agreed (rows 13 and 14): the hito rule of the
-- data design (6), then the terms change places.
CREATE FUNCTION public.diseno_renegotiation_agree(p_promesa_id uuid, p_terms_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old uuid;
  v_now timestamptz := now();
BEGIN
  SELECT pr.current_terms_id INTO v_old FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id;
  IF p_terms_id IS NULL OR v_old IS NULL OR v_old = p_terms_id
     OR NOT EXISTS (SELECT 1 FROM public.diseno_promesa_terms t
                     WHERE t.id = p_terms_id AND t.promesa_id = p_promesa_id AND t.status = 'proposed') THEN
    RETURN;
  END IF;
  -- A hito of the new terms whose key and content (nombre, mes_inicio,
  -- fecha_fin, evidencia) are those of a hito of the old terms takes its
  -- cycle (state and declaration columns); the old rows are untouched.
  UPDATE public.diseno_hito n
     SET state = o.state,
         declared_at = o.declared_at,
         declared_note = o.declared_note,
         declared_links = o.declared_links,
         people_named = o.people_named,
         reconocimiento = o.reconocimiento,
         closed_at = o.closed_at,
         returned_comment = o.returned_comment
    FROM public.diseno_hito o
   WHERE n.terms_id = p_terms_id AND n.removed_at IS NULL
     AND o.terms_id = v_old AND o.removed_at IS NULL
     AND o.hito_key = n.hito_key
     AND o.nombre IS NOT DISTINCT FROM n.nombre
     AND o.mes_inicio IS NOT DISTINCT FROM n.mes_inicio
     AND o.fecha_fin IS NOT DISTINCT FROM n.fecha_fin
     AND o.evidencia IS NOT DISTINCT FROM n.evidencia;
  UPDATE public.diseno_promesa_terms t SET status = 'superseded', decided_at = v_now WHERE t.id = v_old;
  UPDATE public.diseno_promesa_terms t SET status = 'agreed', decided_at = v_now WHERE t.id = p_terms_id;
  UPDATE public.diseno_promesa pr
     SET state = 'prometida', current_terms_id = p_terms_id, updated_at = v_now
   WHERE pr.id = p_promesa_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_renegotiation_agree(uuid, uuid) IS
  'Diseño 2027, internal: called by diseno_promesa_act (rows 13 and 14) under its locks when proposed renegotiation terms are agreed. Each hito of the new terms whose hito_key and content (nombre, mes_inicio, fecha_fin, evidencia) match a hito of the terms in force takes that hito''s state and declaration columns (the old rows are untouched); the terms in force become superseded and the new ones agreed (decided now); the promesa returns to prometida with the new terms in force. Does nothing for terms that are not proposed terms of the promesa. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_renegotiation_agree(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The collaborators' rows: events 6, 9, 10 and 17 as before, and event 14
-- (an avance).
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
  IF p_promesa_id IS NULL OR p_event_no IS NULL OR p_event_no NOT IN (6, 9, 10, 14, 17) THEN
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
  'Diseño 2027, internal: called by diseno_promesa_act, inside its transaction, at events 6 (diseno_promesa_propuesta), 9 (diseno_promesa_devuelta), 10 (diseno_promesa_hecha), 14 (diseno_avance) and 17 (diseno_promesa_revocada), with the occurrence and the common payload. Writes one ledger row (notice only, entitlement collaborator, reference the diseño) for every active collaborator of the promesa''s diseño; never the actor; a person already told of the same occurrence is not told twice. Any other event number does nothing. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. The acts (rows 12 to 17 and 26 to 28 opened; rows 18 to 25 still refused)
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
  -- under the row lock: required for proponer (absent, not a number or
  -- another value: stale); for any other act, checked when given.
  IF jsonb_typeof(v_payload) = 'object'
     AND (p_act IN ('proponer', 'renegociar')
          OR (v_payload ? 'expected_revision' AND jsonb_typeof(v_payload -> 'expected_revision') <> 'null'))
     AND NOT COALESCE(CASE WHEN jsonb_typeof(v_payload -> 'expected_revision') = 'number'
                           THEN (v_payload ->> 'expected_revision')::numeric = p.revision::numeric END, false) THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '55000';
  END IF;

  -- The caller's parts, from the data only.
  v_cargo := public.diseno_a_cargo_person(p.diseno_id);
  v_is_rz := COALESCE(p.state NOT IN ('revocada', 'cumplida', 'cerrada_con_reparacion')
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
  -- Release 4, first part: rows 12 to 17 and 26 to 28 are open; rows 18 to
  -- 25 (closing, reclamo, reparación, the promesa born of it) wait for the
  -- closing part, refused exactly as before. Row 29 is a system step and is
  -- never reached here.
  IF NOT FOUND OR v_tr.release > 4 OR v_tr.row_no BETWEEN 18 AND 25 OR p_act = 'editar' THEN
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
    'nueva_promesa_id', NULL);
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) IS
  'Diseño 2027: every act on a promesa but the edit (rows 1, 2, 4 to 17 and 26 to 28 of the state table; rows 18 to 25 come with the closing part and are refused as invalid_transition until then). Locks the diseño row (FOR NO KEY UPDATE) and then the promesa row, the order diseno_contraparte_assign, diseno_contraparte_choose, diseno_on_contraparte_changed and the change of person a cargo keep; refuses stale when its state, proposal_round or the id of the terms the act is about (the open renegotiation''s in «En renegociación», the terms in force otherwise) are not p_expected_state, p_expected_round and p_expected_terms_id, or when p_payload.expected_revision (an integer: required for proponer and renegociar, checked for any other act when given) is not the promesa''s revision now; works out the caller''s parts from the data (realizador = the person a cargo now; contraparte = the stored contraparte with the tie, not the person a cargo; provider = named in a condición of the terms the act is about, and for responder_alerta of the terms in force); looks up diseno_transition. Release 3 acts as before: proponer, eliminar, aceptar, devolver, cuenta_conmigo, no_puedo, retirar, revocar. Release 4 acts: renegociar (prometida; realizador; {"reason", "nivel_prometido", "fecha", "evidencia", "condiciones": [{"condicion_key"?, "texto", "provider_id"}], "hitos": [{"hito_key"?, "nombre", "mes_inicio", "fecha_fin", "evidencia"}]} all required; new terms renegotiation/proposed, a new round; A7a; events 16 and 7), aceptar_renegociacion (contraparte; {"comment"} optional; agreed at once when every condición of the new terms is «Cuenta conmigo», else recorded; event 16), cuenta_conmigo and no_puedo in «En renegociación» (provider of the new terms; as rows 6 and 7; a «No puedo» ends the renegotiation with the old terms; events 8, and 16 for no_puedo), rechazar_renegociacion (contraparte; {"comment"} required; event 16), retirar_renegociacion (realizador; no notice), avance ({"texto"} required, {"links", "hito_key"} optional; event 14), declarar_hito ({"hito_key", "note", "links" (at least one)} required, {"people_named"} optional; a hito pendiente or devuelto; event 13), alerta_condicion ({"condicion_id", "comment"} required; an agreed condición; event 15), dicha_ante_claustro ({"fecha"} of the promesa''s year), hito_satisfaccion ({"hito_key", "reconocimiento"}; a declared hito becomes cerrado; event 13), hito_devolver ({"hito_key", "comment"}; event 13), responder_avance ({"avance_id", "comment"}; once), responder_alerta ({"condicion_id", "resuelta" boolean} required, {"comment"} optional; an open alert of the caller''s condición). When new terms are agreed the old ones are superseded and a hito of the new terms takes the cycle of the old row with the same key and the same content (diseno_renegotiation_agree). Event 10 only from «Propuesta». Every act raises the revision by exactly 1. Returns {"promesa_id", "state", "proposal_round", "terms_id", "revision", "deleted", "nueva_promesa_id" (null in this part)}. Errors: P0002 not_found; 55000 stale, invalid_transition, promesa_waits, no_contraparte, already_accepted, renegotiation_open, hito_not_open, hito_not_declared, already_answered, alert_open, alert_not_open; 22023 invalid_payload, comment_too_long, comment_required, reason_required, condicion_required, not_your_condicion, condicion_not_pending, invalid_niveles, invalid_fecha, evidencia_required, invalid_evidencia, hito_required, hito_incomplete, condicion_incomplete, provider_not_eligible, invalid_hitos, invalid_condiciones, texto_required, text_too_long, links_required, invalid_links, unknown_hito, unknown_avance, unknown_condicion, reconocimiento_required, answer_required, note_required. Any error writes nothing.';

REVOKE ALL ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Row 29: the change of the person a cargo
-- -----------------------------------------------------------------------------
-- Row 29 (system): the person a cargo of a subject changed inside a confirmed
-- year. Called by diseno_on_ground_change, after the ensure step, when an
-- assignment of the subject ended replaced in this very transaction (the
-- assign act writes the ground log row naming the new and the replaced
-- assignment; both are read from it, so two changes in one transaction are
-- each handled with their own pair).
CREATE FUNCTION public.diseno_on_cargo_change(
  p_school_id      integer,
  p_year           smallint,
  p_course_year_id uuid,
  p_area           text
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_new     public.diseno_assignment%ROWTYPE;
  v_old     public.diseno_assignment%ROWTYPE;
  v_old_id  uuid;
  v_did     uuid;
  v_pass    boolean;
  v_detail  jsonb;
  v_base    jsonb;
  v_occ     text;
  v_cp      uuid;
  v_comms   uuid[];
  v_now     timestamptz := now();
  r         record;
BEGIN
  IF p_school_id IS NULL OR p_year IS NULL OR num_nonnulls(p_course_year_id, p_area) <> 1
     OR NOT public.diseno_switch_enabled(p_school_id) THEN
    RETURN;
  END IF;
  -- The new assignment: the active one of the subject.
  SELECT a.* INTO v_new
    FROM public.diseno_assignment a
   WHERE a.school_id = p_school_id AND a.year = p_year AND a.is_active
     AND ((p_course_year_id IS NOT NULL AND a.course_year_id = p_course_year_id)
          OR (p_area IS NOT NULL AND a.area = p_area AND a.course_year_id IS NULL));
  IF v_new.id IS NULL THEN
    RETURN;
  END IF;
  -- The assignment it replaced, from the ground log row of the assign act.
  SELECT NULLIF(gl.detail ->> 'replaced', '')::uuid INTO v_old_id
    FROM public.diseno_ground_log gl
   WHERE gl.school_id = p_school_id
     AND gl.act = 'assign'
     AND gl.detail ->> 'assignment' = v_new.id::text
   ORDER BY gl.id DESC
   LIMIT 1;
  IF v_old_id IS NULL THEN
    RETURN;
  END IF;
  SELECT a.* INTO v_old FROM public.diseno_assignment a WHERE a.id = v_old_id;
  -- Only a replacement made in this transaction (ended_at is the
  -- transaction's time) and of another person.
  IF v_old.id IS NULL OR v_old.is_active OR v_old.end_reason IS DISTINCT FROM 'replaced'
     OR v_old.ended_at IS DISTINCT FROM v_now OR v_old.person_key = v_new.person_key THEN
    RETURN;
  END IF;
  v_did := public.diseno_find_diseno(p_school_id, p_year, p_course_year_id, p_area);
  IF v_did IS NULL THEN
    RETURN;
  END IF;

  -- The lock order of every writer of a promesa: the diseño row, then the
  -- promesa rows in id order.
  PERFORM 1 FROM public.diseno d WHERE d.id = v_did FOR NO KEY UPDATE;
  v_pass := COALESCE((SELECT s.value FROM public.diseno_setting s WHERE s.key = 'cargo_change_passes_promesas'),
                     'true'::jsonb) = 'true'::jsonb;
  v_detail := jsonb_build_object('from_name', left(v_old.person_name, 200),
                                 'to_name', left(v_new.person_name, 200),
                                 'assignment_id', v_new.id);
  v_comms := public.diseno_person_communities(v_old.person_key, p_school_id);

  FOR r IN
    SELECT pr.id, pr.state
      FROM public.diseno_promesa pr
     WHERE pr.diseno_id = v_did
       AND pr.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM public.diseno_transition t
                    WHERE t.from_state = pr.state AND t.actor_kind = 'system'
                      AND t.act = 'cambio_a_cargo' AND t.release = 4)
     ORDER BY pr.id
       FOR UPDATE
  LOOP
    IF v_pass OR r.state IN ('borrador', 'propuesta', 'devuelta') THEN
      -- The promesa passes to the new person in its state. A promesa not
      -- yet made (borrador, propuesta, devuelta) always passes: revoking it
      -- would show its unmade terms to the audience.
      UPDATE public.diseno_promesa pr
         SET revision = pr.revision + 1, updated_at = v_now
       WHERE pr.id = r.id;
      PERFORM public.diseno_promesa_log(r.id, 'cambio_a_cargo', v_actor, 'system', r.state, r.state, NULL, v_detail);
    ELSE
      -- Revoked, frozen to the earlier person; an open renegotiation is
      -- abandoned.
      UPDATE public.diseno_promesa_terms t SET status = 'abandoned', decided_at = v_now
       WHERE t.promesa_id = r.id AND t.status IN ('editing', 'proposed');
      UPDATE public.diseno_promesa pr
         SET state = 'revocada',
             final_realizador_key = v_old.person_key,
             final_realizador_id = v_old.person_id,
             final_realizador_name = left(v_old.person_name, 200),
             final_community_ids = COALESCE(v_comms, '{}'::uuid[]),
             closed_at = v_now,
             revision = pr.revision + 1,
             updated_at = v_now
       WHERE pr.id = r.id;
      PERFORM public.diseno_promesa_log(r.id, 'cambio_a_cargo', v_actor, 'system', r.state, 'revocada',
                                        'Cambió la persona a cargo del curso', v_detail);
    END IF;
  END LOOP;

  -- Event 22, once per change: the new person, the earlier person, the
  -- contraparte, the collaborators. The actor is never told (the ledger skips
  -- them) and nobody twice (the ledger's key). The earlier person's link is
  -- the Diseño 2027 home only while that home still has something of theirs
  -- after the change (diseno_home_has_anything_for, the menu's rule: an empty
  -- home is not found); else the platform's start page, the address behind
  -- the sidebar's «Mi Panel».
  v_base := public.diseno_people_payload(v_did, v_actor)
            || jsonb_build_object('new_name', left(v_new.person_name, 200),
                                  'earlier_name', left(v_old.person_name, 200));
  v_occ := 'cargo:' || v_new.id::text;
  IF v_new.person_id IS NOT NULL THEN
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 22::smallint, 'diseno_cambio_a_cargo', v_occ, v_new.person_id, 'notice_email',
      'a_cargo', v_did::text, v_base || jsonb_build_object('to', 'nueva', 'path', '/diseno/' || v_did::text), false);
  END IF;
  IF v_old.person_id IS NOT NULL THEN
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 22::smallint, 'diseno_cambio_a_cargo', v_occ, v_old.person_id, 'notice_email',
      'former_a_cargo', v_old.id::text,
      v_base || jsonb_build_object('to', 'anterior',
                                   'path', CASE WHEN public.diseno_home_has_anything_for(v_old.person_id)
                                                THEN '/diseno' ELSE '/dashboard' END),
      false);
  END IF;
  v_cp := public.diseno_resolve_contraparte(v_did);
  IF v_cp IS NOT NULL AND v_cp IS DISTINCT FROM v_new.person_id THEN
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 22::smallint, 'diseno_cambio_a_cargo', v_occ, v_cp, 'notice_email',
      'legado_reader', v_did::text,
      v_base || jsonb_build_object('to', 'contraparte', 'path', '/diseno/' || v_did::text), false);
  END IF;
  FOR r IN
    SELECT c.person_id
      FROM public.diseno_collaborator c
     WHERE c.diseno_id = v_did AND c.removed_at IS NULL
       AND public.diseno_is_collaborator_for(c.person_id, v_did)
     ORDER BY c.added_at, c.person_id
  LOOP
    PERFORM public.diseno_notice_enqueue(
      p_school_id, 22::smallint, 'diseno_cambio_a_cargo', v_occ, r.person_id, 'notice',
      'collaborator', v_did::text,
      v_base || jsonb_build_object('to', 'collaborator', 'path', '/diseno/' || v_did::text), false);
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_cargo_change(integer, smallint, uuid, text) IS
  'Diseño 2027, internal (row 29 of the state table): called by diseno_on_ground_change after the ensure step of an assignment in a confirmed year. Acts only when the subject''s earlier assignment ended replaced in this very transaction (the pair named by the assign act''s ground log row) by another person, in a switched-on school, and the subject has a diseño. Locks the diseño row and then its promesa rows in id order. Each open promesa (borrador, propuesta, devuelta, prometida, en_renegociacion, cumplimiento_declarado, en_reclamo): with the setting cargo_change_passes_promesas true it passes to the new person in its state (revision + 1, history row cambio_a_cargo, kind system, detail {from_name, to_name, assignment_id}); with the setting false a promesa already made (prometida, en_renegociacion, cumplimiento_declarado, en_reclamo) becomes revocada, frozen to the earlier person (key, live link, name, communities now), its open renegotiation abandoned, history comment «Cambió la persona a cargo del curso», while one not yet made passes as with true. The stored and the chosen contraparte are left as they are. Then event 22 once (diseno_cambio_a_cargo, cargo:<new assignment id>): the new person (notice_email, a_cargo, the diseño), the earlier person (notice_email, former_a_cargo, the ended assignment), the contraparte resolved now (notice_email, legado_reader, the diseño), the active collaborators (notice, collaborator, the diseño); payload diseno_people_payload + to (nueva, anterior, contraparte, collaborator), new_name, earlier_name, path (the diseño''s page, except the earlier person''s: /diseno while diseno_home_has_anything_for still holds for them after the change, else /dashboard, the platform''s start page). No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_on_cargo_change(integer, smallint, uuid, text) FROM PUBLIC, anon, authenticated, service_role;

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
    -- Row 29: an assignment that replaced another one in this transaction.
    IF p_step = 'assignment' THEN
      PERFORM public.diseno_on_cargo_change(p_school_id, v_year, p_course_year_id, p_area);
    END IF;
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
  'Diseño 2027, internal hook: called after a switching on (no year: the design year), a confirmation of the year (no subject: every active assignment of the year) and an assignment in a confirmed year (its subject). Runs diseno_ensure_diseno for each, which decides on what it reads after its locks. After the ensure step of an assignment (p_step assignment, a subject given) it runs diseno_on_cargo_change (row 29: the promesas of the subject and event 22, when the assignment replaced another person''s in this transaction).';

REVOKE ALL ON FUNCTION public.diseno_on_ground_change(integer, smallint, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Reminders 12 and 18 in the daily row; the entitlement check
-- -----------------------------------------------------------------------------
-- The items of reminders 12 and 18 due on a Chile day (DD 11.3, PRD 10): a
-- promesa «Prometida» or «En renegociación» of a switched-on school whose
-- realizador has an active role. 18: the date of the terms in force, 8 to 30
-- days away (m30), 0 to 7 days away (m7), passed (0). 12: a hito of the
-- terms in force pendiente or devuelto, 0 to 7 days to its fecha_fin (m7),
-- passed (0). The realizador is reminded at every mark; the valid contraparte
-- only once the date has passed. One item per mark, terms and person.
CREATE FUNCTION public.diseno_reminder12_18_due(p_today date)
RETURNS TABLE (item_key text, person_id uuid, promesa_id uuid, school_id integer, reminder_no smallint,
               waits_as text, item_as text, days integer, when_mark text, fecha date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH base AS (
    SELECT pr.id AS pid, pr.school_id AS sid, pr.current_terms_id AS tid, pr.contraparte_id AS cp,
           public.diseno_a_cargo_person(pr.diseno_id) AS rz
      FROM public.diseno_promesa pr
     WHERE pr.state IN ('prometida', 'en_renegociacion')
       AND pr.deleted_at IS NULL
       AND pr.current_terms_id IS NOT NULL
       AND p_today IS NOT NULL
       AND public.diseno_switch_enabled(pr.school_id)
       AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
  ), dated AS (
    SELECT b.pid, b.sid, b.tid, b.cp, b.rz, 18::smallint AS rno, b.pid::text AS what, t.fecha AS f
      FROM base b
      JOIN public.diseno_promesa_terms t ON t.id = b.tid
     WHERE t.fecha IS NOT NULL
    UNION ALL
    SELECT b.pid, b.sid, b.tid, b.cp, b.rz, 12::smallint, h.hito_key::text, h.fecha_fin
      FROM base b
      JOIN public.diseno_hito h ON h.terms_id = b.tid AND h.removed_at IS NULL
     WHERE h.state IN ('pendiente', 'devuelto')
       AND h.fecha_fin IS NOT NULL
  ), marked AS (
    SELECT x.*,
           CASE WHEN x.f < p_today THEN '0'
                WHEN x.f - p_today <= 7 THEN 'm7'
                WHEN x.rno = 18 AND x.f - p_today <= 30 THEN 'm30' END AS mark
      FROM dated x
  )
  SELECT 'r' || m.rno::text || ':' || m.what || ':' || m.tid::text || ':' || m.mark || ':' || w.who::text,
         w.who, m.pid, m.sid, m.rno, w.waits, w.item_as, (p_today - m.f), m.mark, m.f
    FROM marked m
   CROSS JOIN LATERAL (
     SELECT m.rz AS who, NULL::text AS waits, 'realizador'::text AS item_as
     UNION ALL
     SELECT m.cp, 'contraparte', 'contraparte'
      WHERE m.mark = '0'
        AND m.cp IS NOT NULL
        AND m.cp IS DISTINCT FROM m.rz
        AND public.diseno_is_promesa_contraparte_for(m.cp, m.pid)) w
   WHERE m.mark IS NOT NULL
     AND w.who IS NOT NULL
$$;

COMMENT ON FUNCTION public.diseno_reminder12_18_due(date) IS
  'Diseño 2027, internal: the items of reminders 12 and 18 due on a Chile day, as rows like diseno_reminder11_due: item_key (r12:<hito_key>:<terms_id>:<m7|0>:<person> or r18:<promesa>:<terms_id>:<m30|m7|0>:<person>), person, promesa, school, reminder_no, waits_as (empty for the realizador, contraparte), item_as (realizador or contraparte), days (today minus the date: negative before it), when_mark (m30, m7 or 0) and fecha. Due for a promesa «Prometida» or «En renegociación» of a switched-on school whose realizador has an active role: 18 on the date of the terms in force (m30 when 8 to 30 days away, m7 when 0 to 7, 0 once passed), 12 on the fecha_fin of each hito of the terms in force still pendiente or devuelto (m7 when 0 to 7 days away, 0 once passed); the realizador at every mark, the valid contraparte (not the person a cargo) once the date has passed. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_reminder12_18_due(date) FROM PUBLIC, anon, authenticated, service_role;

-- Every reminder item due on a Chile day, the three reminders together, for
-- the daily row of diseno_sweep.
CREATE FUNCTION public.diseno_reminder_due(p_today date)
RETURNS TABLE (item_key text, person_id uuid, promesa_id uuid, school_id integer, reminder_no smallint,
               proposal_round integer, waits_as text, item_as text, days integer, when_mark text, fecha date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.item_key, a.person_id, a.promesa_id, a.school_id, 11::smallint, a.proposal_round, a.waits_as, a.waits_as,
         a.days, NULL::text, NULL::date
    FROM public.diseno_reminder11_due(p_today) a
  UNION ALL
  SELECT b.item_key, b.person_id, b.promesa_id, b.school_id, b.reminder_no, NULL::integer, b.waits_as, b.item_as,
         b.days, b.when_mark, b.fecha
    FROM public.diseno_reminder12_18_due(p_today) b
$$;

COMMENT ON FUNCTION public.diseno_reminder_due(date) IS
  'Diseño 2027, internal: the items of reminders 11 (diseno_reminder11_due), 12 and 18 (diseno_reminder12_18_due) due on a Chile day, together: item_key, person_id, promesa_id, school_id, reminder_no, proposal_round (11 only), waits_as (as stored in diseno_reminder_item), item_as (the "as" of the payload item), days, when_mark and fecha (12 and 18 only). Read by diseno_sweep. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_reminder_due(date) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.diseno_sweep(p_limit integer)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r       record;
  v_done  integer := 0;
  v_max   integer := GREATEST(LEAST(COALESCE(p_limit, 0), 500), 0);
  v_today date := (now() AT TIME ZONE 'America/Santiago')::date;
  v_day   text;
  v_sid   integer;
  v_items jsonb;
  v_total integer;
  v_pay   jsonb;
  v_nid   uuid;
  v_people uuid[];
  v_locked uuid[];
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

  -- Reminders 11, 12 and 18 (diseno_reminder_due): one row per person per
  -- Chile day, with its items recorded in the same transaction. A person
  -- who already has today's row waits for tomorrow; an item already
  -- recorded is never listed again, unless the row it was recorded in ended
  -- without leaving at all (both channels given up or expired: the check
  -- refused it, for instance because another of its items no longer held,
  -- or a newer row was sent instead): such an item is free again and moves
  -- to the new row.
  v_day := to_char(v_today, 'YYYY-MM-DD');
  -- The people of this batch.
  SELECT COALESCE(array_agg(x.person_id ORDER BY x.person_id), '{}'::uuid[])
    INTO v_people
    FROM (SELECT u.person_id
            FROM public.diseno_reminder_due(v_today) u
           WHERE NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                               JOIN public.diseno_notice rn ON rn.id = ri.notice_id
                              WHERE ri.item_key = u.item_key
                                AND NOT (rn.bell_status IN ('dropped', 'expired')
                                         AND rn.email_status IN ('dropped', 'expired', 'not_applicable')))
             AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                              WHERE n.event_type = 'diseno_recordatorios'
                                AND n.occurrence = 'day:' || v_day
                                AND n.recipient_id = u.person_id)
           GROUP BY u.person_id
           ORDER BY u.person_id
           LIMIT v_max) x;
  -- The whole lock set of the batch, BEFORE any item is written, in the
  -- order every writer of a contraparte or a promesa keeps (the assign act
  -- and row 30): first the diseño rows of every promesa an item of the batch
  -- may name, in id order, then those promesa rows, diseño by diseño in id
  -- order (the share lock the items' references take anyway). FOR SHARE on
  -- a diseño row makes an assignment, a choice, a save or an act on it wait
  -- until this step ends (and this step waits for one already running); the
  -- items written below name only these promesas, so no lock is taken later
  -- in another order. A promesa that becomes due meanwhile waits for the
  -- next run.
  SELECT COALESCE(array_agg(DISTINCT u.promesa_id), '{}'::uuid[])
    INTO v_locked
    FROM public.diseno_reminder_due(v_today) u
   WHERE u.person_id = ANY (v_people);
  PERFORM 1
     FROM public.diseno d
    WHERE d.id IN (SELECT pr.diseno_id FROM public.diseno_promesa pr WHERE pr.id = ANY (v_locked))
    ORDER BY d.id
      FOR SHARE OF d;
  PERFORM 1
     FROM public.diseno_promesa pr
    WHERE pr.id = ANY (v_locked)
    ORDER BY pr.diseno_id, pr.id
      FOR KEY SHARE;
  FOR r IN
    SELECT x.person_id
      FROM unnest(v_people) AS x(person_id)
     ORDER BY x.person_id
  LOOP
    -- The ledger row belongs to one school: the school of the person's
    -- longest-waiting item; items of another school wait for a later day.
    SELECT u.school_id INTO v_sid
      FROM public.diseno_reminder_due(v_today) u
     WHERE u.person_id = r.person_id
       AND u.promesa_id = ANY (v_locked)
       AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                         JOIN public.diseno_notice rn ON rn.id = ri.notice_id
                        WHERE ri.item_key = u.item_key
                          AND NOT (rn.bell_status IN ('dropped', 'expired')
                                   AND rn.email_status IN ('dropped', 'expired', 'not_applicable')))
     ORDER BY u.days DESC, u.promesa_id
     LIMIT 1;
    -- Nothing of this person is due any more among the locked promesas (an
    -- act ended it meanwhile): nothing is written for them in this run.
    IF v_sid IS NULL THEN
      CONTINUE;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'subject_label', left(d.subject_label, 100),
                      'realizador_name', left(public.diseno_person_name(public.diseno_a_cargo_person(pr.diseno_id)), 100),
                      'as', u.item_as,
                      'days', u.days,
                      'path', '/diseno/promesas/' || u.promesa_id::text)
                    -- Reminders 12 and 18 add which reminder, when and the
                    -- date; the items of reminder 11 keep their five keys.
                    || CASE WHEN u.reminder_no = 11 THEN '{}'::jsonb
                            ELSE jsonb_build_object('reminder_no', u.reminder_no, 'when', u.when_mark,
                                                    'fecha', u.fecha) END
                    ORDER BY u.rn) FILTER (WHERE u.rn <= 15), '[]'::jsonb),
           count(*)::integer
      INTO v_items, v_total
      FROM (SELECT x.*, row_number() OVER (ORDER BY x.days DESC, x.promesa_id) AS rn
              FROM public.diseno_reminder_due(v_today) x
             WHERE x.person_id = r.person_id
               AND x.school_id = v_sid
               AND x.promesa_id = ANY (v_locked)
               AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item ri
                                JOIN public.diseno_notice rn ON rn.id = ri.notice_id
                               WHERE ri.item_key = x.item_key
                                 AND NOT (rn.bell_status IN ('dropped', 'expired')
                                          AND rn.email_status IN ('dropped', 'expired', 'not_applicable')))) u
      JOIN public.diseno_promesa pr ON pr.id = u.promesa_id
      JOIN public.diseno d ON d.id = pr.diseno_id;

    -- The ledger holds at most 4096 bytes: at most 15 items, fewer if needed,
    -- and always the total count.
    v_pay := jsonb_build_object('count', v_total, 'items', v_items, 'path', '/diseno');
    WHILE octet_length(v_pay::text) > 4000 AND jsonb_array_length(v_items) > 0 LOOP
      v_items := v_items - (jsonb_array_length(v_items) - 1);
      v_pay := jsonb_build_object('count', v_total, 'items', v_items, 'path', '/diseno');
    END LOOP;

    v_nid := public.diseno_notice_enqueue(
      v_sid, 11::smallint, 'diseno_recordatorios', 'day:' || v_day, r.person_id, 'notice_email',
      'reminder', v_day, v_pay, false);
    IF v_nid IS NOT NULL THEN
      -- An item recorded in a row that ended without leaving moves here.
      UPDATE public.diseno_reminder_item ri
         SET notice_id = v_nid, waits_as = u.waits_as, created_at = now()
        FROM public.diseno_reminder_due(v_today) u
       WHERE u.person_id = r.person_id AND u.school_id = v_sid
         AND u.promesa_id = ANY (v_locked)
         AND ri.item_key = u.item_key
         AND EXISTS (SELECT 1 FROM public.diseno_notice rn
                      WHERE rn.id = ri.notice_id
                        AND rn.bell_status IN ('dropped', 'expired')
                        AND rn.email_status IN ('dropped', 'expired', 'not_applicable'));
      -- Only items of promesas locked above (their rows are held already).
      INSERT INTO public.diseno_reminder_item
        (item_key, recipient_id, notice_id, school_id, promesa_id, reminder_no, proposal_round, waits_as)
      SELECT u.item_key, u.person_id, v_nid, u.school_id, u.promesa_id, u.reminder_no, u.proposal_round, u.waits_as
        FROM public.diseno_reminder_due(v_today) u
       WHERE u.person_id = r.person_id AND u.school_id = v_sid
         AND u.promesa_id = ANY (v_locked)
       ORDER BY u.promesa_id, u.item_key
      ON CONFLICT (item_key) DO NOTHING;
      v_done := v_done + 1;
    END IF;
  END LOOP;

  RETURN v_done;
END;
$$;

COMMENT ON FUNCTION public.diseno_sweep(integer) IS
  'Diseño 2027: the hourly catch-up step (service role only). Takes at most p_limit (up to 500) effective assignments of switched-on schools whose subject has no diseño yet, or whose diseño has not delivered the inherited current informe to the person a cargo now (so a change of person inside the year is caught too), runs diseno_ensure_diseno for each and counts them. Then, separately and also at most p_limit, it writes event 24 (the row the loading writes: notice_email, informe_person, the informe as reference, never reactivated) for each active person of an informe with a current version, in a switched-on school, who may read it now (diseno_can_read_informe_for) and has no event 24 row for that informe; these rows are not counted. Then reminders 11, 12 and 18 (diseno_reminder_due: diseno_reminder11_due and diseno_reminder12_18_due): for at most p_limit people with an item due and not yet sent and no reminder row for today (Chile), one ledger row (event 11, diseno_recordatorios, day:<Chile date>, notice and email, entitlement reminder, reference the date) with the items of one school, the three reminders together: payload {"count" (all the items), "items" (at most 15, fewer if the 4096-byte limit needs it: {"subject_label", "realizador_name", "as" (contraparte or provider for 11; realizador or contraparte for 12 and 18), "days" (11: days waiting; 12 and 18: today minus the date, negative before it), "path"}, and for 12 and 18 also "reminder_no", "when" (m30, m7 or 0) and "fecha"), "path": "/diseno"}, and every item recorded in diseno_reminder_item in the same transaction (reminder_no 11, 12 or 18; waits_as empty for the realizador); before it writes any reminder row or item it locks, for the whole batch, the diseño rows of every promesa an item of the batch may name (FOR SHARE, in id order) and then those promesa rows (FOR KEY SHARE, diseño by diseño in id order), the order of diseno_contraparte_assign and row 30, and writes only items of those promesas in this run (an item already recorded is not listed again, unless the row it was recorded in ended with both channels given up or expired: it is then free again and moves to the new row); each person so reminded is counted. Whether a row may be sent (every item still holds; one per person per Chile day; only the newest pending one) is decided at dispatch by diseno_notice_check. Returns the count; called until it returns 0; an interrupted batch is continued by the next call.';

REVOKE ALL ON FUNCTION public.diseno_sweep(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sweep(integer) TO service_role;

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
                                            AND c.provider_id = r.recipient_id)))
                 UNION ALL
                 -- Reminders 12 (a hito's date) and 18 (the promesa's date):
                 -- the promesa is still «Prometida» or «En renegociación», the
                 -- terms named by the item are still the terms in force, the
                 -- recipient is still its realizador (waits_as empty) or its
                 -- valid contraparte, and for 12 the hito is still open.
                 SELECT 1
                   FROM public.diseno_promesa pr
                  WHERE pr.id = ri.promesa_id
                    AND ri.recipient_id = r.recipient_id
                    AND ri.reminder_no IN (12, 18)
                    AND left(ri.item_key, 4) = 'r' || ri.reminder_no::text || ':'
                    AND pr.deleted_at IS NULL
                    AND pr.state IN ('prometida', 'en_renegociacion')
                    AND split_part(ri.item_key, ':', 3) = pr.current_terms_id::text
                    AND public.diseno_can_read_promesa_for(r.recipient_id, pr.id)
                    AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)
                    AND ((ri.waits_as IS NULL
                          AND public.diseno_is_a_cargo_for(r.recipient_id, pr.diseno_id))
                         OR (ri.waits_as = 'contraparte'
                             AND public.diseno_is_promesa_contraparte_for(r.recipient_id, pr.id)
                             AND pr.contraparte_id IS DISTINCT FROM public.diseno_a_cargo_person(pr.diseno_id)))
                    AND (ri.reminder_no = 18
                         OR EXISTS (SELECT 1 FROM public.diseno_hito h
                                     WHERE h.terms_id = pr.current_terms_id
                                       AND h.removed_at IS NULL
                                       AND h.hito_key::text = split_part(ri.item_key, ':', 2)
                                       AND h.state IN ('pendiente', 'devuelto')))))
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

  -- The person of the assignment referenced, once it ended replaced by a
  -- change of person a cargo inside the year (event 22 to the earlier
  -- person): the notice keeps its own right although the access has ended.
  IF r.entitlement = 'former_a_cargo' THEN
    IF EXISTS (SELECT 1 FROM public.diseno_assignment a
                WHERE a.id::text = r.entitlement_ref
                  AND a.school_id = r.school_id
                  AND a.person_key = r.recipient_id
                  AND NOT a.is_active
                  AND a.end_reason = 'replaced') THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:former_a_cargo';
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
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Knows school_directivo (an active equipo directivo of the school), informe_person (an active person of the informe named by the reference, while it has a current version and the person may read it), fne_loader (an active admin, or an assigned consultor of the school), a_cargo (the person a cargo now of the diseño named by the reference), legado_reader (reads the legado of that diseño now), contraparte_assignment (the person a cargo or the contraparte of the assignment named by the reference: while it is active for a cp: occurrence, once ended for a cpend: occurrence), directivo_waiting (an active equipo directivo of the school, while the diseño named by the reference has a person a cargo and no contraparte resolves), promesa_contraparte (the contraparte of the promesa named by the reference, not a draft, not deleted), provider (named in the condición referenced, not removed, of open or agreed terms of a promesa that is not a draft), realizador (of the promesa referenced: the person a cargo now while open, the frozen realizador once final), audience (may read the promesa referenced now), reminder (a daily reminder row, sent only when every item it lists still holds: for reminder 11 the promesa still waits, in the same round, for this person in the part the item names; for reminders 12 and 18 the promesa is still «Prometida» or «En renegociación», the terms named by the item key are still its terms in force, the person is still its realizador or its valid contraparte as the item names, and for 12 the hito named by the key is still pendiente or devuelto; always they may read it now and its realizador has an active role; and only one per person per Chile day: refused when another reminder row of the person was already sent that Chile day, its email attempted or its bell created; then the Chile day is reserved in diseno_reminder_day: the first reminder row of the person that gets this far on a day, being the newest one still pending, takes the day, and from then on that row alone may be sent that day, by bell and by email, every other reminder row of the person answering lost:reminder for that day; the check of a reminder row takes a per-person transaction lock first, so two reminder rows of one person are checked one after the other), collaborator (an active collaborator of the diseño named by the reference; for a collab:<row id> occurrence that very row still active), former_collaborator (the person of the collaborator row named by the reference, once the person a cargo removed it), former_a_cargo (the person of the assignment named by the reference, once it ended replaced: event 22 to the earlier person a cargo) and comment_thread (reads now the thread of the comment named by the reference); an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. The readers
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

  -- What this caller may do now, by the state table: the acts of release 3
  -- and the open acts of release 4 (rows 12 to 17 and 26 to 28; rows 18 to
  -- 25 wait for the closing part). An act about one hito, avance or
  -- condición is listed once for each, with its key.
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.ord, x.act, x.cid), '[]'::jsonb)
    INTO v_puede
    FROM (
      SELECT 1 AS ord, t.act, NULL::text AS cid, jsonb_build_object('act', t.act) AS j
        FROM public.diseno_transition t
       WHERE v_is_rz AND t.from_state = p.state AND t.actor_kind = 'realizador'
         AND (t.release <= 3 OR (t.release = 4 AND t.row_no NOT BETWEEN 18 AND 25))
         AND t.act NOT IN ('declarar_hito', 'alerta_condicion')
         AND (t.act <> 'proponer' OR v_block IS NULL)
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
         AND (t.release <= 3 OR (t.release = 4 AND t.row_no NOT BETWEEN 18 AND 25))
         AND t.act NOT IN ('hito_satisfaccion', 'hito_devolver', 'responder_avance')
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
         AND (t.release <= 3 OR (t.release = 4 AND t.row_no NOT BETWEEN 18 AND 25))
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
    'caller', jsonb_build_object('is_realizador', v_is_rz, 'is_contraparte', v_is_cp, 'is_provider', v_is_pv));
END;
$$;

COMMENT ON FUNCTION public.diseno_promesa_view(uuid) IS
  'Diseño 2027: one promesa for its page, for a caller who may read it now (diseno_can_read_promesa_for); NULL for anybody else, a promesa that does not exist or is deleted, or a school that is off. Fields: promesa_id, diseno_id, school_id, year, subject_kind, subject_label (as stored), state, proposal_round, revision (send back as expected_revision with a save or an act), terms_id (send back with an act), practica_key, area, via_name, proceso_name, practica_name, nivel_partida, nivel_prometido, fecha, evidencia, dicha_ante_claustro, proposed_at, made_at, closed_at, realizador_name, contraparte_name, contraparte_accepted, necesita_contraparte, espera_realizador (guard 31), proponer_bloqueado (null, no_contraparte or choice_pending; for the person a cargo in borrador or devuelta), plazo_vencido, condiciones [{condicion_id, condicion_key, texto, provider_id (only for the person a cargo), provider_name, answer, answer_comment (only for the people who read the early history), answered_at, mine, alert_state (none, not_met or resolved), alert_comment and alert_at (of the latest alert), alert_answer_comment (of the latest answer to it)}], hitos [{hito_id, hito_key, nombre, mes_inicio, fecha_fin, evidencia, state, declared_at, declared_note, declared_links, people_named, reconocimiento, closed_at, returned_comment}], avances [{avance_id, hito_key, texto, links, author_name, created_at, answer_text, answered_by_name, answered_at}] (newest first), renegociacion (null, or in «En renegociación» {terms_id, terms_no, reason, nivel_prometido, fecha, evidencia, created_at, contraparte_accepted, condiciones [as above], hitos [as above]}), terminos_anteriores [{terms_id, terms_no, kind, status, nivel_prometido, fecha, evidencia, reason, decided_at}] (superseded, declined or abandoned terms), en_apoyo_de (null or {promesa_id, subject_kind, subject_label, realizador_name, via_name, practica_name, state}, only when the caller may read it), sostienen [{promesa_id, subject_kind, subject_label, realizador_name, practica_name, nivel_partida, nivel_prometido, state}] (only those the caller may read), historia [{acted_at, act, actor_name, actor_kind, from_state, to_state, proposal_round, comment}] (the audience: only rows from the making on), puede [{act}, {act, hito_key}, {act, avance_id} or {act, condicion_id}] (the acts this caller may do now: release 3, and rows 12 to 17 and 26 to 28 of release 4), caller {is_realizador, is_contraparte, is_provider}. No registro, level of a registro or score.';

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
         AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)) x
$$;

COMMENT ON FUNCTION public.diseno_esperan_respuesta() IS
  'Diseño 2027: «Esperan tu respuesta» for the caller, in switched-on schools, while both the caller and the realizador have an active role at the school: [{"promesa_id", "diseno_id", "subject_kind", "subject_label", "realizador_name", "practica_name", "as" (contraparte or provider), "condicion_id" and "condicion_texto" (provider only, else null), "since" (when the wait began), "proposal_round", "revision", "kind", "hito_key" (hito only, else null)}], oldest first. Kinds: propuesta (a promesa in «Propuesta» waiting for the caller as its contraparte, not yet accepted in this round, or as the provider of a pending condición, one entry per condición; since: when the round was proposed), renegociacion (an open renegotiation waiting for the caller as its contraparte, not yet accepted in this round, or as the provider of a pending condición of the new terms; since: when it was proposed), hito (a hito of the terms in force declared, waiting for the caller as the contraparte, one entry per hito; since: when it was declared), alerta (an open alert on a condición of the terms in force that names the caller; since: the latest alert). [] when nothing waits.';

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
                  AND public.diseno_has_school_tie_for(public.diseno_a_cargo_person(pr.diseno_id), pr.school_id)))
$$;

COMMENT ON FUNCTION public.diseno_esperan_any_for(uuid) IS
  'Diseño 2027, internal: whether «Esperan tu respuesta» holds anything for a given person, by the predicate of diseno_esperan_respuesta: a promesa in «Propuesta» waiting for them as its contraparte (not yet accepted in this round) or a pending condición of theirs; an open renegotiation waiting for them as its contraparte (not yet accepted in this round) or a pending condición of theirs in the new terms; a declared hito of the terms in force waiting for them as the contraparte; an open alert on a condición of the terms in force that names them; always in a switched-on school, while both they and the realizador are tied to the school. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_esperan_any_for(uuid) FROM PUBLIC, anon, authenticated, service_role;
