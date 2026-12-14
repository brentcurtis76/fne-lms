-- =============================================================================
-- 203-diseno-realising.sql — Diseño 2027, release 4, part 1: migration
-- 20261214100000_diseno_realising.sql.
--
--   0. catalog: diseno_avance (row security, rules, grants, references, the
--      identity guard), who may execute each new or replaced function, the
--      fixed search paths, the state table unchanged
--   1. avances (row 26) and their answer (row 27): event 14 to the
--      contraparte and the collaborators; who reads an avance (DD 8.2)
--   2. hitos (rows 26 and 27): declared, returned, declared again, closed;
--      event 13 to the right people each time; «Esperan tu respuesta»
--   3. alerts on a condición (rows 26 and 28): event 15; the answer; the
--      page; dicha ante el claustro
--   4. rows 26 to 28 from «En renegociación»; renegotiation (rows 12 to 17):
--      events 16 and 7, A7a, the hito rule of the data design, past terms
--   5. disallowed states and wrong people
--   6. reminders 12 and 18: when they are due; the check; one daily row with
--      reminder 11
--   7. row 29: the change of the person a cargo, both settings; event 22;
--      former_a_cargo
--   8. a switched-off school gets nothing from any new function
--   9. deleting people, a course, a community and the schools succeeds
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(147);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE TEMP TABLE k (name text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON k TO anon, authenticated, service_role;
CREATE TEMP TABLE mark (name text PRIMARY KEY, n bigint) ON COMMIT DROP;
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
CREATE OR REPLACE FUNCTION pg_temp.keys(j jsonb) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM jsonb_object_keys(j) AS x ORDER BY x COLLATE "C");
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.sorted(a text[]) RETURNS text[] AS $$
  SELECT ARRAY(SELECT x FROM unnest(a) AS x ORDER BY x COLLATE "C");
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
-- The page of a promesa and «Esperan tu respuesta», as a person reads them.
CREATE OR REPLACE FUNCTION pg_temp.view_as(who text, pk text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_promesa_view(pg_temp.k(pk));
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.esp_as(who text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_esperan_respuesta();
  PERFORM pg_temp.reset_auth();
  RETURN v;
END;
$$ LANGUAGE plpgsql;
-- «Esperan tu respuesta» of a person for one promesa: '<kind>:<as>' sorted.
CREATE OR REPLACE FUNCTION pg_temp.esp(who text, pk text) RETURNS text AS $$
  SELECT COALESCE(string_agg((x ->> 'kind') || ':' || (x ->> 'as'), ',' ORDER BY (x ->> 'kind') || ':' || (x ->> 'as')), '')
    FROM jsonb_array_elements(pg_temp.esp_as(who)) x
   WHERE x ->> 'promesa_id' = pg_temp.k(pk)::text;
$$ LANGUAGE sql;
-- The revision the page shows now, added to a payload that names none.
CREATE OR REPLACE FUNCTION pg_temp.with_rev(pk text, j jsonb) RETURNS jsonb AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'object' AND NOT (j ? 'expected_revision')
                   AND EXISTS (SELECT 1 FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk))
              THEN j || jsonb_build_object('expected_revision',
                                           (SELECT p.revision FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk)))
              ELSE j END;
$$ LANGUAGE sql;
-- An act with the expectations the page would send now: 'state=<state>' or
-- '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.act(who text, pk text, a text, pl jsonb DEFAULT '{}'::jsonb) RETURNS text AS $$
DECLARE
  r jsonb;
  s record;
  v jsonb;
BEGIN
  SELECT p.state, p.proposal_round,
         CASE WHEN p.state = 'en_renegociacion'
              THEN (SELECT t.id FROM public.diseno_promesa_terms t
                     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
                     ORDER BY t.terms_no DESC LIMIT 1)
              ELSE p.current_terms_id END AS tid
    INTO s
    FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  pl := pg_temp.with_rev(pk, pl);
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_act(pg_temp.k(pk), a, s.state, s.proposal_round, s.tid, pl);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'state=' || (v ->> 'state');
END;
$$ LANGUAGE plpgsql;
-- The recipients (scenario names) of the ledger rows of one event and
-- occurrence (or occurrence pattern).
CREATE OR REPLACE FUNCTION pg_temp.told(t text, occ text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                WHERE n.event_type = t AND n.occurrence LIKE occ ORDER BY i.p COLLATE "C");
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nrow(t text, who text, occ text) RETURNS public.diseno_notice AS $$
  SELECT n FROM public.diseno_notice n
   WHERE n.event_type = t AND n.recipient_id = pg_temp.uid(who) AND n.occurrence LIKE occ
   ORDER BY n.created_at DESC, n.id LIMIT 1;
$$ LANGUAGE sql;
-- The rows an act adds: history rows, ledger rows and avances only (not a
-- change to the promesa, its terms, condiciones or hitos).
CREATE OR REPLACE FUNCTION pg_temp.written() RETURNS bigint AS $$
  SELECT (SELECT count(*) FROM public.diseno_promesa_act) + (SELECT count(*) FROM public.diseno_notice)
       + (SELECT count(*) FROM public.diseno_avance);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.setmark(nm text) RETURNS void AS $$
  INSERT INTO mark VALUES (nm, pg_temp.written()) ON CONFLICT (name) DO UPDATE SET n = EXCLUDED.n;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.since(nm text) RETURNS bigint AS $$
  SELECT pg_temp.written() - (SELECT n FROM mark WHERE name = nm);
$$ LANGUAGE sql;
-- The rows a person reads of the avances of a promesa.
CREATE OR REPLACE FUNCTION pg_temp.n_av(who text, pk text) RETURNS text AS $$
  SELECT pg_temp.q(who, format('SELECT count(*)::text FROM public.diseno_avance WHERE promesa_id = %L', pg_temp.k(pk)));
$$ LANGUAGE sql;
-- Ids within a promesa: a condición of a provider (terms in force, or the
-- open renegotiation's), the open renegotiation's terms, the terms in force.
CREATE OR REPLACE FUNCTION pg_temp.cid(pk text, who text) RETURNS uuid AS $$
  SELECT c.id FROM public.diseno_condicion c JOIN public.diseno_promesa p ON p.current_terms_id = c.terms_id
   WHERE p.id = pg_temp.k(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.open_t(pk text) RETURNS uuid AS $$
  SELECT t.id FROM public.diseno_promesa_terms t
   WHERE t.promesa_id = pg_temp.k(pk) AND t.status IN ('editing', 'proposed');
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.rcid(pk text, who text) RETURNS uuid AS $$
  SELECT c.id FROM public.diseno_condicion c
   WHERE c.terms_id = pg_temp.open_t(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.cur_t(pk text) RETURNS uuid AS $$
  SELECT p.current_terms_id FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
$$ LANGUAGE sql;
-- A renegotiation payload: the terms in force (or the ones given), as the
-- page sends them.
CREATE OR REPLACE FUNCTION pg_temp.cur_hitos(pk text) RETURNS jsonb AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('hito_key', h.hito_key, 'nombre', h.nombre,
                                               'mes_inicio', to_char(h.mes_inicio, 'YYYY-MM'),
                                               'fecha_fin', h.fecha_fin::text, 'evidencia', h.evidencia)
                            ORDER BY h.fecha_fin, h.hito_key), '[]'::jsonb)
    FROM public.diseno_hito h
   WHERE h.terms_id = pg_temp.cur_t(pk) AND h.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.cur_conds(pk text) RETURNS jsonb AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('condicion_key', c.condicion_key, 'texto', c.texto,
                                               'provider_id', c.provider_id)
                            ORDER BY c.created_at, c.id), '[]'::jsonb)
    FROM public.diseno_condicion c
   WHERE c.terms_id = pg_temp.cur_t(pk) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.reneg(conds jsonb, hitos jsonb) RETURNS jsonb AS $$
  SELECT jsonb_build_object('reason', 'Cambió el calendario del colegio', 'nivel_prometido', 3,
                            'fecha', '2027-12-10', 'evidencia', 'Las rúbricas aplicadas y lo que dicen los estudiantes',
                            'condiciones', conds, 'hitos', hitos);
$$ LANGUAGE sql;
-- A promesa written directly as the owner, in a state: its terms 1 (agreed
-- from «Prometida» on, proposed in «Propuesta», editing in «Borrador»), a
-- condición per provider («Cuenta conmigo» once made, pending before) and
-- the hitos given as [{key, nombre, mes, fin, state}].
CREATE OR REPLACE FUNCTION pg_temp.mk(pk text, dk text, st text, cp text, pkey text, fecha date,
                                      provs text[], hitos jsonb) RETURNS void AS $$
DECLARE
  d     public.diseno%ROWTYPE;
  v_p   uuid := gen_random_uuid();
  v_t   uuid := gen_random_uuid();
  made  boolean := st IN ('prometida', 'en_renegociacion', 'cumplimiento_declarado', 'en_reclamo');
  w     text;
  h     jsonb;
BEGIN
  SELECT * INTO d FROM public.diseno WHERE id = pg_temp.k(dk);
  INSERT INTO public.diseno_promesa
    (id, diseno_id, school_id, year, state, practica_key, area, via_name, practica_name, nivel_partida,
     contraparte_id, contraparte_name, proposal_round, contraparte_accepted_round, proposed_at, made_at,
     created_by_name)
  VALUES
    (v_p, d.id, d.school_id, d.year, st, pkey, 'evaluacion', 'Evaluación', 'Práctica ' || pk, 1,
     pg_temp.uid(cp), (SELECT pf.name FROM public.profiles pf WHERE pf.id = pg_temp.uid(cp)),
     CASE WHEN st = 'borrador' THEN 0 ELSE 1 END, CASE WHEN made THEN 1 END,
     CASE WHEN st <> 'borrador' THEN now() END, CASE WHEN made THEN now() END, 'Persona de prueba');
  INSERT INTO public.diseno_promesa_terms
    (id, promesa_id, school_id, year, terms_no, kind, nivel_prometido, fecha, evidencia, status, decided_at)
  VALUES
    (v_t, v_p, d.school_id, d.year, 1, 'original', 3, fecha, 'Las rúbricas aplicadas',
     CASE WHEN made THEN 'agreed' WHEN st = 'propuesta' THEN 'proposed' ELSE 'editing' END,
     CASE WHEN made THEN now() END);
  UPDATE public.diseno_promesa SET current_terms_id = v_t WHERE id = v_p;
  FOREACH w IN ARRAY provs LOOP
    INSERT INTO public.diseno_condicion
      (terms_id, promesa_id, school_id, year, texto, provider_id, provider_key, provider_name,
       answer, answered_at, answered_round, agreed_texto, agreed_provider_key)
    VALUES
      (v_t, v_p, d.school_id, d.year, 'Apoyo de ' || w, pg_temp.uid(w), pg_temp.uid(w),
       (SELECT pf.name FROM public.profiles pf WHERE pf.id = pg_temp.uid(w)),
       CASE WHEN made THEN 'cuenta_conmigo' ELSE 'pending' END, CASE WHEN made THEN now() END,
       CASE WHEN made THEN 1 END, CASE WHEN made THEN 'Apoyo de ' || w END,
       CASE WHEN made THEN pg_temp.uid(w) END);
  END LOOP;
  FOR h IN SELECT x.value FROM jsonb_array_elements(hitos) AS x(value) LOOP
    INSERT INTO public.diseno_hito
      (terms_id, promesa_id, school_id, year, hito_key, nombre, mes_inicio, fecha_fin, evidencia, state)
    VALUES
      (v_t, v_p, d.school_id, d.year, pg_temp.k(h ->> 'key'), h ->> 'nombre', (h ->> 'mes')::date,
       (h ->> 'fin')::date, 'Trabajos revisados', COALESCE(h ->> 'state', 'pendiente'));
  END LOOP;
  INSERT INTO k VALUES (pk, v_p), (pk || '_t1', v_t);
END;
$$ LANGUAGE plpgsql;

-- A database made from structure alone has none of the rows a migration wrote. This file reads the settings at
-- their built defaults (20261211100000), changing cargo_change_passes_promesas for a check, and the state table
-- diseno_transition (20261213100200), through the promesa functions and in its checks, so it writes those rows as
-- the migrations do, each only when it is missing. On a database built from the migrations the rows are there and
-- these statements write nothing.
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

-- ---------------------------------------------------------------------------
-- 0. Catalog (22)
-- ---------------------------------------------------------------------------
SELECT tests.rls_enabled('public', 'diseno_avance');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s:%s', p.polname, p.polcmd, p.polpermissive, p.polroles::regrole[]::text)
                         FROM pg_policy p WHERE p.polrelid = 'public.diseno_avance'::regclass)),
  pg_temp.sorted(ARRAY['diseno_avance_read:r:t:{authenticated}', 'forced_password_change_guard:*:f:{authenticated}']),
  'diseno_avance: one SELECT rule for authenticated and the forced-password-change guard');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                     a.privilege_type)
                         FROM pg_class c, aclexplode(c.relacl) a
                        WHERE c.oid = 'public.diseno_avance'::regclass
                          AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))),
  ARRAY['authenticated:SELECT'],
  'diseno_avance: SELECT to authenticated, nothing else to any API role');
SELECT ok(NOT EXISTS (SELECT 1 FROM unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
                       WHERE has_table_privilege('authenticated', 'public.diseno_avance', op))
          AND NOT has_table_privilege('anon', 'public.diseno_avance', 'SELECT')
          AND NOT has_table_privilege('service_role', 'public.diseno_avance', 'SELECT'),
  'no browser role writes an avance; anon and service_role do not read one');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s>%s:%s', a.attname, c.confrelid::regclass, c.confdeltype)
                         FROM pg_constraint c
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                        WHERE c.conrelid = 'public.diseno_avance'::regclass AND c.contype = 'f')),
  pg_temp.sorted(ARRAY['answered_by>profiles:n', 'author_id>profiles:n', 'promesa_id>diseno_promesa:c',
                       'school_id>schools:c']),
  'diseno_avance: the school and the promesa CASCADE; the people SET NULL');
SELECT is(
  ARRAY(SELECT t.tgname::text FROM pg_trigger t WHERE t.tgrelid = 'public.diseno_avance'::regclass AND NOT t.tgisinternal),
  ARRAY['diseno_avance_identity'],
  'diseno_avance: the identity guard');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean, secdef boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_sees_alert_text(uuid, uuid)',                                       true,  false, false),
  ('public.diseno_return_to_panel(uuid)',                                              true,  false, true),
  ('public.diseno_links_valid(jsonb, boolean)',                                         false, false, false),
  ('public.diseno_renegotiation_agree(uuid, uuid)',                                     false, false, true),
  ('public.diseno_on_cargo_change(integer, smallint, uuid, text)',                      false, false, true),
  ('public.diseno_reminder12_18_due(date)',                                             false, false, true),
  ('public.diseno_reminder_due(date)',                                                  false, false, true),
  ('public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb)',     false, false, true),
  ('public.diseno_notice_check(uuid)',                                                  false, false, true),
  ('public.diseno_on_ground_change(integer, smallint, uuid, text, text)',               false, false, true),
  ('public.diseno_esperan_any_for(uuid)',                                               false, false, true),
  ('public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb)',                 true,  false, true),
  ('public.diseno_promesa_view(uuid)',                                                  true,  false, true),
  ('public.diseno_esperan_respuesta()',                                                 true,  false, true),
  ('public.diseno_sweep(integer)',                                                      false, true,  true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND has_function_privilege('service_role', f.sig, 'EXECUTE') = f.svc_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure) = f.secdef
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER=%s, search path pinned, EXECUTE authenticated=%s service_role=%s and nobody else',
         f.sig, f.secdef, f.auth_x, f.svc_x))
FROM fn f ORDER BY f.sig;
SELECT is(
  ARRAY(SELECT format('%s:%s', release, count(*)) FROM public.diseno_transition GROUP BY release ORDER BY release),
  ARRAY['3:20', '4:38'],
  'the seeded state table is not changed: 20 rows of release 3, 38 of release 4');

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (920301) on, school B (920302) off,
-- school C (920303) on, for the daily reminder row.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27r_' || p, 'd27r-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'tomas', 'lucia', 'raul', 'bruno', 'carla', 'diego', 'irene',
                  'elena', 'hugo', 'hana', 'olga', 'luis', 'nina']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('tomas', 'Tomás Vera'),
  ('lucia', 'Lucía Mena'), ('raul', 'Raúl Pinto'), ('bruno', 'Bruno Lagos'), ('carla', 'Carla Núñez'),
  ('diego', 'Diego Lara'), ('irene', 'Irene Soto'), ('elena', 'Elena Paz'), ('hugo', 'Hugo Sáez'),
  ('hana', 'Hana Ríos'), ('olga', 'Olga Ruiz'), ('luis', 'Luis Mora'), ('nina', 'Nina Castro')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (920301, 'D27R Colegio Los Aromos (pgTAP 203)'),
  (920302, 'D27R Escuela El Maitén (pgTAP 203)'),
  (920303, 'D27R Liceo Las Brisas (pgTAP 203)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (920301, true), (920302, false), (920303, true);
-- C1: Marta, Tomás, Raúl, Bruno, Carla, led by Lucía. C2: Diego, no leader.
-- Irene and Elena have no community. C3 (school C): Olga, Luis, led by Nina.
INSERT INTO public.growth_communities (id, school_id, name) VALUES
  ('20300000-0000-4000-8000-0000000000c1', 920301, 'D27R Comunidad Uno (pgTAP 203)'),
  ('20300000-0000-4000-8000-0000000000c2', 920301, 'D27R Comunidad Dos (pgTAP 203)'),
  ('20300000-0000-4000-8000-0000000000c3', 920303, 'D27R Comunidad Tres (pgTAP 203)');
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, c::uuid, true FROM (VALUES
  ('ana',   'equipo_directivo', 920301, NULL),
  ('pablo', 'equipo_directivo', 920301, NULL),
  ('marta', 'docente',          920301, '20300000-0000-4000-8000-0000000000c1'),
  ('tomas', 'docente',          920301, '20300000-0000-4000-8000-0000000000c1'),
  ('lucia', 'lider_comunidad',  920301, '20300000-0000-4000-8000-0000000000c1'),
  ('raul',  'docente',          920301, '20300000-0000-4000-8000-0000000000c1'),
  ('bruno', 'docente',          920301, '20300000-0000-4000-8000-0000000000c1'),
  ('carla', 'docente',          920301, '20300000-0000-4000-8000-0000000000c1'),
  ('diego', 'docente',          920301, '20300000-0000-4000-8000-0000000000c2'),
  ('irene', 'docente',          920301, NULL),
  ('elena', 'docente',          920301, NULL),
  ('hugo',  'docente',          920302, NULL),
  ('hana',  'docente',          920302, NULL),
  ('olga',  'docente',          920303, '20300000-0000-4000-8000-0000000000c3'),
  ('luis',  'docente',          920303, '20300000-0000-4000-8000-0000000000c3'),
  ('nina',  'lider_comunidad',  920303, '20300000-0000-4000-8000-0000000000c3')) v(p, r, s, c);

INSERT INTO k VALUES
  ('C1', '20300000-0000-4000-8000-0000000000c1'), ('C2', '20300000-0000-4000-8000-0000000000c2'),
  ('SYA', '20300000-0000-4000-8000-0000000270a0'), ('SYB', '20300000-0000-4000-8000-0000000270b0'),
  ('SYC', '20300000-0000-4000-8000-0000000270c0'),
  ('5A', '20300000-0000-4000-8000-0000000275a0'), ('1C', '20300000-0000-4000-8000-0000000271c0'),
  ('B5', '20300000-0000-4000-8000-0000000275f0'), ('S5', '20300000-0000-4000-8000-0000000273a0'),
  ('S1', '20300000-0000-4000-8000-0000000273c0'),
  ('d5', '20300000-0000-4000-8000-000000000d05'), ('d1C', '20300000-0000-4000-8000-000000000d01'),
  ('dB', '20300000-0000-4000-8000-000000000db5'), ('dS5', '20300000-0000-4000-8000-000000000d35'),
  ('dS1', '20300000-0000-4000-8000-000000000d31'),
  ('CTX', '20300000-0000-4000-8000-0000000000a0'), ('ST5', '20300000-0000-4000-8000-0000000005a0'),
  ('H1', '20300000-0000-4000-8000-0000000000e1'), ('H2', '20300000-0000-4000-8000-0000000000e2'),
  ('H3', '20300000-0000-4000-8000-0000000000e3'), ('H4', '20300000-0000-4000-8000-0000000000e4'),
  ('HA', '20300000-0000-4000-8000-0000000000ea'), ('HB', '20300000-0000-4000-8000-0000000000eb'),
  ('HM', '20300000-0000-4000-8000-0000000000ec');
-- School C's year: the year of the date twenty days from today (Chile), so
-- that its promesa's date is 8 to 30 days away whenever the test runs.
CREATE TEMP TABLE yc ON COMMIT DROP AS
  SELECT GREATEST(2027, EXTRACT(year FROM (now() AT TIME ZONE 'America/Santiago')::date + 20))::smallint AS y,
         (now() AT TIME ZONE 'America/Santiago')::date + 20 AS f;

INSERT INTO public.ab_grades (id, name, sort_order) VALUES (920390, 'Grade 203 quinto', 920390);
-- Today's 5 BASICO A of school A, so that deleting a course can be tried.
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, implementation_year_2026, period_system)
VALUES (pg_temp.k('CTX'), 920301, 300, ARRAY['5_basico'], '{"5_basico": 1}', 2, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  (pg_temp.k('ST5'), 920301, pg_temp.k('CTX'), '5_basico', 920390, '5 BASICO A');

INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  (pg_temp.k('SYA'), 920301, 2027, 300, ARRAY['1_basico', '5_basico'], '{"1_basico": 1, "5_basico": 1}', 'semestral', 3,
   true, 'confirmed', '{}', now()),
  (pg_temp.k('SYB'), 920302, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2, true, 'confirmed', '{}', now()),
  (pg_temp.k('SYC'), 920303, (SELECT y FROM yc), 200, ARRAY['1_basico', '5_basico'], '{"1_basico": 1, "5_basico": 1}',
   'semestral', 3, true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition, legacy_course_key,
   legacy_course_id, legacy_label)
VALUES
  (pg_temp.k('5A'), pg_temp.k('SYA'), 920301, 2027, '5_basico', '5 BASICO A', 920390, 'continues', pg_temp.k('ST5'),
   pg_temp.k('ST5'), '5 BASICO A'),
  (pg_temp.k('1C'), pg_temp.k('SYA'), 920301, 2027, '1_basico', '1 BASICO C', 920390, 'opens', NULL, NULL, NULL),
  (pg_temp.k('B5'), pg_temp.k('SYB'), 920302, 2027, '5_basico', '5 BASICO A', 920390, 'opens', NULL, NULL, NULL),
  (pg_temp.k('S5'), pg_temp.k('SYC'), 920303, (SELECT y FROM yc), '5_basico', '5 BASICO A', 920390, 'opens', NULL, NULL, NULL),
  (pg_temp.k('S1'), pg_temp.k('SYC'), 920303, (SELECT y FROM yc), '1_basico', '1 BASICO C', 920390, 'opens', NULL, NULL, NULL);
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT pg_temp.k(sy), s, yr, pg_temp.k(cy), NULL, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('SYA', 920301, 2027::smallint, '5A', 'marta', 'Marta Ríos'),
  ('SYA', 920301, 2027::smallint, '1C', 'diego', 'Diego Lara'),
  ('SYB', 920302, 2027::smallint, 'B5', 'hugo', 'Hugo Sáez'),
  ('SYC', 920303, (SELECT y FROM yc), 'S5', 'olga', 'Olga Ruiz'),
  ('SYC', 920303, (SELECT y FROM yc), 'S1', 'luis', 'Luis Mora')) v(sy, s, yr, cy, p, n);
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  (pg_temp.k('d5'),  920301, 2027, 'course', pg_temp.k('5A'), NULL, '5 BASICO A', 'job'),
  (pg_temp.k('d1C'), 920301, 2027, 'course', pg_temp.k('1C'), NULL, '1 BASICO C', 'job'),
  (pg_temp.k('dB'),  920302, 2027, 'course', pg_temp.k('B5'), NULL, '5 BASICO A', 'job'),
  (pg_temp.k('dS5'), 920303, (SELECT y FROM yc), 'course', pg_temp.k('S5'), NULL, '5 BASICO A', 'job'),
  (pg_temp.k('dS1'), 920303, (SELECT y FROM yc), 'course', pg_temp.k('S1'), NULL, '1 BASICO C', 'job');
-- Irene collaborates on Marta's diseño.
INSERT INTO public.diseno_collaborator (diseno_id, school_id, year, person_id, person_name, added_by, added_by_name)
VALUES (pg_temp.k('d5'), 920301, 2027, pg_temp.uid('irene'), 'Irene Soto', pg_temp.uid('marta'), 'Marta Ríos');

-- The promesas. Marta (5 BASICO A, Lucía contraparte): M1 and M2 made, R1
-- made (for the reminders), PP proposed. Diego (1 BASICO C, Pablo
-- contraparte): Q1 made, Q2 a draft, Q3 in renegotiation, Q4 declared
-- fulfilled. Hugo (school B, off): MB made. Olga and Luis (school C): PS made
-- (its date 20 days away), PD proposed five days ago, Olga named in it.
SELECT pg_temp.mk('M1', 'd5', 'prometida', 'lucia', 'evaluacion:m1', '2027-11-30', ARRAY['raul', 'bruno'],
  '[{"key": "H1", "nombre": "Primera aplicación", "mes": "2027-04-01", "fin": "2027-05-31"},
    {"key": "H2", "nombre": "Segunda aplicación", "mes": "2027-08-01", "fin": "2027-09-30"}]'::jsonb);
SELECT pg_temp.mk('M2', 'd5', 'prometida', 'lucia', 'evaluacion:m2', '2027-11-30', ARRAY['raul'],
  '[{"key": "H3", "nombre": "Revisión de rúbricas", "mes": "2027-04-01", "fin": "2027-05-31"},
    {"key": "H4", "nombre": "Muestra de trabajos", "mes": "2027-06-01", "fin": "2027-07-31"}]'::jsonb);
SELECT pg_temp.mk('R1', 'd5', 'prometida', 'lucia', 'evaluacion:r1', '2027-11-30', ARRAY[]::text[],
  '[{"key": "HA", "nombre": "Pauta común", "mes": "2027-05-01", "fin": "2027-05-31"},
    {"key": "HB", "nombre": "Pauta cerrada", "mes": "2027-05-01", "fin": "2027-05-31", "state": "cerrado"}]'::jsonb);
SELECT pg_temp.mk('PP', 'd5', 'propuesta', 'lucia', 'evaluacion:pp', '2027-11-30', ARRAY['raul'],
  '[{"key": "HM", "nombre": "Hito propuesto", "mes": "2027-05-01", "fin": "2027-05-31"}]'::jsonb);
SELECT pg_temp.mk('Q1', 'd1C', 'prometida', 'pablo', 'evaluacion:q1', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('Q2', 'd1C', 'borrador', NULL, 'evaluacion:q2', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('Q3', 'd1C', 'en_renegociacion', 'pablo', 'evaluacion:q3', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('Q4', 'd1C', 'cumplimiento_declarado', 'pablo', 'evaluacion:q4', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('MB', 'dB', 'prometida', 'hana', 'evaluacion:mb', '2027-11-30', ARRAY[]::text[],
  '[{"key": "H1", "nombre": "Hito de la escuela", "mes": "2027-05-01", "fin": "2027-05-31"}]'::jsonb);
SELECT pg_temp.mk('PS', 'dS5', 'prometida', 'nina', 'evaluacion:ps', (SELECT f FROM yc), ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('PD', 'dS1', 'propuesta', 'nina', 'evaluacion:pd', (SELECT f FROM yc), ARRAY['olga'], '[]'::jsonb);
UPDATE public.diseno_promesa SET proposed_at = now() - interval '5 days 2 hours' WHERE id = pg_temp.k('PD');
-- Q3's open renegotiation.
INSERT INTO public.diseno_promesa_terms (promesa_id, school_id, year, terms_no, kind, nivel_prometido, fecha, evidencia,
                                         reason, status)
VALUES (pg_temp.k('Q3'), 920301, 2027, 2, 'renegotiation', 3, '2027-12-10', 'Las rúbricas', 'Otro calendario', 'proposed');
UPDATE public.diseno_promesa SET proposal_round = 2, contraparte_accepted_round = NULL WHERE id = pg_temp.k('Q3');
INSERT INTO mark VALUES ('rev_M1', (SELECT revision FROM public.diseno_promesa WHERE id = pg_temp.k('M1')));

-- ---------------------------------------------------------------------------
-- 1. Avances and their answer (rows 26 and 27); who reads an avance (12)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'M1', 'avance', jsonb_build_object(
            'texto', 'Aplicamos la primera rúbrica en dos asignaturas',
            'links', jsonb_build_array(jsonb_build_object('url', 'https://example.test/pauta', 'label', 'Pauta')),
            'hito_key', pg_temp.k('H1'))),
  'state=prometida', 'row 26: Marta writes an avance about a hito; the promesa stays «Prometida»');
INSERT INTO k SELECT 'AV1', id FROM public.diseno_avance WHERE promesa_id = pg_temp.k('M1');
SELECT ok((SELECT a.texto = 'Aplicamos la primera rúbrica en dos asignaturas' AND a.hito_key = pg_temp.k('H1')
                  AND a.author_id = pg_temp.uid('marta') AND a.author_name = 'Marta Ríos'
                  AND a.links = '[{"url": "https://example.test/pauta", "label": "Pauta"}]'::jsonb
                  AND a.answer_text IS NULL AND a.school_id = 920301 AND a.year = 2027
             FROM public.diseno_avance a WHERE a.id = pg_temp.k('AV1'))
          AND (SELECT count(*) = 1 FROM public.diseno_promesa_act h
                WHERE h.promesa_id = pg_temp.k('M1') AND h.act = 'avance' AND h.actor_kind = 'realizador'
                  AND h.from_state = 'prometida' AND h.to_state = 'prometida' AND h.comment IS NULL
                  AND h.detail ->> 'avance_id' = pg_temp.k('AV1')::text)
          AND (SELECT p.revision FROM public.diseno_promesa p WHERE p.id = pg_temp.k('M1'))
              = (SELECT n FROM mark WHERE name = 'rev_M1') + 1,
  '... one avance row, one history row (no text in it), the revision raised by exactly 1');
SELECT is(pg_temp.told('diseno_avance', 'avance:' || pg_temp.k('AV1')::text), ARRAY['irene', 'lucia'],
  'event 14: the contraparte and the collaborator, once each; never the actor');
SELECT is((SELECT string_agg(i.p || '=' || n.channel || '/' || n.entitlement || '/' || (n.payload ->> 'to'), ',' ORDER BY i.p)
             FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
            WHERE n.event_type = 'diseno_avance' AND n.occurrence = 'avance:' || pg_temp.k('AV1')::text),
  'irene=notice/collaborator/collaborator,lucia=notice/promesa_contraparte/contraparte',
  '... by notice: the contraparte as promesa_contraparte, the collaborator as collaborator');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                       WHERE n.event_type = 'diseno_avance'
                         AND (n.payload::text LIKE '%primera rúbrica%' OR n.payload ? 'texto' OR n.payload ? 'nivel_prometido')),
  '... no text of the avance and no level in the notice');
SELECT is(ARRAY[pg_temp.n_av('marta', 'M1'), pg_temp.n_av('lucia', 'M1'), pg_temp.n_av('raul', 'M1'),
                pg_temp.n_av('carla', 'M1'), pg_temp.n_av('irene', 'M1'), pg_temp.n_av('tomas', 'M1')],
  ARRAY['1', '1', '1', '1', '1', '1'],
  'DD 8.2: the person a cargo, the contraparte, a provider, the audience and the collaborator read the avance');
SELECT is(ARRAY[pg_temp.n_av('diego', 'M1'), pg_temp.n_av('elena', 'M1'), pg_temp.n_av('hugo', 'M1'),
                pg_temp.n_av('olga', 'M1')],
  ARRAY['0', '0', '0', '0'],
  '... nobody outside the readers of the promesa reads it (another community, no community, other schools)');
SELECT is((pg_temp.view_as('lucia', 'M1') -> 'avances' -> 0 ->> 'texto'), 'Aplicamos la primera rúbrica en dos asignaturas',
  'the page shows the avance to the contraparte');
SELECT ok(pg_temp.view_as('lucia', 'M1') -> 'puede' @> jsonb_build_array(
            jsonb_build_object('act', 'responder_avance', 'avance_id', pg_temp.k('AV1'))),
  '... and offers her to answer it');
SELECT pg_temp.setmark('ans');
SELECT is(pg_temp.act('lucia', 'M1', 'responder_avance',
                      jsonb_build_object('avance_id', pg_temp.k('AV1'), 'comment', 'Muy bien, sigamos')),
  'state=prometida', 'row 27: Lucía answers the avance');
SELECT ok((SELECT a.answer_text = 'Muy bien, sigamos' AND a.answered_by = pg_temp.uid('lucia')
                  AND a.answered_by_name = 'Lucía Mena' AND a.answered_at IS NOT NULL
             FROM public.diseno_avance a WHERE a.id = pg_temp.k('AV1'))
          AND pg_temp.since('ans') = 1,
  '... the answer is kept with her name; one history row, no notice');
SELECT is(ARRAY[pg_temp.act('lucia', 'M1', 'responder_avance', jsonb_build_object('avance_id', pg_temp.k('AV1'), 'comment', 'Otra')),
                pg_temp.act('marta', 'M1', 'responder_avance', jsonb_build_object('avance_id', pg_temp.k('AV1'), 'comment', 'Yo')),
                pg_temp.act('lucia', 'M1', 'responder_avance', jsonb_build_object('avance_id', gen_random_uuid(), 'comment', 'x')),
                pg_temp.act('marta', 'M1', 'avance', '{"texto": "  "}'::jsonb),
                pg_temp.act('marta', 'M1', 'avance', '{"texto": "Algo", "links": [{"url": "http://example.test"}]}'::jsonb),
                pg_temp.act('marta', 'M1', 'avance', jsonb_build_object('texto', 'Algo', 'hito_key', gen_random_uuid())),
                pg_temp.act('lucia', 'M1', 'avance', '{"texto": "Algo"}'::jsonb)],
  ARRAY['55000:already_answered', '55000:invalid_transition', '22023:unknown_avance', '22023:texto_required',
        '22023:invalid_links', '22023:unknown_hito', '55000:invalid_transition'],
  'refusals: an avance is answered once, only by the contraparte; an avance needs a text, https links and a hito of the terms in force; only the realizador writes one');

-- ---------------------------------------------------------------------------
-- 2. Hitos (rows 26 and 27) (11)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'M1', 'declarar_hito', jsonb_build_object(
            'hito_key', pg_temp.k('H1'), 'note', 'Aplicada en 5° A', 'people_named', 'Raúl y Bruno',
            'links', jsonb_build_array(jsonb_build_object('url', 'https://example.test/evidencia')))),
  'state=prometida', 'row 26: Marta declares the first hito fulfilled');
SELECT ok((SELECT h.state = 'cumplimiento_declarado' AND h.declared_note = 'Aplicada en 5° A'
                  AND h.people_named = 'Raúl y Bruno' AND h.declared_at IS NOT NULL
                  AND h.declared_links = '[{"url": "https://example.test/evidencia"}]'::jsonb
             FROM public.diseno_hito h WHERE h.terms_id = pg_temp.k('M1_t1') AND h.hito_key = pg_temp.k('H1'))
          AND pg_temp.told('diseno_hito', 'hito:' || pg_temp.k('H1') || ':' || pg_temp.k('M1_t1') || ':declarar_hito:%')
              = ARRAY['lucia']
          AND (pg_temp.nrow('diseno_hito', 'lucia', 'hito:%:declarar_hito:%')).payload ->> 'kind' = 'declarado'
          AND (pg_temp.nrow('diseno_hito', 'lucia', 'hito:%:declarar_hito:%')).channel = 'notice_email',
  '... the hito is declared, with its note, people and links; event 13 (declarado) to the contraparte only, notice and email');
SELECT is(pg_temp.esp('lucia', 'M1'), 'hito:contraparte',
  '«Esperan tu respuesta»: the declared hito waits for Lucía');
SELECT ok((SELECT x ->> 'hito_key' = pg_temp.k('H1')::text AND x ->> 'condicion_id' IS NULL
             FROM jsonb_array_elements(pg_temp.esp_as('lucia')) x
            WHERE x ->> 'promesa_id' = pg_temp.k('M1')::text AND x ->> 'kind' = 'hito')
          AND public.diseno_esperan_any_for(pg_temp.uid('lucia')),
  '... with its hito_key; the internal predicate agrees');
SELECT ok(pg_temp.view_as('lucia', 'M1') -> 'puede' @> jsonb_build_array(
            jsonb_build_object('act', 'hito_satisfaccion', 'hito_key', pg_temp.k('H1')),
            jsonb_build_object('act', 'hito_devolver', 'hito_key', pg_temp.k('H1')))
          AND pg_temp.view_as('marta', 'M1') -> 'puede' @> jsonb_build_array(
            jsonb_build_object('act', 'declarar_hito', 'hito_key', pg_temp.k('H2')),
            jsonb_build_object('act', 'renegociar'), jsonb_build_object('act', 'avance'),
            jsonb_build_object('act', 'dicha_ante_claustro'), jsonb_build_object('act', 'revocar'))
          AND NOT (pg_temp.view_as('marta', 'M1') -> 'puede' @> jsonb_build_array(
            jsonb_build_object('act', 'declarar_hito', 'hito_key', pg_temp.k('H1')))),
  'the page lists the hito acts with their key, for the right person');
SELECT is(pg_temp.act('lucia', 'M1', 'hito_devolver', jsonb_build_object('hito_key', pg_temp.k('H1'),
                                                                         'comment', 'Falta la pauta de los estudiantes')),
  'state=prometida', 'row 27: Lucía returns the hito');
SELECT ok((SELECT h.state = 'devuelto' AND h.returned_comment = 'Falta la pauta de los estudiantes'
             FROM public.diseno_hito h WHERE h.terms_id = pg_temp.k('M1_t1') AND h.hito_key = pg_temp.k('H1'))
          AND pg_temp.told('diseno_hito', 'hito:%:hito_devolver:%') = ARRAY['marta']
          AND (pg_temp.nrow('diseno_hito', 'marta', 'hito:%:hito_devolver:%')).payload ->> 'kind' = 'devuelto'
          AND (pg_temp.nrow('diseno_hito', 'marta', 'hito:%:hito_devolver:%')).entitlement = 'realizador',
  '... devuelto with her comment; event 13 (devuelto) to the realizador only');
SELECT is(pg_temp.act('marta', 'M1', 'declarar_hito', jsonb_build_object(
            'hito_key', pg_temp.k('H1'), 'note', 'Con la pauta',
            'links', jsonb_build_array(jsonb_build_object('url', 'https://example.test/pauta2', 'label', 'Pauta')))),
  'state=prometida', 'a returned hito is declared again');
SELECT is(pg_temp.act('lucia', 'M1', 'hito_satisfaccion', jsonb_build_object('hito_key', pg_temp.k('H1'),
                                                                             'reconocimiento', 'Un gran trabajo del curso')),
  'state=prometida', 'row 27: Lucía closes the hito with a reconocimiento');
SELECT ok((SELECT h.state = 'cerrado' AND h.reconocimiento = 'Un gran trabajo del curso' AND h.closed_at IS NOT NULL
             FROM public.diseno_hito h WHERE h.terms_id = pg_temp.k('M1_t1') AND h.hito_key = pg_temp.k('H1'))
          AND pg_temp.told('diseno_hito', 'hito:%:hito_satisfaccion:%')
              = array_remove(pg_temp.sorted(ARRAY(SELECT i.p FROM ids i
                                       WHERE i.id IN (SELECT a.person_id FROM public.diseno_promesa_audience(pg_temp.k('M1')) a)
                                          OR i.p = 'marta')), 'lucia')
          AND 'carla' = ANY (pg_temp.told('diseno_hito', 'hito:%:hito_satisfaccion:%'))
          AND NOT pg_temp.told('diseno_hito', 'hito:%:hito_satisfaccion:%') && ARRAY['diego', 'elena', 'hugo', 'irene', 'lucia']
          AND (pg_temp.nrow('diseno_hito', 'marta', 'hito:%:hito_satisfaccion:%')).channel = 'notice_email'
          AND (pg_temp.nrow('diseno_hito', 'carla', 'hito:%:hito_satisfaccion:%')).channel = 'notice'
          AND (pg_temp.nrow('diseno_hito', 'carla', 'hito:%:hito_satisfaccion:%')).payload ->> 'kind' = 'reconocido',
  '... cerrado; event 13 (reconocido): the realizador by notice and email, the audience by notice, not the actor, nobody else');
SELECT is(ARRAY[pg_temp.act('marta', 'M1', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('H1'), 'note', 'x',
                                         'links', '[{"url": "https://example.test/x"}]'::jsonb)),
                pg_temp.act('marta', 'M1', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('H2'), 'note', 'x')),
                pg_temp.act('marta', 'M1', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('H2'),
                                         'links', '[{"url": "https://example.test/x"}]'::jsonb)),
                pg_temp.act('marta', 'M1', 'declarar_hito', jsonb_build_object('hito_key', gen_random_uuid(), 'note', 'x',
                                         'links', '[{"url": "https://example.test/x"}]'::jsonb)),
                pg_temp.act('lucia', 'M1', 'hito_satisfaccion', jsonb_build_object('hito_key', pg_temp.k('H2'),
                                         'reconocimiento', 'x')),
                pg_temp.act('lucia', 'M1', 'hito_devolver', jsonb_build_object('hito_key', pg_temp.k('H2'))),
                pg_temp.act('lucia', 'M1', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('H2'), 'note', 'x',
                                         'links', '[{"url": "https://example.test/x"}]'::jsonb)),
                pg_temp.act('marta', 'M1', 'hito_satisfaccion', jsonb_build_object('hito_key', pg_temp.k('H1'),
                                         'reconocimiento', 'x'))],
  ARRAY['55000:hito_not_open', '22023:links_required', '22023:note_required', '22023:unknown_hito',
        '55000:hito_not_declared', '55000:hito_not_declared', '55000:invalid_transition', '55000:invalid_transition'],
  'refusals: a closed hito is not declared again; a note and a link are required; only a declared hito is closed or returned; each act by its own person');

-- ---------------------------------------------------------------------------
-- 3. Alerts on a condición (rows 26 and 28); dicha ante el claustro (15)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'M1', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'),
                                                                            'comment', 'No hemos tenido las dos horas')),
  'state=prometida', 'row 26: Marta says Raúl''s condición is not being met');
SELECT ok((SELECT c.alert_state = 'not_met' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('M1', 'raul'))
          AND pg_temp.told('diseno_condicion_alerta', 'alert:' || pg_temp.cid('M1', 'raul') || ':%') = ARRAY['lucia', 'raul']
          AND (pg_temp.nrow('diseno_condicion_alerta', 'raul', 'alert:%')).entitlement = 'provider'
          AND (pg_temp.nrow('diseno_condicion_alerta', 'raul', 'alert:%')).entitlement_ref = pg_temp.cid('M1', 'raul')::text
          AND (pg_temp.nrow('diseno_condicion_alerta', 'lucia', 'alert:%')).entitlement = 'promesa_contraparte'
          AND (pg_temp.nrow('diseno_condicion_alerta', 'raul', 'alert:%')).channel = 'notice_email'
          AND NOT pg_temp.told('diseno_condicion_alerta', 'alert:%') && ARRAY['bruno', 'carla'],
  '... alert_state not_met; event 15 to the provider (ref the condición) and the contraparte, notice and email, nobody else');
SELECT is(pg_temp.esp('raul', 'M1'), 'alerta:provider', '«Esperan tu respuesta»: the open alert waits for Raúl');
SELECT ok((SELECT c ->> 'alert_state' = 'not_met' AND c -> 'alert_comment' = 'null'::jsonb
                  AND c ->> 'alert_at' IS NOT NULL AND c ->> 'alert_answer_comment' IS NULL
             FROM jsonb_array_elements(pg_temp.view_as('carla', 'M1') -> 'condiciones') c
            WHERE c ->> 'condicion_id' = pg_temp.cid('M1', 'raul')::text)
          AND pg_temp.view_as('raul', 'M1') -> 'puede' @> jsonb_build_array(
            jsonb_build_object('act', 'responder_alerta', 'condicion_id', pg_temp.cid('M1', 'raul'))),
  'S57: Carla sees the alert state and time without the message. Raúl may answer it');
SELECT pg_temp.setmark('alert');
SELECT is(pg_temp.act('raul', 'M1', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'),
                                                                           'resuelta', false, 'comment', 'La próxima semana')),
  'state=prometida', 'row 28: Raúl answers that it is not solved yet');
SELECT ok((SELECT c.alert_state = 'not_met' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('M1', 'raul'))
          AND (SELECT h.detail = jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'), 'resuelta', false)
                      AND h.comment = 'La próxima semana' AND h.actor_kind = 'provider'
                 FROM public.diseno_promesa_act h WHERE h.promesa_id = pg_temp.k('M1') AND h.act = 'responder_alerta')
          AND pg_temp.since('alert') = 1,
  '... it stays open; the history row holds {condicion_id, resuelta}; no notice');
-- Both copies of the alert exchange obey the form's audience, even with
-- another provider on the very same promesa. Non-parties retain the events.
SELECT is(pg_temp.q_all(ARRAY['marta', 'lucia', 'raul', 'bruno', 'irene', 'carla', 'ana', 'hugo'], $q$
    SELECT count(*)::text FROM public.diseno_promesa_act
     WHERE promesa_id = pg_temp.k('M1') AND act IN ('alerta_condicion', 'responder_alerta')
       AND comment IN ('No hemos tenido las dos horas', 'La próxima semana') $q$),
  ARRAY['marta:2', 'lucia:2', 'raul:2', 'bruno:0', 'irene:0', 'carla:0', 'ana:0', 'hugo:0'],
  'S57: the history table itself restricts the exchange to the owner, counterpart and this provider');
SELECT ok((SELECT bool_and(
                    v -> 'condiciones' @> '[{"alert_comment":"No hemos tenido las dos horas","alert_answer_comment":"La próxima semana"}]'::jsonb
                    AND v -> 'historia' @> '[{"act":"alerta_condicion","comment":"No hemos tenido las dos horas"},
                                              {"act":"responder_alerta","comment":"La próxima semana"}]'::jsonb)
             FROM (SELECT pg_temp.view_as(who, 'M1') AS v FROM unnest(ARRAY['marta', 'lucia', 'raul']) who) t),
  'S57: each party reads the message and reply in both conditions and history');
SELECT ok((SELECT bool_and(
                    v::text NOT LIKE '%No hemos tenido las dos horas%' AND v::text NOT LIKE '%La próxima semana%'
                    AND v -> 'condiciones' @> '[{"alert_state":"not_met","alert_comment":null,"alert_answer_comment":null}]'::jsonb
                    AND v -> 'historia' @> '[{"act":"alerta_condicion","comment":null},{"act":"responder_alerta","comment":null}]'::jsonb)
             FROM (SELECT pg_temp.view_as(who, 'M1') AS v FROM unnest(ARRAY['bruno', 'irene', 'carla', 'ana']) who) t),
  'S57: other provider, collaborator, community and director see the state and acts without either message');
SELECT is(pg_temp.act('raul', 'M1', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'),
                                                                           'resuelta', true)),
  'state=prometida', '... then that it is solved');
SELECT ok((SELECT c.alert_state = 'resolved' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('M1', 'raul'))
          AND pg_temp.esp('raul', 'M1') = '',
  '... resolved; nothing waits for him any more');
SELECT is(ARRAY[pg_temp.act('raul', 'M1', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'),
                                                                                 'resuelta', true)),
                pg_temp.act('bruno', 'M1', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'),
                                                                                  'resuelta', true)),
                pg_temp.act('raul', 'M1', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'))),
                pg_temp.act('carla', 'M1', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'raul'),
                                                                                  'resuelta', true)),
                pg_temp.act('marta', 'M1', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'bruno'))),
                pg_temp.act('marta', 'M1', 'alerta_condicion', jsonb_build_object('condicion_id', gen_random_uuid(),
                                                                                  'comment', 'x')),
                pg_temp.act('lucia', 'M1', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'bruno'),
                                                                                  'comment', 'x'))],
  ARRAY['55000:alert_not_open', '22023:not_your_condicion', '22023:invalid_payload', '55000:invalid_transition',
        '22023:comment_required', '22023:unknown_condicion', '55000:invalid_transition'],
  'refusals: only an open alert is answered, by the person named in it, with resuelta; an alert needs a comment and a condición of the terms in force; each act by its own person');
SELECT is(pg_temp.act('marta', 'M1', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'bruno'),
                                                                            'comment', 'No llegó el material')),
  'state=prometida', 'an alert on Bruno''s condición');
SELECT is(pg_temp.act('marta', 'M1', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('M1', 'bruno'),
                                                                            'comment', 'Otra vez')),
  '55000:alert_open', '... a second alert while it is open is refused');
-- The date is read through the page (a function of its own, so it sees the
-- act of the element before it; a plain sub-select of this statement would
-- read the statement's snapshot, taken before the act).
SELECT is(ARRAY[pg_temp.act('marta', 'M1', 'dicha_ante_claustro', '{"fecha": "2027-03-15"}'::jsonb),
                pg_temp.view_as('marta', 'M1') ->> 'dicha_ante_claustro',
                pg_temp.act('marta', 'M1', 'dicha_ante_claustro', '{"fecha": "2028-01-10"}'::jsonb),
                pg_temp.act('lucia', 'M1', 'dicha_ante_claustro', '{"fecha": "2027-03-15"}'::jsonb)],
  ARRAY['state=prometida', '2027-03-15', '22023:invalid_fecha', '55000:invalid_transition'],
  'row 26: the date it was said before the staff, a date of its year, by the realizador only');

-- ---------------------------------------------------------------------------
-- 4. Rows 26 to 28 in «En renegociación»; renegotiation, rows 12 to 17 (38)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'M2', 'declarar_hito', jsonb_build_object(
            'hito_key', pg_temp.k('H3'), 'note', 'Rúbricas revisadas',
            'links', '[{"url": "https://example.test/rubricas"}]'::jsonb)),
  'state=prometida', 'M2: Marta declares the hito «Revisión de rúbricas»');
SELECT is(pg_temp.act('lucia', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2'))),
  '55000:invalid_transition', 'row 12 by the contraparte: refused');
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2')) - 'reason'),
  '22023:reason_required', 'row 12 without a reason: refused');
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2'))
                                                   || '{"expected_revision": null}'::jsonb),
  '55000:stale', 'row 12 requires the revision the page showed');
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(
            pg_temp.cur_conds('M2') || jsonb_build_array(jsonb_build_object('texto', 'Revisar las pautas conmigo',
                                                                            'provider_id', pg_temp.uid('bruno'))),
            pg_temp.cur_hitos('M2') || jsonb_build_array(jsonb_build_object(
              'nombre', 'Tercera aplicación', 'mes_inicio', '2027-09', 'fecha_fin', '2027-10-31', 'evidencia', 'Trabajos')))),
  'state=en_renegociacion', 'row 12: Marta proposes new terms (a new condición for Bruno, a new hito)');
INSERT INTO k VALUES ('M2_t2', pg_temp.open_t('M2'));
SELECT ok((SELECT t.kind = 'renegotiation' AND t.status = 'proposed' AND t.terms_no = 2
                  AND t.reason = 'Cambió el calendario del colegio' AND t.fecha = '2027-12-10'
             FROM public.diseno_promesa_terms t WHERE t.id = pg_temp.k('M2_t2'))
          AND (SELECT p.proposal_round = 2 AND p.contraparte_accepted_round IS NULL
                      AND p.current_terms_id = pg_temp.k('M2_t1') AND p.state = 'en_renegociacion'
                 FROM public.diseno_promesa p WHERE p.id = pg_temp.k('M2'))
          AND (SELECT c.answer = 'cuenta_conmigo' FROM public.diseno_condicion c WHERE c.id = pg_temp.rcid('M2', 'raul'))
          AND (SELECT c.answer = 'pending' FROM public.diseno_condicion c WHERE c.id = pg_temp.rcid('M2', 'bruno'))
          AND (SELECT count(*) = 3 FROM public.diseno_hito h WHERE h.terms_id = pg_temp.k('M2_t2')),
  '... terms 2 (renegotiation, proposed), round 2, no acceptance; A7a: Raúl''s unchanged «Cuenta conmigo» is kept, Bruno is asked');
SELECT is(ARRAY[array_to_string(pg_temp.told('diseno_renegociacion', 'reneg:' || pg_temp.k('M2_t2')), ','),
                (pg_temp.nrow('diseno_renegociacion', 'lucia', 'reneg:' || pg_temp.k('M2_t2'))).payload ->> 'kind',
                array_to_string(pg_temp.told('diseno_condicion_pedida', 'ask:' || pg_temp.rcid('M2', 'bruno') || ':2'), ','),
                array_to_string(pg_temp.told('diseno_condicion_pedida', 'ask:' || pg_temp.rcid('M2', 'raul') || ':2'), ',')],
  ARRAY['lucia', 'propuesta', 'bruno', ''],
  'event 16 (propuesta) to the contraparte; event 7 to Bruno only');
SELECT is(ARRAY[pg_temp.esp('lucia', 'M2'), pg_temp.esp('bruno', 'M2')],
  ARRAY['hito:contraparte,renegociacion:contraparte', 'renegociacion:provider'],
  '«Esperan tu respuesta»: the renegotiation waits for Lucía (and the declared hito) and for Bruno');
SELECT ok((SELECT r ->> 'terms_id' = pg_temp.k('M2_t2')::text AND (r ->> 'terms_no')::int = 2
                  AND r ->> 'reason' = 'Cambió el calendario del colegio' AND (r ->> 'contraparte_accepted')::boolean = false
                  AND jsonb_array_length(r -> 'condiciones') = 2 AND jsonb_array_length(r -> 'hitos') = 3
                  AND pg_temp.keys(r) = pg_temp.sorted(ARRAY['terms_id', 'terms_no', 'reason', 'nivel_prometido', 'fecha',
                                                             'evidencia', 'created_at', 'contraparte_accepted',
                                                             'condiciones', 'hitos'])
             FROM (SELECT pg_temp.view_as('carla', 'M2') -> 'renegociacion' AS r) z),
  'the page shows the open renegotiation to a reader of the promesa');
-- Rows 26 to 28 while the renegotiation is open.
SELECT is(ARRAY[pg_temp.act('marta', 'M2', 'avance', '{"texto": "Seguimos con la muestra"}'::jsonb),
                pg_temp.act('marta', 'M2', 'dicha_ante_claustro', '{"fecha": "2027-04-20"}'::jsonb),
                pg_temp.act('marta', 'M2', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('H4'), 'note', 'Muestra lista',
                                                                               'links', '[{"url": "https://example.test/m"}]'::jsonb)),
                pg_temp.act('lucia', 'M2', 'hito_devolver', jsonb_build_object('hito_key', pg_temp.k('H4'), 'comment', 'Falta un curso')),
                pg_temp.act('marta', 'M2', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('H4'), 'note', 'Completa',
                                                                               'links', '[{"url": "https://example.test/m2"}]'::jsonb)),
                pg_temp.act('lucia', 'M2', 'hito_satisfaccion', jsonb_build_object('hito_key', pg_temp.k('H4'),
                                                                                   'reconocimiento', 'Excelente muestra')),
                pg_temp.act('marta', 'M2', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('M2', 'raul'),
                                                                                  'comment', 'Sin horas')),
                pg_temp.act('raul', 'M2', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('M2', 'raul'),
                                                                                 'resuelta', true))],
  ARRAY['state=en_renegociacion', 'state=en_renegociacion', 'state=en_renegociacion', 'state=en_renegociacion',
        'state=en_renegociacion', 'state=en_renegociacion', 'state=en_renegociacion', 'state=en_renegociacion'],
  'rows 26 to 28 from «En renegociación»: avance, dicha, a hito declared, returned, declared and closed, an alert and its answer (by the provider of the terms in force)');
SELECT is(pg_temp.act('lucia', 'M2', 'responder_avance', jsonb_build_object(
            'avance_id', (SELECT a.id FROM public.diseno_avance a WHERE a.promesa_id = pg_temp.k('M2')), 'comment', 'Gracias')),
  'state=en_renegociacion', 'row 27 from «En renegociación»: the avance is answered');
SELECT is(ARRAY[pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2'))),
                pg_temp.act('marta', 'M2', 'aceptar_renegociacion'),
                pg_temp.act('bruno', 'M2', 'rechazar_renegociacion', '{"comment": "No"}'::jsonb),
                pg_temp.act('lucia', 'M2', 'retirar_renegociacion'),
                pg_temp.act('raul', 'M2', 'cuenta_conmigo', jsonb_build_object('condicion_id', pg_temp.rcid('M2', 'bruno'))),
                pg_temp.act('lucia', 'M2', 'avance', '{"texto": "x"}'::jsonb)],
  ARRAY['55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition',
        '22023:not_your_condicion', '55000:invalid_transition'],
  'refusals in «En renegociación»: no second renegotiation; each act by its own person only');
SELECT is(pg_temp.act('lucia', 'M2', 'aceptar_renegociacion', '{"comment": "De acuerdo"}'::jsonb),
  'state=en_renegociacion', 'row 13: Lucía accepts; Bruno has not answered, so it is only recorded');
SELECT ok((SELECT p.contraparte_accepted_round = 2 AND p.current_terms_id = pg_temp.k('M2_t1')
             FROM public.diseno_promesa p WHERE p.id = pg_temp.k('M2'))
          AND pg_temp.told('diseno_renegociacion', 'reneg:' || pg_temp.k('M2_t2') || ':answer') = ARRAY['marta']
          AND (pg_temp.nrow('diseno_renegociacion', 'marta', 'reneg:%:answer')).payload ->> 'answer' = 'aceptada'
          AND (pg_temp.nrow('diseno_renegociacion', 'marta', 'reneg:%:answer')).entitlement = 'realizador'
          AND pg_temp.esp('lucia', 'M2') = 'hito:contraparte',
  '... the acceptance is recorded; event 16 (aceptada) to the realizador; it no longer waits for Lucía');
SELECT is(pg_temp.act('lucia', 'M2', 'aceptar_renegociacion'), '55000:already_accepted',
  '... a second acceptance is refused');
SELECT is(pg_temp.act('bruno', 'M2', 'cuenta_conmigo', jsonb_build_object('condicion_id', pg_temp.rcid('M2', 'bruno'))),
  'state=prometida', 'row 14: Bruno''s «Cuenta conmigo» completes it: the new terms are agreed');
SELECT ok((SELECT t.status = 'superseded' AND t.decided_at IS NOT NULL FROM public.diseno_promesa_terms t
            WHERE t.id = pg_temp.k('M2_t1'))
          AND (SELECT t.status = 'agreed' FROM public.diseno_promesa_terms t WHERE t.id = pg_temp.k('M2_t2'))
          AND pg_temp.cur_t('M2') = pg_temp.k('M2_t2')
          AND pg_temp.told('diseno_condicion_respondida', 'answer:' || pg_temp.cid('M2', 'bruno') || ':2:cuenta_conmigo')
              = ARRAY['marta']
          AND pg_temp.told('diseno_promesa_hecha', 'made:' || pg_temp.k('M2')) = '{}'::text[],
  '... terms 1 superseded, terms 2 agreed and in force; event 8 to Marta; event 10 is not sent again');
SELECT ok((SELECT n.state = 'cumplimiento_declarado' AND n.declared_note = 'Rúbricas revisadas'
                  AND n.declared_links = '[{"url": "https://example.test/rubricas"}]'::jsonb AND n.declared_at IS NOT NULL
             FROM public.diseno_hito n WHERE n.terms_id = pg_temp.k('M2_t2') AND n.hito_key = pg_temp.k('H3'))
          AND (SELECT n.state = 'cerrado' AND n.reconocimiento = 'Excelente muestra'
                 FROM public.diseno_hito n WHERE n.terms_id = pg_temp.k('M2_t2') AND n.hito_key = pg_temp.k('H4'))
          AND (SELECT n.state = 'pendiente' AND n.declared_at IS NULL
                 FROM public.diseno_hito n WHERE n.terms_id = pg_temp.k('M2_t2') AND n.nombre = 'Tercera aplicación')
          AND (SELECT o.state = 'cumplimiento_declarado' AND o.declared_note = 'Rúbricas revisadas'
                 FROM public.diseno_hito o WHERE o.terms_id = pg_temp.k('M2_t1') AND o.hito_key = pg_temp.k('H3')),
  'DD 6: a hito with the same key and content takes its cycle onto the new terms; a new hito starts pendiente; the old rows stay');
SELECT ok((SELECT jsonb_array_length(v -> 'terminos_anteriores') = 1
                  AND v -> 'terminos_anteriores' -> 0 ->> 'status' = 'superseded'
                  AND (v -> 'terminos_anteriores' -> 0 ->> 'terms_no')::int = 1
                  AND jsonb_typeof(v -> 'renegociacion') = 'null'
                  AND v ->> 'terms_id' = pg_temp.k('M2_t2')::text
             FROM (SELECT pg_temp.view_as('marta', 'M2') AS v) z),
  'the page: the terms of before under terminos_anteriores; no open renegotiation');
SELECT ok(v ->> 'motivo_vigente' = 'Cambió el calendario del colegio' AND v::text NOT LIKE '%Sin horas%'
          AND v -> 'historia' @> '[{"act":"alerta_condicion","comment":null}]'::jsonb,
  'S58: even after terms change, Carla reads the accepted reason but never the previous condition message')
FROM (SELECT pg_temp.view_as('carla', 'M2') AS v) z;
-- Row 16: rejected.
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2'))),
  'state=en_renegociacion', 'a second renegotiation (terms 3)');
INSERT INTO k VALUES ('M2_t3', pg_temp.open_t('M2'));
SELECT is(pg_temp.act('lucia', 'M2', 'rechazar_renegociacion'), '22023:comment_required',
  'row 16 needs a comment');
SELECT is(pg_temp.act('lucia', 'M2', 'rechazar_renegociacion', '{"comment": "Mantengamos lo acordado"}'::jsonb),
  'state=prometida', 'row 16: Lucía rejects it');
SELECT ok((SELECT t.status = 'declined' FROM public.diseno_promesa_terms t WHERE t.id = pg_temp.k('M2_t3'))
          AND pg_temp.cur_t('M2') = pg_temp.k('M2_t2')
          AND pg_temp.told('diseno_renegociacion', 'reneg:' || pg_temp.k('M2_t3') || ':answer%') = ARRAY['marta']
          AND (pg_temp.nrow('diseno_renegociacion', 'marta', 'reneg:' || pg_temp.k('M2_t3') || ':answer:rechazada')).payload ->> 'answer'
              = 'rechazada',
  '... terms 3 declined, terms 2 still in force; event 16 (rechazada, its own occurrence) to the realizador');
-- Row 17: withdrawn.
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2'))),
  'state=en_renegociacion', 'a third renegotiation (terms 4)');
INSERT INTO k VALUES ('M2_t4', pg_temp.open_t('M2'));
SELECT is(pg_temp.act('marta', 'M2', 'retirar_renegociacion'), 'state=prometida', 'row 17: Marta withdraws it');
SELECT ok((SELECT t.status = 'abandoned' FROM public.diseno_promesa_terms t WHERE t.id = pg_temp.k('M2_t4'))
          AND pg_temp.cur_t('M2') = pg_temp.k('M2_t2')
          AND pg_temp.told('diseno_renegociacion', 'reneg:' || pg_temp.k('M2_t4') || '%') = ARRAY['lucia'],
  '... terms 4 abandoned; no notice beyond the proposal');
-- Row 15: a «No puedo» ends it.
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(
            (SELECT jsonb_agg(CASE WHEN e ->> 'provider_id' = pg_temp.uid('bruno')::text
                                   THEN jsonb_set(e, '{texto}', '"Revisar las pautas cada mes"') ELSE e END)
               FROM jsonb_array_elements(pg_temp.cur_conds('M2')) e),
            pg_temp.cur_hitos('M2'))),
  'state=en_renegociacion', 'a fourth renegotiation (terms 5): Bruno''s condición changes, so he is asked again');
INSERT INTO k VALUES ('M2_t5', pg_temp.open_t('M2'));
SELECT is(pg_temp.act('bruno', 'M2', 'no_puedo', jsonb_build_object('condicion_id', pg_temp.rcid('M2', 'bruno'))),
  '22023:comment_required', 'row 15 needs a comment');
SELECT is(pg_temp.act('bruno', 'M2', 'no_puedo', jsonb_build_object('condicion_id', pg_temp.rcid('M2', 'bruno'),
                                                                    'comment', 'Ese mes no puedo')),
  'state=prometida', 'row 15: Bruno cannot; the renegotiation ends');
SELECT ok((SELECT t.status = 'declined' FROM public.diseno_promesa_terms t WHERE t.id = pg_temp.k('M2_t5'))
          AND pg_temp.cur_t('M2') = pg_temp.k('M2_t2')
          AND pg_temp.told('diseno_renegociacion', 'reneg:' || pg_temp.k('M2_t5') || ':no_puedo') = ARRAY['marta']
          AND (pg_temp.nrow('diseno_renegociacion', 'marta', 'reneg:' || pg_temp.k('M2_t5') || ':no_puedo')).payload ->> 'answer'
              = 'no_puedo'
          AND (SELECT count(*) = 1 FROM public.diseno_notice n
                WHERE n.event_type = 'diseno_condicion_respondida' AND n.occurrence LIKE '%:no_puedo'
                  AND n.recipient_id = pg_temp.uid('marta')),
  '... terms 5 declined, terms 2 still in force; events 16 (no_puedo) and 8 to the realizador');
-- Row 13, complete at once.
SELECT is(pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('M2'), pg_temp.cur_hitos('M2'))),
  'state=en_renegociacion', 'a fifth renegotiation (terms 6), every condición unchanged');
INSERT INTO k VALUES ('M2_t6', pg_temp.open_t('M2'));
SELECT is(pg_temp.act('lucia', 'M2', 'aceptar_renegociacion'), 'state=prometida',
  'row 13: every condición is «Cuenta conmigo», so Lucía''s acceptance agrees the new terms at once');
SELECT ok(pg_temp.cur_t('M2') = pg_temp.k('M2_t6')
          AND (SELECT t.status = 'superseded' FROM public.diseno_promesa_terms t WHERE t.id = pg_temp.k('M2_t2'))
          AND (SELECT string_agg(t.status, ',' ORDER BY t.terms_no) FROM public.diseno_promesa_terms t
                WHERE t.promesa_id = pg_temp.k('M2')) = 'superseded,superseded,declined,abandoned,declined,agreed'
          AND jsonb_array_length(pg_temp.view_as('marta', 'M2') -> 'terminos_anteriores') = 5,
  '... terms 6 in force; the five earlier terms are listed under terminos_anteriores');
SELECT is(ARRAY[pg_temp.act('lucia', 'M2', 'aceptar_renegociacion'),
                pg_temp.act('lucia', 'M2', 'rechazar_renegociacion', '{"comment": "x"}'::jsonb),
                pg_temp.act('marta', 'M2', 'retirar_renegociacion'),
                pg_temp.act('bruno', 'M2', 'cuenta_conmigo', jsonb_build_object('condicion_id', pg_temp.cid('M2', 'bruno'))),
                pg_temp.act('bruno', 'M2', 'no_puedo', jsonb_build_object('condicion_id', pg_temp.cid('M2', 'bruno'),
                                                                          'comment', 'x'))],
  ARRAY['55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition',
        '55000:invalid_transition'],
  'rows 13 to 17 from «Prometida» (no renegotiation open): refused');
SELECT ok((SELECT count(*) = 9 FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_renegociacion' AND n.entitlement_ref = pg_temp.k('M2')::text)
          AND (SELECT count(*) = 5 FROM public.diseno_notice n
                WHERE n.event_type = 'diseno_renegociacion' AND n.entitlement_ref = pg_temp.k('M2')::text
                  AND n.recipient_id = pg_temp.uid('lucia') AND n.payload ->> 'kind' = 'propuesta')
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                           WHERE n.event_type = 'diseno_renegociacion'
                             AND (n.payload ? 'reason' OR n.payload ? 'nivel_prometido' OR n.payload::text LIKE '%calendario%')),
  'event 16: five proposals to Lucía and four answers to Marta (aceptada twice, rechazada, no_puedo), each once; no reason or level in any');
-- Row 13 then row 16 on the same terms: Lucía accepts while Bruno is still
-- asked, then rejects them; the rejection keeps its own notice.
SELECT is(ARRAY[pg_temp.act('marta', 'M2', 'renegociar', pg_temp.reneg(
                  (SELECT jsonb_agg(CASE WHEN e ->> 'provider_id' = pg_temp.uid('bruno')::text
                                         THEN jsonb_set(e, '{texto}', '"Revisar las pautas cada semana"') ELSE e END)
                     FROM jsonb_array_elements(pg_temp.cur_conds('M2')) e),
                  pg_temp.cur_hitos('M2'))),
                pg_temp.act('lucia', 'M2', 'aceptar_renegociacion'),
                pg_temp.act('lucia', 'M2', 'rechazar_renegociacion', '{"comment": "Mejor sigamos con lo acordado"}'::jsonb)],
  ARRAY['state=en_renegociacion', 'state=en_renegociacion', 'state=prometida'],
  'a sixth renegotiation (terms 7, Bruno asked again): Lucía accepts, so it waits for Bruno; then she rejects the same terms');
SELECT ok((SELECT t.status = 'declined' AND t.terms_no = 7 FROM public.diseno_promesa_terms t
            WHERE t.promesa_id = pg_temp.k('M2') AND t.terms_no = 7)
          AND pg_temp.cur_t('M2') = pg_temp.k('M2_t6')
          AND pg_temp.told('diseno_renegociacion',
                           'reneg:' || (SELECT t.id FROM public.diseno_promesa_terms t
                                         WHERE t.promesa_id = pg_temp.k('M2') AND t.terms_no = 7) || ':answer') = ARRAY['marta']
          AND pg_temp.told('diseno_renegociacion',
                           'reneg:' || (SELECT t.id FROM public.diseno_promesa_terms t
                                         WHERE t.promesa_id = pg_temp.k('M2') AND t.terms_no = 7) || ':answer:rechazada')
              = ARRAY['marta']
          AND (pg_temp.nrow('diseno_renegociacion', 'marta',
                            'reneg:' || (SELECT t.id FROM public.diseno_promesa_terms t
                                          WHERE t.promesa_id = pg_temp.k('M2') AND t.terms_no = 7) || ':answer')).payload
              @> '{"to": "realizador", "kind": "respuesta", "answer": "aceptada"}'::jsonb
          AND (pg_temp.nrow('diseno_renegociacion', 'marta',
                            'reneg:' || (SELECT t.id FROM public.diseno_promesa_terms t
                                          WHERE t.promesa_id = pg_temp.k('M2') AND t.terms_no = 7) || ':answer:rechazada')).payload
              @> '{"to": "realizador", "kind": "respuesta", "answer": "rechazada"}'::jsonb,
  '... terms 7 declined, terms 6 still in force; event 16 to Marta twice, each with its own occurrence and payload: aceptada, then rechazada');

-- ---------------------------------------------------------------------------
-- 5. Disallowed states and the page (5)
-- ---------------------------------------------------------------------------
SELECT pg_temp.setmark('pp');
SELECT is(ARRAY[pg_temp.act('marta', 'PP', 'renegociar', pg_temp.reneg(pg_temp.cur_conds('PP'), pg_temp.cur_hitos('PP'))),
                pg_temp.act('marta', 'PP', 'avance', '{"texto": "x"}'::jsonb),
                pg_temp.act('marta', 'PP', 'declarar_hito', jsonb_build_object('hito_key', pg_temp.k('HM'), 'note', 'x',
                                                                               'links', '[{"url": "https://example.test/x"}]'::jsonb)),
                pg_temp.act('marta', 'PP', 'alerta_condicion', jsonb_build_object('condicion_id', pg_temp.cid('PP', 'raul'),
                                                                                  'comment', 'x')),
                pg_temp.act('marta', 'PP', 'dicha_ante_claustro', '{"fecha": "2027-03-15"}'::jsonb),
                pg_temp.act('lucia', 'PP', 'aceptar_renegociacion'),
                pg_temp.act('lucia', 'PP', 'hito_devolver', jsonb_build_object('hito_key', pg_temp.k('HM'), 'comment', 'x')),
                pg_temp.act('raul', 'PP', 'responder_alerta', jsonb_build_object('condicion_id', pg_temp.cid('PP', 'raul'),
                                                                                 'resuelta', true))],
  ARRAY['55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition',
        '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition'],
  'from «Propuesta» every realising act is refused');
SELECT is(pg_temp.since('pp'), 0::bigint, '... adding no history row, ledger row or avance');
SELECT is(
  pg_temp.keys(pg_temp.view_as('marta', 'M1')),
  pg_temp.sorted(ARRAY['promesa_id', 'diseno_id', 'school_id', 'year', 'subject_kind', 'subject_label', 'state',
                       'proposal_round', 'revision', 'terms_id', 'practica_key', 'area', 'via_name', 'proceso_name',
                       'practica_name', 'nivel_partida', 'nivel_prometido', 'fecha', 'evidencia', 'dicha_ante_claustro',
                       'proposed_at', 'made_at', 'closed_at', 'realizador_name', 'contraparte_name', 'contraparte_accepted',
                       'necesita_contraparte', 'espera_realizador', 'proponer_bloqueado', 'plazo_vencido', 'condiciones',
                       'hitos', 'en_apoyo_de', 'sostienen', 'historia', 'puede', 'caller', 'avances', 'renegociacion',
                       'motivo_vigente', 'terminos_anteriores', 'cierre', 'reclamo', 'reconocimientos', 'puede_reconocer', 'nace_de',
                       'registro_posterior']),
  'the page keeps every key and adds avances, renegociacion and terminos_anteriores (and the closing part''s keys, 20261214100100)');
SELECT is(
  ARRAY[array_to_string(pg_temp.keys(pg_temp.view_as('marta', 'M1') -> 'hitos' -> 0), ','),
        array_to_string(pg_temp.keys(pg_temp.view_as('marta', 'M1') -> 'condiciones' -> 0), ','),
        array_to_string(pg_temp.keys(pg_temp.view_as('marta', 'M1') -> 'avances' -> 0), ',')],
  ARRAY[array_to_string(pg_temp.sorted(ARRAY['hito_id', 'hito_key', 'nombre', 'mes_inicio', 'fecha_fin', 'evidencia', 'state',
                                             'declared_at', 'declared_note', 'declared_links', 'people_named',
                                             'reconocimiento', 'closed_at', 'returned_comment']), ','),
        array_to_string(pg_temp.sorted(ARRAY['condicion_id', 'condicion_key', 'texto', 'provider_id', 'provider_name',
                                             'answer', 'answer_comment', 'answered_at', 'mine', 'alert_state',
                                             'alert_comment', 'alert_at', 'alert_answer_comment']), ','),
        array_to_string(pg_temp.sorted(ARRAY['avance_id', 'hito_key', 'texto', 'links', 'author_name', 'created_at',
                                             'answer_text', 'answered_by_name', 'answered_at']), ',')],
  'the page: the keys of a hito, a condición and an avance');
SELECT ok(COALESCE((SELECT bool_and(pg_temp.keys(x) @> ARRAY['kind', 'hito_key', 'as', 'since', 'promesa_id', 'revision',
                                                              'condicion_id', 'condicion_texto', 'proposal_round']
                                    AND x ->> 'as' IN ('contraparte', 'provider'))
                      FROM jsonb_array_elements(pg_temp.esp_as('lucia') || pg_temp.esp_as('bruno')) x), false),
  '«Esperan tu respuesta» keeps its keys, adds kind and hito_key; as stays contraparte or provider');

-- ---------------------------------------------------------------------------
-- 6. Reminders 12 and 18 (12)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.due(d date, pk text) RETURNS text[] AS $$
  SELECT pg_temp.sorted(ARRAY(SELECT u.reminder_no || ':' || u.when_mark || ':' || u.item_as || ':' || u.days
                                FROM public.diseno_reminder12_18_due(d) u WHERE u.promesa_id = pg_temp.k(pk)));
$$ LANGUAGE sql;
SELECT is(pg_temp.due('2027-05-20', 'R1'), '{}'::text[], 'nothing is due eleven days before the hito');
SELECT is(pg_temp.due('2027-05-25', 'R1'), ARRAY['12:m7:realizador:-6'],
  'reminder 12, seven days before an open hito: the realizador (a closed hito is never reminded)');
SELECT is(pg_temp.due('2027-06-02', 'R1'), ARRAY['12:0:contraparte:2', '12:0:realizador:2'],
  'reminder 12 once the date has passed: the realizador and the contraparte');
SELECT is(pg_temp.due('2027-10-30', 'R1'), ARRAY['12:0:contraparte:152', '12:0:realizador:152'],
  'thirty-one days before the promesa''s date reminder 18 is not due yet');
SELECT is(pg_temp.due('2027-11-05', 'R1'), ARRAY['12:0:contraparte:158', '12:0:realizador:158', '18:m30:realizador:-25'],
  'reminder 18, 8 to 30 days before the date: the realizador');
SELECT is(pg_temp.due('2027-11-25', 'R1'), ARRAY['12:0:contraparte:178', '12:0:realizador:178', '18:m7:realizador:-5'],
  'reminder 18, 0 to 7 days before: the realizador');
SELECT is(pg_temp.sorted(ARRAY(SELECT u.item_key || '|' || u.reminder_no || '|' || COALESCE(u.waits_as, '-') || '|' || u.fecha
                                 FROM public.diseno_reminder12_18_due('2027-12-02') u
                                WHERE u.promesa_id = pg_temp.k('R1') AND u.reminder_no = 18)),
  pg_temp.sorted(ARRAY[
    'r18:' || pg_temp.k('R1') || ':' || pg_temp.k('R1_t1') || ':0:' || pg_temp.uid('marta') || '|18|-|2027-11-30',
    'r18:' || pg_temp.k('R1') || ':' || pg_temp.k('R1_t1') || ':0:' || pg_temp.uid('lucia') || '|18|contraparte|2027-11-30']),
  'reminder 18 once passed: the realizador (waits_as empty) and the contraparte; the item keys name the terms and the person');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_reminder_due('2027-12-02') u WHERE u.school_id = 920302)
          AND EXISTS (SELECT 1 FROM public.diseno_reminder_due('2027-12-02') u
                       WHERE u.promesa_id = pg_temp.k('R1') AND u.reminder_no = 18 AND u.proposal_round IS NULL),
  'the union of the three reminders; a switched-off school has none');
-- The check of a daily row with items of reminders 12 and 18.
SELECT pg_temp.setmark('rem');
INSERT INTO k SELECT 'nA', public.diseno_notice_enqueue(920301, 11::smallint, 'diseno_recordatorios', 'day:2099-01-01',
  pg_temp.uid('marta'), 'notice_email', 'reminder', '2099-01-01',
  jsonb_build_object('count', 1, 'items', jsonb_build_array(jsonb_build_object('path', '/diseno/promesas/' || pg_temp.k('R1'))),
                     'path', '/diseno'), false);
INSERT INTO k SELECT 'nB', public.diseno_notice_enqueue(920301, 11::smallint, 'diseno_recordatorios', 'day:2099-01-02',
  pg_temp.uid('marta'), 'notice_email', 'reminder', '2099-01-02',
  jsonb_build_object('count', 1, 'items', jsonb_build_array(jsonb_build_object('path', '/diseno/promesas/' || pg_temp.k('R1'))),
                     'path', '/diseno'), false);
INSERT INTO k SELECT 'nC', public.diseno_notice_enqueue(920301, 11::smallint, 'diseno_recordatorios', 'day:2099-01-03',
  pg_temp.uid('lucia'), 'notice_email', 'reminder', '2099-01-03',
  jsonb_build_object('count', 1, 'items', jsonb_build_array(jsonb_build_object('path', '/diseno/promesas/' || pg_temp.k('R1'))),
                     'path', '/diseno'), false);
INSERT INTO public.diseno_reminder_item (item_key, recipient_id, notice_id, school_id, promesa_id, reminder_no, proposal_round, waits_as)
VALUES
  ('r12:' || pg_temp.k('HB') || ':' || pg_temp.k('R1_t1') || ':0:' || pg_temp.uid('marta'), pg_temp.uid('marta'), pg_temp.k('nA'),
   920301, pg_temp.k('R1'), 12, NULL, NULL),
  ('r12:' || pg_temp.k('HA') || ':' || pg_temp.k('R1_t1') || ':0:' || pg_temp.uid('marta'), pg_temp.uid('marta'), pg_temp.k('nB'),
   920301, pg_temp.k('R1'), 12, NULL, NULL),
  ('r18:' || pg_temp.k('R1') || ':' || pg_temp.k('R1_t1') || ':0:' || pg_temp.uid('marta'), pg_temp.uid('marta'), pg_temp.k('nB'),
   920301, pg_temp.k('R1'), 18, NULL, NULL),
  ('r18:' || pg_temp.k('R1') || ':' || pg_temp.k('R1_t1') || ':0:' || pg_temp.uid('lucia'), pg_temp.uid('lucia'), pg_temp.k('nC'),
   920301, pg_temp.k('R1'), 18, NULL, 'contraparte');
SELECT is(ARRAY[public.diseno_notice_check(pg_temp.k('nA')), public.diseno_notice_check(pg_temp.k('nB')),
                public.diseno_notice_check(pg_temp.k('nC'))],
  ARRAY['lost:reminder', 'send', 'send'],
  'the check: a row naming a closed hito is refused; the realizador''s row of an open hito and the date is sent; so is the contraparte''s');
-- The daily row of school C: Olga's promesa is 20 days from its date
-- (reminder 18) and she has not answered Luis's proposal for five days
-- (reminder 11).
SELECT public.diseno_sweep(50);
SELECT is((SELECT (n.payload ->> 'count') || '|'
                  || (SELECT string_agg(COALESCE(i ->> 'reminder_no', '11') || ':' || (i ->> 'as') || ':' || COALESCE(i ->> 'when', '-'),
                                        ',' ORDER BY COALESCE(i ->> 'reminder_no', '11'))
                        FROM jsonb_array_elements(n.payload -> 'items') i)
             FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_recordatorios' AND n.recipient_id = pg_temp.uid('olga')),
  '2|11:provider:-,18:realizador:m30',
  'one daily row for Olga gathers reminder 11 (as provider) and reminder 18 (m30, as realizador)');
SELECT ok((SELECT bool_and(CASE WHEN i ? 'reminder_no'
                                THEN pg_temp.keys(i) = pg_temp.sorted(ARRAY['as', 'days', 'fecha', 'path', 'realizador_name',
                                                                            'reminder_no', 'subject_label', 'when'])
                                     AND i ->> 'fecha' = (SELECT f FROM yc)::text AND (i ->> 'days')::int = -20
                                ELSE pg_temp.keys(i) = ARRAY['as', 'days', 'path', 'realizador_name', 'subject_label'] END)
             FROM public.diseno_notice n, jsonb_array_elements(n.payload -> 'items') i
            WHERE n.event_type = 'diseno_recordatorios' AND n.recipient_id = pg_temp.uid('olga'))
          AND (SELECT string_agg(ri.reminder_no || ':' || COALESCE(ri.waits_as, '-'), ',' ORDER BY ri.reminder_no)
                 FROM public.diseno_reminder_item ri WHERE ri.recipient_id = pg_temp.uid('olga')) = '11:provider,18:-'
          AND (SELECT count(DISTINCT ri.notice_id) = 1 FROM public.diseno_reminder_item ri
                WHERE ri.recipient_id = pg_temp.uid('olga')),
  '... the item of reminder 11 keeps its five keys; the item of reminder 18 adds reminder_no, when and fecha; both items recorded with the row');
SELECT public.diseno_sweep(50);
SELECT ok((SELECT count(*) = 1 FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_recordatorios' AND n.recipient_id = pg_temp.uid('olga'))
          AND (SELECT count(*) = 2 FROM public.diseno_reminder_item ri WHERE ri.recipient_id = pg_temp.uid('olga'))
          AND public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'olga', 'day:%')).id) = 'send',
  '... a second run writes no second row that day; the row may be sent');

-- ---------------------------------------------------------------------------
-- 7. Row 29: the change of the person a cargo (14)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE before29 ON COMMIT DROP AS
  SELECT p.id, p.state, p.revision FROM public.diseno_promesa p WHERE p.diseno_id IN (pg_temp.k('d5'), pg_temp.k('d1C'));
INSERT INTO k SELECT 'asgM', a.id FROM public.diseno_assignment a WHERE a.course_year_id = pg_temp.k('5A') AND a.is_active;
SELECT is(pg_temp.q('ana', format('SELECT public.diseno_assign(%L, %L, NULL, %L)::text',
                                  pg_temp.k('SYA'), pg_temp.k('5A'), pg_temp.uid('tomas'))) LIKE 'ERR:%',
  false, 'Ana gives the 5 BASICO A to Tomás in the confirmed year (the setting passes the promesas)');
INSERT INTO k SELECT 'asgT', a.id FROM public.diseno_assignment a WHERE a.course_year_id = pg_temp.k('5A') AND a.is_active;
SELECT ok((SELECT bool_and(p.state = b.state AND p.revision = b.revision + 1 AND p.contraparte_id = pg_temp.uid('lucia'))
             FROM public.diseno_promesa p JOIN before29 b ON b.id = p.id WHERE p.diseno_id = pg_temp.k('d5'))
          AND (SELECT count(*) = 4 AND bool_and(h.actor_kind = 'system' AND h.from_state = h.to_state
                                                AND h.actor_id = pg_temp.uid('ana') AND h.comment IS NULL
                                                AND h.detail = jsonb_build_object('from_name', 'Marta Ríos',
                                                                                  'to_name', 'Tomás Vera',
                                                                                  'assignment_id', pg_temp.k('asgT')))
                 FROM public.diseno_promesa_act h
                WHERE h.act = 'cambio_a_cargo' AND h.diseno_id = pg_temp.k('d5'))
          AND (SELECT d.chosen_contraparte_id IS NULL FROM public.diseno d WHERE d.id = pg_temp.k('d5')),
  'row 29 (passes): its four open promesas keep their state and contraparte, the revision raised by 1, one system history row each; the chosen contraparte untouched');
SELECT is(pg_temp.told('diseno_cambio_a_cargo', 'cargo:' || pg_temp.k('asgT')),
  pg_temp.sorted(ARRAY['irene', 'marta', 'tomas']
                 || ARRAY(SELECT i.p FROM ids i WHERE i.id = public.diseno_resolve_contraparte(pg_temp.k('d5'))
                                                  AND i.p NOT IN ('irene', 'marta', 'tomas'))),
  'event 22, once: the new person, the earlier person, the contraparte resolved now and the collaborator; never Ana');
SELECT is((SELECT string_agg(i.p || '=' || (n.payload ->> 'to') || '/' || n.entitlement || '/' || n.channel || '/'
                             || (n.payload ->> 'path'), ',' ORDER BY i.p)
             FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
            WHERE n.event_type = 'diseno_cambio_a_cargo' AND n.occurrence = 'cargo:' || pg_temp.k('asgT')
              AND i.p IN ('irene', 'marta', 'tomas')),
  'irene=collaborator/collaborator/notice/' || '/diseno/' || pg_temp.k('d5')
  || ',marta=anterior/former_a_cargo/notice_email//dashboard'
  || ',tomas=nueva/a_cargo/notice_email//diseno/' || pg_temp.k('d5'),
  '... each with its part, entitlement, channel and path; Marta, with nothing of Diseño 2027 left, is sent to the start page');
SELECT ok(NOT public.diseno_home_has_anything_for(pg_temp.uid('marta'))
          AND public.diseno_home_has_anything_for(pg_temp.uid('tomas')),
  '... because her Diseño 2027 home is now empty (not found), while Tomás''s has the course');
SELECT is(pg_temp.q_all(ARRAY['marta','carla','hugo'], $q$
    SELECT concat_ws('|', public.diseno_return_to_panel()::text, public.diseno_return_to_panel(pg_temp.k('d5'))::text,
                     public.diseno_return_to_panel(pg_temp.k('M1'))::text, public.diseno_return_to_panel(pg_temp.k('Q1'))::text,
                     public.diseno_return_to_panel(gen_random_uuid())::text) $q$),
  ARRAY['marta:true|true|true|false|false', 'carla:false|false|false|false|false', 'hugo:false|false|false|false|false'],
  'S70: only the former owner receives a neutral destination for her own previous course and promesa');
SELECT ok((pg_temp.nrow('diseno_cambio_a_cargo', 'marta', 'cargo:%')).entitlement_ref = pg_temp.k('asgM')::text
          AND (pg_temp.nrow('diseno_cambio_a_cargo', 'marta', 'cargo:%')).payload ->> 'new_name' = 'Tomás Vera'
          AND (pg_temp.nrow('diseno_cambio_a_cargo', 'marta', 'cargo:%')).payload ->> 'earlier_name' = 'Marta Ríos'
          AND public.diseno_notice_check((pg_temp.nrow('diseno_cambio_a_cargo', 'marta', 'cargo:%')).id) = 'send'
          AND public.diseno_notice_check(public.diseno_notice_enqueue(
                920301, 22::smallint, 'diseno_cambio_a_cargo', 'cargo:prueba', pg_temp.uid('tomas'), 'notice_email',
                'former_a_cargo', pg_temp.k('asgT')::text, '{}'::jsonb, false)) = 'lost:former_a_cargo',
  'former_a_cargo: the earlier person''s notice names the ended assignment and is sent; one naming an active assignment is lost');
SELECT is(ARRAY[pg_temp.act('tomas', 'M1', 'avance', '{"texto": "Retomo el trabajo de Marta"}'::jsonb),
                pg_temp.act('marta', 'M1', 'avance', '{"texto": "Sigo yo"}'::jsonb)],
  ARRAY['state=prometida', '55000:invalid_transition'],
  '... Tomás now acts as the realizador; Marta no longer does');
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'cargo_change_passes_promesas';
-- Diego keeps a part after the change: he collaborates on the 5 BASICO A.
INSERT INTO public.diseno_collaborator (diseno_id, school_id, year, person_id, person_name, added_by, added_by_name)
VALUES (pg_temp.k('d5'), 920301, 2027, pg_temp.uid('diego'), 'Diego Lara', pg_temp.uid('tomas'), 'Tomás Vera');
INSERT INTO k SELECT 'asgD', a.id FROM public.diseno_assignment a WHERE a.course_year_id = pg_temp.k('1C') AND a.is_active;
SELECT is(pg_temp.q('ana', format('SELECT public.diseno_assign(%L, %L, NULL, %L)::text',
                                  pg_temp.k('SYA'), pg_temp.k('1C'), pg_temp.uid('carla'))) LIKE 'ERR:%',
  false, 'with the setting off, Ana gives the 1 BASICO C to Carla');
INSERT INTO k SELECT 'asgC', a.id FROM public.diseno_assignment a WHERE a.course_year_id = pg_temp.k('1C') AND a.is_active;
SELECT ok((SELECT bool_and(p.state = 'revocada' AND p.final_realizador_key = pg_temp.uid('diego')
                           AND p.final_realizador_id = pg_temp.uid('diego') AND p.final_realizador_name = 'Diego Lara'
                           AND p.final_community_ids = ARRAY[pg_temp.k('C2')] AND p.closed_at IS NOT NULL
                           AND p.revision = b.revision + 1)
             FROM public.diseno_promesa p JOIN before29 b ON b.id = p.id
            WHERE p.id IN (pg_temp.k('Q1'), pg_temp.k('Q3'), pg_temp.k('Q4')))
          AND (SELECT count(*) = 3 AND bool_and(h.to_state = 'revocada' AND h.actor_kind = 'system'
                                                AND h.comment = 'Cambió la persona a cargo del curso'
                                                AND h.detail ->> 'to_name' = 'Carla Núñez')
                 FROM public.diseno_promesa_act h
                WHERE h.act = 'cambio_a_cargo' AND h.promesa_id IN (pg_temp.k('Q1'), pg_temp.k('Q3'), pg_temp.k('Q4')))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_terms t WHERE t.promesa_id = pg_temp.k('Q3') AND t.status = 'proposed')
          AND (SELECT t.status = 'abandoned' FROM public.diseno_promesa_terms t WHERE t.promesa_id = pg_temp.k('Q3') AND t.terms_no = 2),
  'row 29 (revokes): the promesas already made are revoked, frozen to Diego and his community, with the comment; the open renegotiation is abandoned');
SELECT ok((SELECT p.state = 'borrador' AND p.final_realizador_key IS NULL FROM public.diseno_promesa p WHERE p.id = pg_temp.k('Q2'))
          AND (SELECT count(*) = 1 FROM public.diseno_promesa_act h
                WHERE h.act = 'cambio_a_cargo' AND h.promesa_id = pg_temp.k('Q2') AND h.to_state = 'borrador'),
  '... a draft is never revoked (its text would open to the audience): it passes to Carla');
SELECT is(pg_temp.told('diseno_cambio_a_cargo', 'cargo:' || pg_temp.k('asgC')),
  pg_temp.sorted(ARRAY['carla', 'diego']
                 || ARRAY(SELECT i.p FROM ids i WHERE i.id = public.diseno_resolve_contraparte(pg_temp.k('d1C'))
                                                  AND i.p NOT IN ('carla', 'diego'))),
  '... event 22 once: Carla, Diego and the contraparte resolved now');
SELECT is((SELECT string_agg(i.p || '=' || (n.payload ->> 'to') || '/' || n.entitlement || '/' || (n.payload ->> 'path'),
                             ',' ORDER BY i.p)
             FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
            WHERE n.event_type = 'diseno_cambio_a_cargo' AND n.occurrence = 'cargo:' || pg_temp.k('asgC')
              AND i.p IN ('carla', 'diego')),
  'carla=nueva/a_cargo//diseno/' || pg_temp.k('d1C') || ',diego=anterior/former_a_cargo//diseno',
  '... Diego, who still collaborates on another course, keeps the link to the Diseño 2027 home');
SELECT ok(public.diseno_home_has_anything_for(pg_temp.uid('diego'))
          AND public.diseno_notice_check((pg_temp.nrow('diseno_cambio_a_cargo', 'diego', 'cargo:%')).id) = 'send',
  '... his home still has that collaboration; his notice is sent');
UPDATE public.diseno_setting SET value = 'true'::jsonb WHERE key = 'cargo_change_passes_promesas';

-- ---------------------------------------------------------------------------
-- 8. A switched-off school gets nothing (6)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.act('hugo', 'MB', 'avance', '{"texto": "x"}'::jsonb),
                pg_temp.act('hana', 'MB', 'aceptar_renegociacion')],
  ARRAY['P0002:not_found', 'P0002:not_found'], 'school B is off: every act answers as for a promesa that is not theirs');
SELECT ok(pg_temp.view_as('hugo', 'MB') IS NULL AND pg_temp.esp_as('hana') = '[]'::jsonb
          AND NOT public.diseno_esperan_any_for(pg_temp.uid('hana')),
  '... no page, nothing waits');
UPDATE public.diseno_hito SET state = 'cumplimiento_declarado', declared_at = now() WHERE promesa_id = pg_temp.k('MB');
SELECT ok(pg_temp.esp_as('hana') = '[]'::jsonb AND NOT public.diseno_esperan_any_for(pg_temp.uid('hana'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder12_18_due('2027-12-02') u WHERE u.school_id = 920302),
  '... even a declared hito does not wait for its contraparte; no reminder is due');
-- A replacement written in school B in this transaction, as the assign act
-- would: row 29 does nothing for a switched-off school.
UPDATE public.diseno_assignment SET is_active = false, ended_at = now(), end_reason = 'replaced'
 WHERE course_year_id = pg_temp.k('B5') AND is_active;
INSERT INTO public.diseno_assignment (school_year_id, school_id, year, course_year_id, person_id, person_key, person_name)
VALUES (pg_temp.k('SYB'), 920302, 2027, pg_temp.k('B5'), pg_temp.uid('hana'), pg_temp.uid('hana'), 'Hana Ríos');
INSERT INTO public.diseno_ground_log (school_id, year, act, course_year_id, subject_person_key, actor_name, detail)
SELECT 920302, 2027, 'assign', pg_temp.k('B5'), pg_temp.uid('hana'), 'Prueba',
       jsonb_build_object('assignment', (SELECT a.id FROM public.diseno_assignment a WHERE a.course_year_id = pg_temp.k('B5') AND a.is_active),
                          'replaced', (SELECT a.id FROM public.diseno_assignment a WHERE a.course_year_id = pg_temp.k('B5')
                                                                                     AND NOT a.is_active));
SELECT pg_temp.setmark('off');
SELECT public.diseno_on_cargo_change(920302, 2027::smallint, pg_temp.k('B5'), NULL);
SELECT ok(pg_temp.since('off') = 0
          AND (SELECT p.state = 'prometida' AND p.revision = 0 FROM public.diseno_promesa p WHERE p.id = pg_temp.k('MB')),
  '... row 29 writes nothing there: no history, no notice');
SELECT is(pg_temp.q('hugo', $q$
    SELECT (public.diseno_return_to_panel() OR public.diseno_return_to_panel(pg_temp.k('dB'))
            OR public.diseno_return_to_panel(pg_temp.k('MB')))::text $q$), 'false',
  'S72: even a former owner gets no destination for an inactive school');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_avance WHERE school_id = 920302)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 920302)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item WHERE school_id = 920302),
  '... school B has no avance, no notice and no reminder item');

-- ---------------------------------------------------------------------------
-- 9. Deletions that work today keep working (12)
-- ---------------------------------------------------------------------------
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')),
  'deleting Marta''s profile (the author of avances) succeeds');
SELECT ok((SELECT count(*) >= 2 AND bool_and(a.author_id IS NULL AND a.author_name = 'Marta Ríos')
             FROM public.diseno_avance a WHERE a.promesa_id IN (pg_temp.k('M1'), pg_temp.k('M2'))
                                            AND a.author_name = 'Marta Ríos'),
  '... her avances keep her name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('lucia')),
  'deleting Lucía''s profile (who answered them) succeeds');
SELECT ok((SELECT a.answered_by IS NULL AND a.answered_by_name = 'Lucía Mena' AND a.answer_text = 'Muy bien, sigamos'
             FROM public.diseno_avance a WHERE a.id = pg_temp.k('AV1')),
  '... the answer keeps her name');
SELECT lives_ok(format('DELETE FROM public.school_course_structure WHERE id = %L', pg_temp.k('ST5')),
  'deleting today''s 5 BASICO A succeeds');
SELECT ok((SELECT cy.legacy_course_id IS NULL FROM public.diseno_course_year cy WHERE cy.id = pg_temp.k('5A'))
          AND EXISTS (SELECT 1 FROM public.diseno_avance a WHERE a.promesa_id = pg_temp.k('M1')),
  '... the 2027 course keeps its key; the avances stay');
SELECT lives_ok(format('DELETE FROM public.growth_communities WHERE id = %L', pg_temp.k('C2')),
  'deleting Diego''s community succeeds');
SELECT ok((SELECT p.state = 'revocada' AND p.final_community_ids = ARRAY[pg_temp.k('C2')]
             FROM public.diseno_promesa p WHERE p.id = pg_temp.k('Q1')),
  '... the revoked promesa keeps the community it was frozen with');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920301', 'deleting school A succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_avance WHERE school_id = 920301)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa WHERE school_id = 920301)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item WHERE school_id = 920301),
  '... its avances, promesas and reminder items went with it');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920302', 'deleting school B succeeds');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920303', 'deleting school C succeeds');

SELECT * FROM finish();
ROLLBACK;
