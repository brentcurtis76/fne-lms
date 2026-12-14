-- Diseño 2027, S57–58 and S64. The alert and its answers are history acts.
-- Show their text to the realizador (frozen at closing), stored contraparte
-- and the provider of THAT condition. Never infer this from being a provider
-- of some other condition, or from the right to see the early history.
--
-- As an invoker this reads only rows already visible to the caller. Inside
-- diseno_promesa_view the definer has already checked access to the promesa.
CREATE FUNCTION public.diseno_sees_alert_text(p_promesa_id uuid, p_condicion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.diseno_promesa p
      JOIN public.diseno_condicion c ON c.promesa_id = p.id
     WHERE p.id = p_promesa_id AND c.id = p_condicion_id
       AND (c.provider_id = auth.uid()
            OR p.contraparte_id = auth.uid()
            OR CASE WHEN p.final_realizador_key IS NOT NULL THEN p.final_realizador_id = auth.uid()
                    ELSE public.diseno_is_a_cargo(p.diseno_id) END))
$$;

REVOKE ALL ON FUNCTION public.diseno_sees_alert_text(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sees_alert_text(uuid, uuid) TO authenticated;

-- RLS can only withhold a whole raw row. The page reader below still shows
-- every public event and its time, without the text, to the wider audience.
CREATE POLICY diseno_alert_private ON public.diseno_promesa_act
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (act NOT IN ('alerta_condicion', 'responder_alerta')
         OR public.diseno_sees_alert_text(promesa_id, (detail ->> 'condicion_id')::uuid));

-- Reissue the reader from 20261214100100. Only the two condition projections,
-- the history comment projection and the current terms' reason change.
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
           'alert_comment', CASE WHEN al.comment IS NOT NULL AND public.diseno_sees_alert_text(p.id, c.id) THEN al.comment END,
           'alert_at', al.acted_at,
           'alert_answer_comment', CASE WHEN an.comment IS NOT NULL AND public.diseno_sees_alert_text(p.id, c.id) THEN an.comment END)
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
             'alert_comment', CASE WHEN al.comment IS NOT NULL AND public.diseno_sees_alert_text(p.id, c.id) THEN al.comment END,
             'alert_at', al.acted_at,
             'alert_answer_comment', CASE WHEN an.comment IS NOT NULL AND public.diseno_sees_alert_text(p.id, c.id) THEN an.comment END)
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
           'comment', CASE WHEN a.act NOT IN ('alerta_condicion', 'responder_alerta')
                                OR public.diseno_sees_alert_text(p.id, (a.detail ->> 'condicion_id')::uuid)
                           THEN a.comment END)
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
    'motivo_vigente', CASE WHEN v_terms.kind = 'renegotiation' AND v_terms.status = 'agreed' THEN v_terms.reason END,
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
  'Diseño 2027: motivo_vigente is the accepted renegotiation reason for terms in force, else null. In conditions and history only diseno_sees_alert_text readers receive alert and response comments. One promesa for its page, for a caller who may read it now (diseno_can_read_promesa_for); NULL for anybody else, a promesa that does not exist or is deleted, or a school that is off. Fields: promesa_id, diseno_id, school_id, year, subject_kind, subject_label (as stored), state, proposal_round, revision (send back as expected_revision with a save or an act), terms_id (send back with an act), practica_key, area, via_name, proceso_name, practica_name, nivel_partida, nivel_prometido, fecha, evidencia, dicha_ante_claustro, proposed_at, made_at, closed_at, realizador_name, contraparte_name, contraparte_accepted, necesita_contraparte, espera_realizador (guard 31), proponer_bloqueado (null, no_contraparte or choice_pending; for the person a cargo in borrador or devuelta), plazo_vencido, condiciones [{condicion_id, condicion_key, texto, provider_id (only for the person a cargo), provider_name, answer, answer_comment (only for the people who read the early history), answered_at, mine, alert_state (none, not_met or resolved), alert_comment and alert_at (of the latest alert), alert_answer_comment (of the latest answer to it)}], hitos [{hito_id, hito_key, nombre, mes_inicio, fecha_fin, evidencia, state, declared_at, declared_note, declared_links, people_named, reconocimiento, closed_at, returned_comment}], avances [{avance_id, hito_key, texto, links, author_name, created_at, answer_text, answered_by_name, answered_at}] (newest first), renegociacion (null, or in «En renegociación» {terms_id, terms_no, reason, nivel_prometido, fecha, evidencia, created_at, contraparte_accepted, condiciones [as above], hitos [as above]}), terminos_anteriores [{terms_id, terms_no, kind, status, nivel_prometido, fecha, evidencia, reason, decided_at}] (superseded, declined or abandoned terms), en_apoyo_de (null or {promesa_id, subject_kind, subject_label, realizador_name, via_name, practica_name, state}, only when the caller may read it), sostienen [{promesa_id, subject_kind, subject_label, realizador_name, practica_name, nivel_partida, nivel_prometido, state}] (only those the caller may read), historia [{acted_at, act, actor_name, actor_kind, from_state, to_state, proposal_round, comment}] (the audience: only rows from the making on), puede [{act}, {act, hito_key}, {act, avance_id} or {act, condicion_id}] (the acts this caller may do now, rows 1 to 28 of the state table: declarar_cumplimiento only when no hito of the terms in force is open, abrir_reclamo from prometida or en_renegociacion only once the agreed date has passed, proponer_reparacion only with no reparación pending, aceptar_reparacion and devolver_reparacion only with one pending, nueva_promesa only while no open promesa holds the práctica), caller {is_realizador, is_contraparte, is_provider}, cierre (null or {nivel_alcanzado, evidence_links, material_legado, que_funciono, que_no_funciono, que_recomiendo, declared_at, satisfaccion_at, reconocimiento, revoke_reason}), reclamo (null, or for those diseno_sees_reclamo_for lets read it {texto, opened_by_name, opened_at, reparaciones [{reparacion_id, round_no, texto, nueva_promesa_follows, proposed_at, decision, decision_comment, decided_at}]}), reconocimientos [{reconocimiento_id, hito_key, author_name, texto, created_at, mine}] (oldest first), puede_reconocer {promesa (boolean), hito_keys [uuid]} (diseno_can_recognise_for), nace_de (null or {promesa_id, practica_name, state}, only when the caller may read it), registro_posterior (null or {nivel, registered_month}, diseno_registro_posterior_for: legado readers only). No registro or score but registro_posterior''s level.';

REVOKE ALL ON FUNCTION public.diseno_promesa_view(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_promesa_view(uuid) TO authenticated;
