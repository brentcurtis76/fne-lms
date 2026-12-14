-- =============================================================================
-- 204-diseno-closing.sql — Diseño 2027, release 4, part 2: migration
-- 20261214100100_diseno_closing.sql.
--
--   0. catalog: the four new tables (row security, rules, grants,
--      references, unique keys, the identity guard), who may execute each
--      new or replaced function, the fixed search paths, the state table
--      unchanged
--   1. row 18 and the open-hito guard (R4-DECISIONS doubt 12); event 19
--      declarado; «Esperan tu respuesta»
--   2. row 20: satisfacción; the freeze names the person a cargo; event 19
--      satisfaccion to the realizador and the audience
--   3. row 21, the reclamo and who reads it (R4-DECISIONS (f)); rows 22 to
--      24, reparación rounds; row 23's freeze; event 20; row 25 and
--      practica_taken; each closing act from a wrong state
--   4. row 19's date guard on both sides of today
--   5. reconocimientos, both values of audience_reconocimientos; a
--      surviving collaborator row refuses neither the person a cargo nor the
--      promesa's stored contraparte; a collaborator who is only also in
--      the audience stays refused
--   6. revocar writes the closing row
--   7. registro posterior, for a legado reader and for someone who is not
--   8. S17: the closings of 2027 read from a 2028 diseño
--   9. a switched-off school gets nothing from any new function
--  10. deleting people, a course, a community and the schools succeeds
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(100);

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
  PERFORM tests.authenticate_as('d27c_' || p);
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
-- The page of a promesa, «Esperan tu respuesta» and the closings of the year
-- before, as a person reads them.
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
CREATE OR REPLACE FUNCTION pg_temp.leg(who text, dk text) RETURNS jsonb AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  v := public.diseno_legado_cierres(pg_temp.k(dk));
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
-- The acts the page offers a person (sorted), and whether it offers one.
CREATE OR REPLACE FUNCTION pg_temp.puede(who text, pk text) RETURNS text[] AS $$
  SELECT pg_temp.sorted(ARRAY(SELECT x ->> 'act'
                                FROM jsonb_array_elements(COALESCE(pg_temp.view_as(who, pk) -> 'puede', '[]'::jsonb)) x));
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.has_act(who text, pk text, a text) RETURNS boolean AS $$
  SELECT a = ANY (pg_temp.puede(who, pk));
$$ LANGUAGE sql;
-- What the page of a promesa gives a person: none, the promesa without its
-- reclamo, or the promesa with its reclamo.
CREATE OR REPLACE FUNCTION pg_temp.sees(who text, pk text) RETURNS text AS $$
  SELECT CASE WHEN z.v IS NULL THEN 'none' WHEN jsonb_typeof(z.v -> 'reclamo') = 'object' THEN 'reclamo' ELSE 'promesa' END
    FROM (SELECT pg_temp.view_as(who, pk) AS v) z;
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
-- '<sqlstate>:<message>'. actk also stores the new promesa (row 25) under a
-- name.
CREATE OR REPLACE FUNCTION pg_temp.actk(who text, pk text, a text, pl jsonb, newk text) RETURNS text AS $$
DECLARE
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
  IF newk IS NOT NULL THEN
    INSERT INTO k VALUES (newk, (v ->> 'nueva_promesa_id')::uuid);
  END IF;
  RETURN 'state=' || (v ->> 'state');
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.act(who text, pk text, a text, pl jsonb DEFAULT '{}'::jsonb) RETURNS text AS $$
  SELECT pg_temp.actk(who, pk, a, pl, NULL);
$$ LANGUAGE sql;
-- A reconocimiento: 'ok' or '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.rk(who text, pk text, hk text, txt text) RETURNS text AS $$
DECLARE
  v uuid;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_reconocimiento_add(pg_temp.k(pk), pg_temp.k(hk), txt);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN CASE WHEN v IS NULL THEN '<null>' ELSE 'ok' END;
END;
$$ LANGUAGE plpgsql;
-- Row 19 from «En renegociación»: the answer, the open terms left, the
-- renegotiations abandoned.
CREATE OR REPLACE FUNCTION pg_temp.reclamo_r(who text, pk text) RETURNS text AS $$
DECLARE
  r text;
BEGIN
  r := pg_temp.act(who, pk, 'abrir_reclamo', '{"texto": "No llegó lo prometido"}'::jsonb);
  RETURN r || '|' || (SELECT count(*) FROM public.diseno_promesa_terms t
                       WHERE t.promesa_id = pg_temp.k(pk) AND t.status IN ('editing', 'proposed'))::text
           || '|' || (SELECT count(*) FROM public.diseno_promesa_terms t
                       WHERE t.promesa_id = pg_temp.k(pk) AND t.kind = 'renegotiation' AND t.status = 'abandoned')::text;
END;
$$ LANGUAGE plpgsql;
-- The recipients (scenario names) of the ledger rows of one event and
-- occurrence; one ledger row.
CREATE OR REPLACE FUNCTION pg_temp.told(t text, occ text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                WHERE n.event_type = t AND n.occurrence = occ ORDER BY i.p COLLATE "C");
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nrow(t text, who text, occ text) RETURNS public.diseno_notice AS $$
  SELECT n FROM public.diseno_notice n
   WHERE n.event_type = t AND n.recipient_id = pg_temp.uid(who) AND n.occurrence = occ
   ORDER BY n.created_at DESC, n.id LIMIT 1;
$$ LANGUAGE sql;
-- A ledger row as 'channel/entitlement/kind/to/event_no'.
CREATE OR REPLACE FUNCTION pg_temp.nshape(t text, who text, occ text) RETURNS text AS $$
  SELECT n.channel || '/' || n.entitlement || '/' || COALESCE(n.payload ->> 'kind', '-') || '/'
         || COALESCE(n.payload ->> 'to', '-') || '/' || n.event_no::text
    FROM public.diseno_notice n
   WHERE n.event_type = t AND n.recipient_id = pg_temp.uid(who) AND n.occurrence = occ;
$$ LANGUAGE sql;
-- Everything an act may write: history rows, ledger rows and the rows of the
-- four new tables.
CREATE OR REPLACE FUNCTION pg_temp.written() RETURNS bigint AS $$
  SELECT (SELECT count(*) FROM public.diseno_promesa_act) + (SELECT count(*) FROM public.diseno_notice)
       + (SELECT count(*) FROM public.diseno_promesa_closing) + (SELECT count(*) FROM public.diseno_reclamo)
       + (SELECT count(*) FROM public.diseno_reparacion) + (SELECT count(*) FROM public.diseno_reconocimiento);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.setmark(nm text) RETURNS void AS $$
  INSERT INTO mark VALUES (nm, pg_temp.written()) ON CONFLICT (name) DO UPDATE SET n = EXCLUDED.n;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.since(nm text) RETURNS bigint AS $$
  SELECT pg_temp.written() - (SELECT n FROM mark WHERE name = nm);
$$ LANGUAGE sql;
-- The payload of a complete «Declarar cumplimiento».
CREATE OR REPLACE FUNCTION pg_temp.cump() RETURNS jsonb AS $$
  SELECT jsonb_build_object(
    'nivel_alcanzado', 3,
    'evidence_links', jsonb_build_array(jsonb_build_object('url', 'https://example.test/evidencia')),
    'material_legado', jsonb_build_array(jsonb_build_object('url', 'https://example.test/material',
                                                            'label', 'Pauta de rúbricas')),
    'que_funciono', 'Las rúbricas compartidas',
    'que_no_funciono', 'El tiempo de revisión',
    'que_recomiendo', 'Empezar en marzo');
$$ LANGUAGE sql;
-- A reparación of a promesa by round.
CREATE OR REPLACE FUNCTION pg_temp.rep(pk text, rnd integer) RETURNS uuid AS $$
  SELECT r.id FROM public.diseno_reparacion r WHERE r.promesa_id = pg_temp.k(pk) AND r.round_no = rnd;
$$ LANGUAGE sql;
-- A promesa written directly as the owner, in a state: its terms 1 (agreed
-- from «Prometida» on), a condición per provider («Cuenta conmigo») and the
-- hitos given as [{key, nombre, mes, fin, state}].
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
       'cuenta_conmigo', now(), 1, 'Apoyo de ' || w, pg_temp.uid(w));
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
-- their built defaults (20261211100000), changing audience_reconocimientos and ruta_level_readers for a check, and
-- the state table diseno_transition (20261213100200), through the promesa functions and in its checks, so it writes
-- those rows as the migrations do, each only when it is missing. On a database built from the migrations the rows
-- are there and these statements write nothing.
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
-- 0. Catalog (23)
-- ---------------------------------------------------------------------------
SELECT tests.rls_enabled('public', 'diseno_promesa_closing');
SELECT tests.rls_enabled('public', 'diseno_reclamo');
SELECT tests.rls_enabled('public', 'diseno_reparacion');
SELECT tests.rls_enabled('public', 'diseno_reconocimiento');
CREATE TEMP TABLE tb ON COMMIT DROP AS
  SELECT unnest(ARRAY['diseno_promesa_closing', 'diseno_reclamo', 'diseno_reparacion', 'diseno_reconocimiento']) AS t;
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s:%s:%s', p.polrelid::regclass, p.polname, p.polcmd, p.polpermissive,
                                     p.polroles::regrole[]::text)
                         FROM pg_policy p WHERE p.polrelid IN (SELECT ('public.' || tb.t)::regclass FROM tb))),
  pg_temp.sorted(ARRAY[
    'diseno_promesa_closing:diseno_promesa_closing_read:r:t:{authenticated}',
    'diseno_promesa_closing:forced_password_change_guard:*:f:{authenticated}',
    'diseno_reclamo:diseno_reclamo_read:r:t:{authenticated}',
    'diseno_reclamo:forced_password_change_guard:*:f:{authenticated}',
    'diseno_reparacion:diseno_reparacion_read:r:t:{authenticated}',
    'diseno_reparacion:forced_password_change_guard:*:f:{authenticated}',
    'diseno_reconocimiento:diseno_reconocimiento_read:r:t:{authenticated}',
    'diseno_reconocimiento:forced_password_change_guard:*:f:{authenticated}']),
  'the four tables: one SELECT rule for authenticated each, and the forced-password-change guard');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s', c.relname,
                                     CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, a.privilege_type)
                         FROM pg_class c, aclexplode(c.relacl) a
                        WHERE c.oid IN (SELECT ('public.' || tb.t)::regclass FROM tb)
                          AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))),
  pg_temp.sorted(ARRAY['diseno_promesa_closing:authenticated:SELECT', 'diseno_reclamo:authenticated:SELECT',
                       'diseno_reparacion:authenticated:SELECT', 'diseno_reconocimiento:authenticated:SELECT']),
  'the four tables: SELECT to authenticated, nothing else to any API role (no browser role writes them)');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)
                         FROM pg_constraint c
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                        WHERE c.contype = 'f' AND c.conrelid IN (SELECT ('public.' || tb.t)::regclass FROM tb))),
  pg_temp.sorted(ARRAY[
    'diseno_promesa_closing.promesa_id>diseno_promesa:c', 'diseno_promesa_closing.school_id>schools:c',
    'diseno_reclamo.opened_by>profiles:n', 'diseno_reclamo.promesa_id>diseno_promesa:c', 'diseno_reclamo.school_id>schools:c',
    'diseno_reparacion.promesa_id>diseno_promesa:c', 'diseno_reparacion.proposed_by>profiles:n',
    'diseno_reparacion.reclamo_id>diseno_reclamo:c', 'diseno_reparacion.school_id>schools:c',
    'diseno_reconocimiento.author_id>profiles:n', 'diseno_reconocimiento.promesa_id>diseno_promesa:c',
    'diseno_reconocimiento.school_id>schools:c']),
  'the school, the promesa (and the reclamo) CASCADE; the people SET NULL; nothing references a course, a community or a registro');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT c.conname::text FROM pg_constraint c
                        WHERE c.contype = 'u' AND c.conrelid IN (SELECT ('public.' || tb.t)::regclass FROM tb))),
  ARRAY['diseno_reclamo_once', 'diseno_reparacion_one_pending', 'diseno_reparacion_round_once'],
  'one reclamo per promesa; one round number and one pending reparación per reclamo (unique keys in the tables)');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s', t.tgrelid::regclass, t.tgname) FROM pg_trigger t
                        WHERE t.tgrelid IN (SELECT ('public.' || tb.t)::regclass FROM tb) AND NOT t.tgisinternal)),
  pg_temp.sorted(ARRAY['diseno_promesa_closing:diseno_promesa_closing_identity', 'diseno_reclamo:diseno_reclamo_identity',
                       'diseno_reparacion:diseno_reparacion_identity', 'diseno_reconocimiento:diseno_reconocimiento_identity']),
  'the four tables: the identity guard');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean, secdef boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_cumplimiento_blocked(uuid)',                                false, false, true),
  ('public.diseno_sees_reclamo_for(uuid, uuid)',                              false, false, true),
  ('public.diseno_sees_reclamo(uuid)',                                        true,  false, true),
  ('public.diseno_recognise_allowed_for(uuid, uuid)',                         false, false, true),
  ('public.diseno_can_recognise_for(uuid, uuid, uuid)',                       false, false, true),
  ('public.diseno_registro_posterior_for(uuid, uuid)',                        false, false, true),
  ('public.diseno_registro_posterior(uuid)',                                  true,  false, true),
  ('public.diseno_legado_cierres(uuid)',                                      true,  false, true),
  ('public.diseno_reconocimiento_add(uuid, uuid, text)',                      true,  false, true),
  ('public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb)',       true,  false, true),
  ('public.diseno_promesa_view(uuid)',                                        true,  false, true),
  ('public.diseno_esperan_respuesta()',                                       true,  false, true),
  ('public.diseno_esperan_any_for(uuid)',                                     false, false, true);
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
-- Fixtures (as postgres). School A (920401) on, school B (920402) off,
-- school C (920403) on, its year that of a date twenty days ahead; school D
-- (920404) on, its year that of yesterday (from 2027 on).
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27c_' || p, 'd27c-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'marta', 'tomas', 'raul', 'lucia', 'diego', 'irene', 'bruno', 'carla',
                  'hugo', 'hana', 'olga', 'nina', 'luis', 'sara', 'pia']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('marta', 'Marta Ríos'), ('tomas', 'Tomás Vera'), ('raul', 'Raúl Pinto'),
  ('lucia', 'Lucía Mena'), ('diego', 'Diego Lara'), ('irene', 'Irene Soto'), ('bruno', 'Bruno Lagos'),
  ('carla', 'Carla Núñez'), ('hugo', 'Hugo Sáez'), ('hana', 'Hana Ríos'), ('olga', 'Olga Ruiz'),
  ('nina', 'Nina Castro'), ('luis', 'Luis Mora'), ('sara', 'Sara Ibáñez'), ('pia', 'Pía Rojas')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (920401, 'D27C Colegio Los Aromos (pgTAP 204)'),
  (920402, 'D27C Escuela El Maitén (pgTAP 204)'),
  (920403, 'D27C Liceo Las Brisas (pgTAP 204)'),
  (920404, 'D27C Colegio El Roble (pgTAP 204)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES
  (920401, true), (920402, false), (920403, true), (920404, true);
-- C1: Marta, Tomás, Raúl. C2: Diego, led by Lucía. Irene, Bruno and Carla
-- have no community.
INSERT INTO public.growth_communities (id, school_id, name) VALUES
  ('20400000-0000-4000-8000-0000000000c1', 920401, 'D27C Comunidad Uno (pgTAP 204)'),
  ('20400000-0000-4000-8000-0000000000c2', 920401, 'D27C Comunidad Dos (pgTAP 204)');
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, c::uuid, true FROM (VALUES
  ('ana',   'equipo_directivo', 920401, NULL),
  ('marta', 'docente',          920401, '20400000-0000-4000-8000-0000000000c1'),
  ('tomas', 'docente',          920401, '20400000-0000-4000-8000-0000000000c1'),
  ('raul',  'docente',          920401, '20400000-0000-4000-8000-0000000000c1'),
  ('lucia', 'lider_comunidad',  920401, '20400000-0000-4000-8000-0000000000c2'),
  ('diego', 'docente',          920401, '20400000-0000-4000-8000-0000000000c2'),
  ('irene', 'docente',          920401, NULL),
  ('bruno', 'docente',          920401, NULL),
  ('carla', 'docente',          920401, NULL),
  ('hugo',  'docente',          920402, NULL),
  ('hana',  'docente',          920402, NULL),
  ('olga',  'docente',          920403, NULL),
  ('nina',  'equipo_directivo', 920403, NULL),
  ('pia',   'docente',          920403, NULL),
  ('luis',  'docente',          920404, NULL),
  ('sara',  'equipo_directivo', 920404, NULL)) v(p, r, s, c);

INSERT INTO k VALUES
  ('C1', '20400000-0000-4000-8000-0000000000c1'), ('C2', '20400000-0000-4000-8000-0000000000c2'),
  ('SYA', '20400000-0000-4000-8000-0000000270a0'), ('SYB', '20400000-0000-4000-8000-0000000270b0'),
  ('SYC', '20400000-0000-4000-8000-0000000270c0'), ('SYD', '20400000-0000-4000-8000-0000000270d0'),
  ('SY28', '20400000-0000-4000-8000-0000000280a0'),
  ('5A', '20400000-0000-4000-8000-0000000275a0'), ('1C', '20400000-0000-4000-8000-0000000271c0'),
  ('B5', '20400000-0000-4000-8000-0000000275f0'), ('SC', '20400000-0000-4000-8000-0000000273c0'),
  ('SD', '20400000-0000-4000-8000-0000000273d0'), ('5A28', '20400000-0000-4000-8000-0000000285a0'),
  ('d5', '20400000-0000-4000-8000-000000000d05'), ('d1C', '20400000-0000-4000-8000-000000000d01'),
  ('dB', '20400000-0000-4000-8000-000000000db5'), ('dC', '20400000-0000-4000-8000-000000000dc5'),
  ('dD', '20400000-0000-4000-8000-000000000dd5'), ('d5_28', '20400000-0000-4000-8000-000000028d05'),
  ('CTX', '20400000-0000-4000-8000-0000000000a0'), ('ST5', '20400000-0000-4000-8000-0000000005a0'),
  ('H1', '20400000-0000-4000-8000-0000000000e1'), ('H2', '20400000-0000-4000-8000-0000000000e2'),
  ('HX', '20400000-0000-4000-8000-0000000000ef'),
  ('TE', '20400000-0000-4000-8000-00000000e001'), ('SN', '20400000-0000-4000-8000-00000000f001'),
  ('MOD1', '20400000-0000-4000-8000-000000000a01'), ('MOD2', '20400000-0000-4000-8000-000000000a02'),
  ('I1', '20400000-0000-4000-8000-000000000b01'), ('I2', '20400000-0000-4000-8000-000000000b02'),
  ('SN2', '20400000-0000-4000-8000-00000000f002'),
  ('MOD1b', '20400000-0000-4000-8000-000000000a03'), ('MOD2b', '20400000-0000-4000-8000-000000000a04');
-- School C's year: that of the date twenty days from today (Chile); school
-- D's: that of yesterday, and yesterday as its promesa's date when it is a
-- date from 2027 on (none is while the test runs in 2026: the side after the
-- date is then skipped, said so in the output).
CREATE TEMP TABLE yc ON COMMIT DROP AS
  SELECT z.y, GREATEST(z.d, make_date(z.y, 1, 1)) AS f
    FROM (SELECT GREATEST(2027, EXTRACT(year FROM (now() AT TIME ZONE 'America/Santiago')::date + 20))::smallint AS y,
                 (now() AT TIME ZONE 'America/Santiago')::date + 20 AS d) z;
CREATE TEMP TABLE yp ON COMMIT DROP AS
  SELECT GREATEST(2027, EXTRACT(year FROM z.d))::smallint AS y,
         CASE WHEN EXTRACT(year FROM z.d) >= 2027 THEN z.d END AS f
    FROM (SELECT (now() AT TIME ZONE 'America/Santiago')::date - 1 AS d) z;

INSERT INTO public.ab_grades (id, name, sort_order) VALUES (920490, 'Grade 204 quinto', 920490);
-- Today's 5 BASICO A of school A (the 2027 course's legacy key, where its
-- registros live; and so that deleting a course can be tried).
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, implementation_year_2026, period_system)
VALUES (pg_temp.k('CTX'), 920401, 300, ARRAY['5_basico'], '{"5_basico": 1}', 2, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  (pg_temp.k('ST5'), 920401, pg_temp.k('CTX'), '5_basico', 920490, '5 BASICO A');

INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  (pg_temp.k('SYA'), 920401, 2027, 300, ARRAY['1_basico', '5_basico'], '{"1_basico": 1, "5_basico": 1}', 'semestral', 3,
   true, 'confirmed', '{}', now()),
  (pg_temp.k('SYB'), 920402, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2, true, 'confirmed', '{}', now()),
  (pg_temp.k('SYC'), 920403, (SELECT y FROM yc), 200, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 3, true,
   'confirmed', '{}', now()),
  (pg_temp.k('SYD'), 920404, (SELECT y FROM yp), 200, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 3, true,
   'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition, legacy_course_key,
   legacy_course_id, legacy_label)
VALUES
  (pg_temp.k('5A'), pg_temp.k('SYA'), 920401, 2027, '5_basico', '5 BASICO A', 920490, 'continues', pg_temp.k('ST5'),
   pg_temp.k('ST5'), '5 BASICO A'),
  (pg_temp.k('1C'), pg_temp.k('SYA'), 920401, 2027, '1_basico', '1 BASICO C', 920490, 'opens', NULL, NULL, NULL),
  (pg_temp.k('B5'), pg_temp.k('SYB'), 920402, 2027, '5_basico', '5 BASICO A', 920490, 'opens', NULL, NULL, NULL),
  (pg_temp.k('SC'), pg_temp.k('SYC'), 920403, (SELECT y FROM yc), '5_basico', '5 BASICO A', 920490, 'opens', NULL, NULL, NULL),
  (pg_temp.k('SD'), pg_temp.k('SYD'), 920404, (SELECT y FROM yp), '5_basico', '5 BASICO A', 920490, 'opens', NULL, NULL, NULL);
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT pg_temp.k(sy), s, yr, pg_temp.k(cy), NULL, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('SYA', 920401, 2027::smallint, '5A', 'marta', 'Marta Ríos'),
  ('SYA', 920401, 2027::smallint, '1C', 'diego', 'Diego Lara'),
  ('SYB', 920402, 2027::smallint, 'B5', 'hugo', 'Hugo Sáez'),
  ('SYC', 920403, (SELECT y FROM yc), 'SC', 'olga', 'Olga Ruiz'),
  ('SYD', 920404, (SELECT y FROM yp), 'SD', 'luis', 'Luis Mora')) v(sy, s, yr, cy, p, n);
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  (pg_temp.k('d5'),  920401, 2027, 'course', pg_temp.k('5A'), NULL, '5 BASICO A', 'job'),
  (pg_temp.k('d1C'), 920401, 2027, 'course', pg_temp.k('1C'), NULL, '1 BASICO C', 'job'),
  (pg_temp.k('dB'),  920402, 2027, 'course', pg_temp.k('B5'), NULL, '5 BASICO A', 'job'),
  (pg_temp.k('dC'),  920403, (SELECT y FROM yc), 'course', pg_temp.k('SC'), NULL, '5 BASICO A', 'job'),
  (pg_temp.k('dD'),  920404, (SELECT y FROM yp), 'course', pg_temp.k('SD'), NULL, '5 BASICO A', 'job');
-- Irene collaborates on Marta's diseño.
INSERT INTO public.diseno_collaborator (diseno_id, school_id, year, person_id, person_name, added_by, added_by_name)
VALUES (pg_temp.k('d5'), 920401, 2027, pg_temp.uid('irene'), 'Irene Soto', pg_temp.uid('marta'), 'Marta Ríos');

-- The promesas. Marta (5 BASICO A, Lucía contraparte): K1 made (one hito
-- closed, one open; its práctica is the module of the registros below), K2
-- made (Bruno named in a condición), K3 made, K4 revoked by the system (no
-- closing row). Hugo (school B, off): MB declared fulfilled. Olga (school
-- C, Nina contraparte): PC made, PCr in renegotiation, their date twenty
-- days away. Luis (school D, Sara contraparte): PD1 made, PD2 in
-- renegotiation, their date yesterday when that is a date from 2027 on.
SELECT pg_temp.mk('K1', 'd5', 'prometida', 'lucia', public.diseno_practica_key('evaluacion', 'Construcción de rúbricas'),
  '2027-11-30', ARRAY[]::text[],
  '[{"key": "H1", "nombre": "Primera aplicación", "mes": "2027-04-01", "fin": "2027-05-31", "state": "cerrado"},
    {"key": "H2", "nombre": "Muestra de trabajos", "mes": "2027-08-01", "fin": "2027-09-30"}]'::jsonb);
SELECT pg_temp.mk('K2', 'd5', 'prometida', 'lucia', 'evaluacion:k2', '2027-11-30', ARRAY['bruno'], '[]'::jsonb);
SELECT pg_temp.mk('K3', 'd5', 'prometida', 'lucia', 'evaluacion:k3', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('K4', 'd5', 'prometida', 'lucia', 'evaluacion:k4', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
UPDATE public.diseno_promesa
   SET state = 'revocada', final_realizador_key = pg_temp.uid('marta'), final_realizador_id = pg_temp.uid('marta'),
       final_realizador_name = 'Marta Ríos', final_community_ids = ARRAY[pg_temp.k('C1')],
       closed_at = now() - interval '1 day'
 WHERE id = pg_temp.k('K4');
SELECT public.diseno_promesa_log(pg_temp.k('K4'), 'cambio_a_cargo', NULL, 'system', 'prometida', 'revocada',
                                 'Cambió la persona a cargo del curso', '{}'::jsonb);
SELECT pg_temp.mk('MB', 'dB', 'cumplimiento_declarado', 'hana', 'evaluacion:mb', '2027-11-30', ARRAY[]::text[], '[]'::jsonb);
INSERT INTO public.diseno_promesa_closing
  (promesa_id, school_id, year, nivel_alcanzado, evidence_links, material_legado, que_funciono, que_no_funciono,
   que_recomiendo, declared_at)
VALUES (pg_temp.k('MB'), 920402, 2027, 2, '[{"url": "https://example.test/e"}]', '[{"url": "https://example.test/m", "label": "Pauta"}]',
        'Algo', 'Algo', 'Algo', now());
SELECT pg_temp.mk('PC', 'dC', 'prometida', 'nina', 'evaluacion:pc', (SELECT f FROM yc), ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('PCr', 'dC', 'en_renegociacion', 'nina', 'evaluacion:pcr', (SELECT f FROM yc), ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('PD1', 'dD', 'prometida', 'sara', 'evaluacion:pd1',
                  (SELECT COALESCE(f, make_date(y, 12, 31)) FROM yp), ARRAY[]::text[], '[]'::jsonb);
SELECT pg_temp.mk('PD2', 'dD', 'en_renegociacion', 'sara', 'evaluacion:pd2',
                  (SELECT COALESCE(f, make_date(y, 12, 31)) FROM yp), ARRAY[]::text[], '[]'::jsonb);
INSERT INTO public.diseno_promesa_terms (promesa_id, school_id, year, terms_no, kind, nivel_prometido, fecha, evidencia,
                                         reason, status)
VALUES
  (pg_temp.k('PCr'), 920403, (SELECT y FROM yc), 2, 'renegotiation', 3, make_date((SELECT y FROM yc), 12, 31),
   'Las rúbricas', 'Otro calendario', 'proposed'),
  (pg_temp.k('PD2'), 920404, (SELECT y FROM yp), 2, 'renegotiation', 3, make_date((SELECT y FROM yp), 12, 31),
   'Las rúbricas', 'Otro calendario', 'proposed');

-- The registros of today's 5 BASICO A (Evaluación): one completed before K1
-- was made (its level would be 4), one after (level 2). Each is of its own
-- snapshot of the template (204.1 and 204.2, the same modules by name), as
-- a course holds one live instance per snapshot
-- (assessment_instances_course_snapshot_active_key).
UPDATE public.diseno_promesa SET made_at = now() - interval '20 days' WHERE id = pg_temp.k('K1');
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  (pg_temp.k('TE'), 'evaluacion', '204.1', 'D27C Evaluación (pgTAP 204)', 'published', 920490);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('SN'), pg_temp.k('TE'), '204.1', jsonb_build_object('objectives', jsonb_build_array(jsonb_build_object(
     'id', gen_random_uuid(), 'name', 'Diseño de la evaluación', 'display_order', 1,
     'modules', jsonb_build_array(
       jsonb_build_object('id', pg_temp.k('MOD1'), 'name', 'Construcción de rúbricas', 'display_order', 1, 'indicators', '[]'::jsonb),
       jsonb_build_object('id', pg_temp.k('MOD2'), 'name', 'Retroalimentación oportuna', 'display_order', 2,
                          'indicators', '[]'::jsonb))))),
   '2026-02-01T12:00:00Z'),
  (pg_temp.k('SN2'), pg_temp.k('TE'), '204.2', jsonb_build_object('objectives', jsonb_build_array(jsonb_build_object(
     'id', gen_random_uuid(), 'name', 'Diseño de la evaluación', 'display_order', 1,
     'modules', jsonb_build_array(
       jsonb_build_object('id', pg_temp.k('MOD1b'), 'name', 'Construcción de rúbricas', 'display_order', 1, 'indicators', '[]'::jsonb),
       jsonb_build_object('id', pg_temp.k('MOD2b'), 'name', 'Retroalimentación oportuna', 'display_order', 2,
                          'indicators', '[]'::jsonb))))),
   '2026-06-01T12:00:00Z');
INSERT INTO public.assessment_instances
  (id, template_snapshot_id, school_id, course_structure_id, transformation_year, status, assigned_at, completed_at)
VALUES
  (pg_temp.k('I1'), pg_temp.k('SN'), 920401, pg_temp.k('ST5'), 2, 'completed', now() - interval '40 days',
   now() - interval '30 days'),
  (pg_temp.k('I2'), pg_temp.k('SN2'), 920401, pg_temp.k('ST5'), 2, 'completed', now() - interval '15 days',
   now() - interval '10 days');
INSERT INTO public.assessment_instance_results (instance_id, module_scores, calculated_at) VALUES
  (pg_temp.k('I1'), jsonb_build_array(jsonb_build_object('moduleId', pg_temp.k('MOD1'), 'moduleName', 'x', 'moduleScore', 100,
                                                         'moduleWeight', 1, 'indicators', '[]'::jsonb)),
   now() - interval '30 days'),
  (pg_temp.k('I2'), jsonb_build_array(jsonb_build_object('moduleId', pg_temp.k('MOD1b'), 'moduleName', 'x', 'moduleScore', 50,
                                                         'moduleWeight', 1, 'indicators', '[]'::jsonb),
                                      jsonb_build_object('moduleId', pg_temp.k('MOD2b'), 'moduleName', 'y', 'moduleScore', 100,
                                                         'moduleWeight', 1, 'indicators', '[]'::jsonb)),
   now() - interval '10 days');

-- ---------------------------------------------------------------------------
-- 1. Row 18 and the open-hito guard (9)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump()),
                pg_temp.has_act('marta', 'K1', 'declarar_cumplimiento')::text],
  ARRAY['55000:hitos_abiertos', 'false'],
  'R4-DECISIONS doubt 12 (narrower option, diseno_cumplimiento_blocked): while a hito of the terms in force is open, «Declarar cumplimiento» is refused and not offered');
UPDATE public.diseno_hito SET state = 'cerrado' WHERE terms_id = pg_temp.k('K1_t1') AND hito_key = pg_temp.k('H2');
SELECT is(pg_temp.has_act('marta', 'K1', 'declarar_cumplimiento'), true, '... once every hito is closed it is offered');
SELECT pg_temp.setmark('k1');
SELECT is(ARRAY[
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() || '{"expected_revision": null}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() - 'nivel_alcanzado'),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() || '{"nivel_alcanzado": 5}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() || '{"nivel_alcanzado": 2.5}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() || '{"evidence_links": []}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento',
                pg_temp.cump() || '{"evidence_links": [{"url": "http://example.test/x"}]}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() - 'material_legado'),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento',
                pg_temp.cump() || '{"material_legado": [{"url": "https://example.test/m"}]}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() || '{"que_no_funciono": "  "}'::jsonb),
    pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump() || jsonb_build_object('que_recomiendo', repeat('x', 4001))),
    pg_temp.act('lucia', 'K1', 'declarar_cumplimiento', pg_temp.cump()),
    pg_temp.act('diego', 'K1', 'declarar_cumplimiento', pg_temp.cump())],
  ARRAY['55000:stale', '22023:nivel_alcanzado_required', '22023:invalid_niveles', '22023:invalid_niveles',
        '22023:links_required', '22023:invalid_links', '22023:material_required', '22023:invalid_links',
        '22023:texts_required', '22023:text_too_long', '55000:invalid_transition', 'P0002:not_found'],
  'row 18 refusals: the revision is required; the level 0 to 4, evidence and material de legado (each with its line) and the three texts are required; by the contraparte refused; for a person who does not read it, as for one that does not exist');
SELECT is(pg_temp.since('k1'), 0::bigint, '... each refusal writes nothing');
SELECT is(pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump()), 'state=cumplimiento_declarado',
  'row 18: Marta declares K1 fulfilled');
SELECT ok((SELECT c.nivel_alcanzado = 3 AND c.evidence_links = '[{"url": "https://example.test/evidencia"}]'::jsonb
                  AND c.material_legado = '[{"url": "https://example.test/material", "label": "Pauta de rúbricas"}]'::jsonb
                  AND c.que_funciono = 'Las rúbricas compartidas' AND c.que_no_funciono = 'El tiempo de revisión'
                  AND c.que_recomiendo = 'Empezar en marzo' AND c.declared_at IS NOT NULL AND c.satisfaccion_at IS NULL
                  AND c.revoke_reason IS NULL AND c.school_id = 920401 AND c.year = 2027
             FROM public.diseno_promesa_closing c WHERE c.promesa_id = pg_temp.k('K1'))
          AND (SELECT h.comment IS NULL AND h.actor_kind = 'realizador' AND h.from_state = 'prometida'
                      AND h.to_state = 'cumplimiento_declarado'
                 FROM public.diseno_promesa_act h WHERE h.promesa_id = pg_temp.k('K1') AND h.act = 'declarar_cumplimiento'),
  '... its closing row holds what she declared; the history row holds no text');
SELECT is(ARRAY[array_to_string(pg_temp.told('diseno_cumplimiento', 'cump:' || pg_temp.k('K1')), ','),
                pg_temp.nshape('diseno_cumplimiento', 'lucia', 'cump:' || pg_temp.k('K1')),
                public.diseno_notice_check((pg_temp.nrow('diseno_cumplimiento', 'lucia', 'cump:' || pg_temp.k('K1'))).id)],
  ARRAY['lucia', 'notice_email/promesa_contraparte/declarado/contraparte/19', 'send'],
  'event 19 (declarado) once, to the contraparte only, by notice and email; the check sends it');
SELECT is(ARRAY[pg_temp.esp('lucia', 'K1'), public.diseno_esperan_any_for(pg_temp.uid('lucia'))::text,
                pg_temp.view_as('raul', 'K1') -> 'cierre' ->> 'que_funciono'],
  ARRAY['cumplimiento:contraparte', 'true', 'Las rúbricas compartidas'],
  '«Esperan tu respuesta»: the declared cumplimiento waits for Lucía (and the internal predicate agrees); a reader of the promesa sees the closing on its page');
SELECT is(pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump()), '55000:invalid_transition',
  '... a second declaration (from «Cumplimiento declarado») is refused');

-- ---------------------------------------------------------------------------
-- 2. Row 20: satisfacción (5)
-- ---------------------------------------------------------------------------
SELECT pg_temp.setmark('k1s');
SELECT is(ARRAY[pg_temp.act('marta', 'K1', 'declarar_satisfaccion', '{"reconocimiento": "x"}'::jsonb),
                pg_temp.act('raul', 'K1', 'declarar_satisfaccion', '{"reconocimiento": "x"}'::jsonb),
                pg_temp.act('lucia', 'K1', 'declarar_satisfaccion'),
                pg_temp.act('lucia', 'K1', 'declarar_satisfaccion', jsonb_build_object('reconocimiento', repeat('x', 2001))),
                pg_temp.since('k1s')::text],
  ARRAY['55000:invalid_transition', '55000:invalid_transition', '22023:reconocimiento_required', '22023:text_too_long', '0'],
  'row 20 refusals: only the contraparte, with a reconocimiento of at most 2000 characters; nothing written');
SELECT is(pg_temp.act('lucia', 'K1', 'declarar_satisfaccion', '{"reconocimiento": "Un trabajo muy cuidadoso"}'::jsonb),
  'state=cumplida', 'row 20: Lucía declares satisfacción');
SELECT ok((SELECT p.final_realizador_key = pg_temp.uid('marta') AND p.final_realizador_id = pg_temp.uid('marta')
                  AND p.final_realizador_name = 'Marta Ríos' AND p.final_community_ids = ARRAY[pg_temp.k('C1')]
                  AND p.closed_at IS NOT NULL
             FROM public.diseno_promesa p WHERE p.id = pg_temp.k('K1'))
          AND (SELECT c.satisfaccion_at IS NOT NULL AND c.reconocimiento = 'Un trabajo muy cuidadoso'
                 FROM public.diseno_promesa_closing c WHERE c.promesa_id = pg_temp.k('K1'))
          AND (SELECT h.comment IS NULL AND h.actor_kind = 'contraparte'
                 FROM public.diseno_promesa_act h WHERE h.promesa_id = pg_temp.k('K1') AND h.act = 'declarar_satisfaccion'),
  'the freeze names the person a cargo (Marta, her community Uno), not the caller (Lucía, community Dos); the closing row takes the satisfacción; no text in the history');
SELECT is(ARRAY(SELECT i.p || ':' || n.channel || ':' || n.entitlement || ':' || (n.payload ->> 'kind') || ':' || n.event_no
                  FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                 WHERE n.event_type = 'diseno_cumplimiento' AND n.occurrence = 'satis:' || pg_temp.k('K1')
                 ORDER BY i.p COLLATE "C"),
  ARRAY['ana:notice:audience:satisfaccion:19', 'marta:notice_email:realizador:satisfaccion:19',
        'raul:notice:audience:satisfaccion:19', 'tomas:notice:audience:satisfaccion:19'],
  'event 19 (satisfaccion) exactly once each: the realizador by notice and email, the audience (community Uno and the equipo directivo) by notice; not Lucía, nor the collaborator, nor anyone else');
SELECT is(ARRAY[pg_temp.esp('lucia', 'K1'), public.diseno_esperan_any_for(pg_temp.uid('lucia'))::text],
  ARRAY['', 'false'], '... nothing waits for Lucía any more');

-- ---------------------------------------------------------------------------
-- 3. Row 21, the reclamo; rows 22 to 24, reparación; row 25 (23)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'K2', 'declarar_cumplimiento', pg_temp.cump()), 'state=cumplimiento_declarado',
  'K2 (no hito): Marta declares it fulfilled');
SELECT pg_temp.setmark('k2');
SELECT is(ARRAY[pg_temp.act('marta', 'K2', 'abrir_reclamo', '{"texto": "x"}'::jsonb),
                pg_temp.act('raul', 'K2', 'abrir_reclamo', '{"texto": "x"}'::jsonb),
                pg_temp.act('lucia', 'K2', 'abrir_reclamo'),
                pg_temp.act('lucia', 'K2', 'abrir_reclamo', jsonb_build_object('texto', repeat('x', 4001))),
                pg_temp.since('k2')::text],
  ARRAY['55000:invalid_transition', '55000:invalid_transition', '22023:texto_required', '22023:text_too_long', '0'],
  'row 21 refusals: only the contraparte, with a text of at most 4000 characters; nothing written');
SELECT is(pg_temp.act('lucia', 'K2', 'abrir_reclamo', '{"texto": "Faltó la segunda aplicación de la rúbrica"}'::jsonb),
  'state=en_reclamo', 'row 21: Lucía opens a reclamo from «Cumplimiento declarado» (no date guard)');
INSERT INTO k SELECT 'RC2', r.id FROM public.diseno_reclamo r WHERE r.promesa_id = pg_temp.k('K2');
SELECT ok((SELECT r.texto = 'Faltó la segunda aplicación de la rúbrica' AND r.opened_by = pg_temp.uid('lucia')
                  AND r.opened_by_name = 'Lucía Mena'
             FROM public.diseno_reclamo r WHERE r.id = pg_temp.k('RC2'))
          AND (SELECT h.comment IS NULL AND h.detail = jsonb_build_object('reclamo_id', pg_temp.k('RC2'))
                 FROM public.diseno_promesa_act h WHERE h.promesa_id = pg_temp.k('K2') AND h.act = 'abrir_reclamo'),
  'the reclamo holds the words; its history row holds none, only the reclamo id');
SELECT is(ARRAY[array_to_string(pg_temp.told('diseno_reclamo', 'reclamo:' || pg_temp.k('RC2')), ','),
                pg_temp.nshape('diseno_reclamo', 'marta', 'reclamo:' || pg_temp.k('RC2')),
                public.diseno_notice_check((pg_temp.nrow('diseno_reclamo', 'marta', 'reclamo:' || pg_temp.k('RC2'))).id),
                ((pg_temp.nrow('diseno_reclamo', 'marta', 'reclamo:' || pg_temp.k('RC2'))).payload ? 'texto')::text],
  ARRAY['marta', 'notice_email/realizador/reclamo/realizador/20', 'send', 'false'],
  'event 20 (reclamo) once, to the realizador only, by notice and email, without the words');
SELECT is(ARRAY(SELECT w.p || ':' || pg_temp.sees(w.p, 'K2')
                  FROM unnest(ARRAY['marta', 'lucia', 'irene', 'raul', 'bruno', 'ana', 'carla']) WITH ORDINALITY AS w(p, n)
                 ORDER BY w.n),
  ARRAY['marta:reclamo', 'lucia:reclamo', 'irene:reclamo', 'raul:promesa', 'bruno:promesa', 'ana:promesa', 'carla:none'],
  'R4-DECISIONS (f): the page shows the reclamo to the person a cargo, the collaborator and the contraparte; the audience, a provider and an overseer read the promesa without it; Carla reads nothing');
SELECT is(pg_temp.q_all(ARRAY['marta', 'lucia', 'irene', 'raul', 'bruno', 'ana', 'carla'],
                        format('SELECT count(*)::text FROM public.diseno_reclamo WHERE promesa_id = %L', pg_temp.k('K2'))),
  ARRAY['marta:1', 'lucia:1', 'irene:1', 'raul:0', 'bruno:0', 'ana:0', 'carla:0'],
  '... and the same from the table');
SELECT pg_temp.setmark('rp');
SELECT is(ARRAY[pg_temp.act('lucia', 'K2', 'proponer_reparacion', '{"texto": "x", "nueva_promesa_follows": true}'::jsonb),
                pg_temp.act('marta', 'K2', 'proponer_reparacion', '{"nueva_promesa_follows": true}'::jsonb),
                pg_temp.act('marta', 'K2', 'proponer_reparacion', '{"texto": "x"}'::jsonb),
                pg_temp.act('marta', 'K2', 'proponer_reparacion', '{"texto": "x", "nueva_promesa_follows": "si"}'::jsonb),
                pg_temp.act('lucia', 'K2', 'aceptar_reparacion'),
                pg_temp.act('lucia', 'K2', 'devolver_reparacion', '{"comment": "No"}'::jsonb),
                pg_temp.since('rp')::text],
  ARRAY['55000:invalid_transition', '22023:texto_required', '22023:invalid_payload', '22023:invalid_payload',
        '55000:no_pending_reparacion', '55000:no_pending_reparacion', '0'],
  'row 22 refusals: only the realizador, with a text and whether a new promesa follows; nothing to accept or return yet; nothing written');
SELECT is(pg_temp.act('marta', 'K2', 'proponer_reparacion',
                      '{"texto": "Haré la segunda aplicación en noviembre", "nueva_promesa_follows": true}'::jsonb),
  'state=en_reclamo', 'row 22: Marta proposes a reparación (round 1)');
SELECT is(ARRAY[pg_temp.act('marta', 'K2', 'proponer_reparacion', '{"texto": "Otra", "nueva_promesa_follows": false}'::jsonb),
                pg_temp.esp('lucia', 'K2'), public.diseno_esperan_any_for(pg_temp.uid('lucia'))::text,
                array_to_string(pg_temp.told('diseno_reclamo', 'repar:' || pg_temp.rep('K2', 1)), ','),
                pg_temp.nshape('diseno_reclamo', 'lucia', 'repar:' || pg_temp.rep('K2', 1))],
  ARRAY['55000:reparacion_pending', 'reparacion:contraparte', 'true', 'lucia',
        'notice_email/promesa_contraparte/reparacion/contraparte/20'],
  'one pending at a time; it waits for Lucía; event 20 (reparacion) to her only');
SELECT is(ARRAY[pg_temp.act('lucia', 'K2', 'devolver_reparacion'),
                pg_temp.act('marta', 'K2', 'devolver_reparacion', '{"comment": "x"}'::jsonb),
                pg_temp.act('lucia', 'K2', 'devolver_reparacion', '{"comment": "Falta decir cuándo"}'::jsonb)],
  ARRAY['22023:comment_required', '55000:invalid_transition', 'state=en_reclamo'],
  'row 24: returning needs a comment and is the contraparte''s; Lucía returns it');
SELECT ok((SELECT r.decision = 'returned' AND r.decision_comment = 'Falta decir cuándo' AND r.decided_at IS NOT NULL
                  AND r.pending_mark IS NULL AND r.round_no = 1 AND r.nueva_promesa_follows
                  AND r.proposed_by = pg_temp.uid('marta') AND r.proposed_by_name = 'Marta Ríos'
             FROM public.diseno_reparacion r WHERE r.id = pg_temp.rep('K2', 1))
          AND pg_temp.told('diseno_reclamo', 'reparans:' || pg_temp.rep('K2', 1)) = ARRAY['marta']
          AND (pg_temp.nrow('diseno_reclamo', 'marta', 'reparans:' || pg_temp.rep('K2', 1))).payload ->> 'answer' = 'devuelta'
          AND (SELECT h.comment IS NULL AND h.detail = jsonb_build_object('reparacion_id', pg_temp.rep('K2', 1))
                 FROM public.diseno_promesa_act h WHERE h.promesa_id = pg_temp.k('K2') AND h.act = 'devolver_reparacion')
          AND pg_temp.esp('lucia', 'K2') = '',
  '... round 1 returned with the comment; event 20 (devuelta) to Marta only; no text in the history; nothing waits for Lucía');
SELECT is(pg_temp.act('marta', 'K2', 'proponer_reparacion',
                      '{"texto": "Segunda aplicación el 15 de noviembre", "nueva_promesa_follows": true}'::jsonb),
  'state=en_reclamo', 'row 22 again: round 2');
SELECT is(ARRAY[array_to_string(pg_temp.puede('lucia', 'K2'), ','), array_to_string(pg_temp.puede('marta', 'K2'), ',')],
  ARRAY['aceptar_reparacion,devolver_reparacion', ''],
  'the page offers Lucía to accept or return the pending reparación, and Marta no second one');
SELECT is(ARRAY[pg_temp.act('marta', 'K2', 'aceptar_reparacion'),
                pg_temp.act('lucia', 'K2', 'aceptar_reparacion', '{"comment": "De acuerdo"}'::jsonb)],
  ARRAY['55000:invalid_transition', 'state=cerrada_con_reparacion'],
  'row 23: accepting is the contraparte''s; Lucía accepts round 2');
SELECT ok((SELECT p.final_realizador_key = pg_temp.uid('marta') AND p.final_realizador_name = 'Marta Ríos'
                  AND p.final_community_ids = ARRAY[pg_temp.k('C1')] AND p.closed_at IS NOT NULL
             FROM public.diseno_promesa p WHERE p.id = pg_temp.k('K2'))
          AND (SELECT r.decision = 'accepted' AND r.decision_comment = 'De acuerdo' AND r.decided_at IS NOT NULL
                 FROM public.diseno_reparacion r WHERE r.id = pg_temp.rep('K2', 2))
          AND (SELECT count(*) = 2 FROM public.diseno_reparacion r WHERE r.reclamo_id = pg_temp.k('RC2'))
          AND pg_temp.told('diseno_reclamo', 'reparans:' || pg_temp.rep('K2', 2)) = ARRAY['marta']
          AND (pg_temp.nrow('diseno_reclamo', 'marta', 'reparans:' || pg_temp.rep('K2', 2))).payload ->> 'answer' = 'aceptada',
  'the freeze names the person a cargo, not the caller; round 2 accepted; two rounds in all; event 20 (aceptada) to Marta only');
SELECT is((SELECT string_agg((r ->> 'round_no') || ':' || (r ->> 'decision') || ':' || (r ->> 'nueva_promesa_follows'), ','
                             ORDER BY (r ->> 'round_no')::int)
             FROM jsonb_array_elements(pg_temp.view_as('irene', 'K2') -> 'reclamo' -> 'reparaciones') r),
  '1:returned:true,2:accepted:true', 'the page shows both rounds to the collaborator');
SELECT is(ARRAY[array_to_string(pg_temp.puede('marta', 'K2'), ','), pg_temp.act('lucia', 'K2', 'nueva_promesa'),
                pg_temp.act('marta', 'K2', 'nueva_promesa', '{"expected_revision": null}'::jsonb)],
  ARRAY['nueva_promesa', '55000:invalid_transition', '55000:stale'],
  'row 25: offered to the person a cargo of «Cerrada con reparación» only; it needs the revision the page showed');
SELECT pg_temp.setmark('np');
SELECT is(pg_temp.actk('marta', 'K2', 'nueva_promesa', '{}'::jsonb, 'K2n'), 'state=cerrada_con_reparacion',
  'row 25: Marta makes a new promesa; K2 stays «Cerrada con reparación»');
SELECT ok((SELECT n.state = 'borrador' AND n.nace_de = pg_temp.k('K2') AND n.diseno_id = pg_temp.k('d5')
                  AND n.practica_key = p.practica_key AND n.practica_name = p.practica_name AND n.area = p.area
                  AND n.via_name = p.via_name AND n.revision = 1 AND n.created_by = pg_temp.uid('marta')
                  AND n.contraparte_id IS NULL AND n.deleted_at IS NULL
             FROM public.diseno_promesa n, public.diseno_promesa p WHERE n.id = pg_temp.k('K2n') AND p.id = pg_temp.k('K2'))
          AND (SELECT t.terms_no = 1 AND t.kind = 'original' AND t.status = 'editing'
                 FROM public.diseno_promesa_terms t JOIN public.diseno_promesa n ON n.current_terms_id = t.id
                WHERE n.id = pg_temp.k('K2n'))
          AND (SELECT h.detail = jsonb_build_object('nueva_promesa_id', pg_temp.k('K2n')) AND h.actor_kind = 'realizador'
                      AND h.from_state = 'cerrada_con_reparacion' AND h.to_state = 'cerrada_con_reparacion'
                 FROM public.diseno_promesa_act h WHERE h.promesa_id = pg_temp.k('K2') AND h.act = 'nueva_promesa')
          AND pg_temp.since('np') = 1,
  '... the new promesa is a draft born of K2 (nace_de), with its práctica, revision 1 and terms 1 being edited; one history row on K2; no notice');
SELECT is(ARRAY[pg_temp.act('marta', 'K2', 'nueva_promesa'), array_to_string(pg_temp.puede('marta', 'K2'), ','),
                pg_temp.view_as('marta', 'K2n') -> 'nace_de' ->> 'promesa_id', pg_temp.view_as('marta', 'K2n') -> 'nace_de' ->> 'state'],
  ARRAY['55000:practica_taken', '', pg_temp.k('K2')::text, 'cerrada_con_reparacion'],
  'while the new promesa is open the práctica is taken: a second one is refused and no longer offered; the new page names the promesa it was born of');
SELECT pg_temp.setmark('ws');
SELECT is(ARRAY[pg_temp.act('marta', 'K1', 'declarar_cumplimiento', pg_temp.cump()),
                pg_temp.act('lucia', 'K1', 'abrir_reclamo', '{"texto": "x"}'::jsonb),
                pg_temp.act('lucia', 'K1', 'declarar_satisfaccion', '{"reconocimiento": "x"}'::jsonb),
                pg_temp.act('marta', 'K1', 'proponer_reparacion', '{"texto": "x", "nueva_promesa_follows": false}'::jsonb),
                pg_temp.act('lucia', 'K1', 'aceptar_reparacion'),
                pg_temp.act('lucia', 'K1', 'devolver_reparacion', '{"comment": "x"}'::jsonb),
                pg_temp.act('marta', 'K1', 'nueva_promesa'),
                pg_temp.act('lucia', 'K3', 'declarar_satisfaccion', '{"reconocimiento": "x"}'::jsonb),
                pg_temp.act('marta', 'K3', 'proponer_reparacion', '{"texto": "x", "nueva_promesa_follows": false}'::jsonb),
                pg_temp.act('lucia', 'K3', 'aceptar_reparacion'),
                pg_temp.act('lucia', 'K3', 'devolver_reparacion', '{"comment": "x"}'::jsonb),
                pg_temp.act('marta', 'K3', 'nueva_promesa'),
                pg_temp.act('marta', 'K2', 'proponer_reparacion', '{"texto": "x", "nueva_promesa_follows": false}'::jsonb),
                pg_temp.act('lucia', 'K2', 'abrir_reclamo', '{"texto": "x"}'::jsonb)],
  ARRAY['55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition',
        '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition',
        '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition', '55000:invalid_transition',
        '55000:invalid_transition', '55000:invalid_transition'],
  'from a state the table does not name each closing act is refused (K1 «Cumplida», K3 «Prometida», K2 «Cerrada con reparación»)');
SELECT is(pg_temp.since('ws'), 0::bigint, '... writing nothing');

-- ---------------------------------------------------------------------------
-- 4. Row 19's date guard (4)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.act('nina', 'PC', 'abrir_reclamo', '{"texto": "x"}'::jsonb),
                pg_temp.act('nina', 'PCr', 'abrir_reclamo', '{"texto": "x"}'::jsonb),
                pg_temp.view_as('nina', 'PC') ->> 'plazo_vencido', pg_temp.has_act('nina', 'PC', 'abrir_reclamo')::text,
                pg_temp.act('olga', 'PC', 'abrir_reclamo', '{"texto": "x"}'::jsonb)],
  ARRAY['55000:plazo_vigente', '55000:plazo_vigente', 'false', 'false', '55000:invalid_transition'],
  'row 19 before the agreed date (Chile time): refused from «Prometida» and «En renegociación» and not offered; never the realizador''s');
SELECT CASE WHEN (SELECT f IS NOT NULL FROM yp)
  THEN is(ARRAY[pg_temp.view_as('sara', 'PD1') ->> 'plazo_vencido', pg_temp.has_act('sara', 'PD1', 'abrir_reclamo')::text,
                pg_temp.act('sara', 'PD1', 'abrir_reclamo', '{"texto": "No llegó lo prometido"}'::jsonb)],
          ARRAY['true', 'true', 'state=en_reclamo'],
          'row 19 once the agreed date has passed: offered, and the reclamo opens from «Prometida»')
  ELSE skip('no date of a year from 2027 on lies before today yet: the side after the agreed date runs from 2 January 2027', 1)
END;
SELECT CASE WHEN (SELECT f IS NOT NULL FROM yp)
  THEN is(pg_temp.reclamo_r('sara', 'PD2'), 'state=en_reclamo|0|1',
          '... and from «En renegociación», the open renegotiation abandoned')
  ELSE skip('no date of a year from 2027 on lies before today yet: the side after the agreed date runs from 2 January 2027', 1)
END;
SELECT CASE WHEN (SELECT f IS NOT NULL FROM yp)
  THEN is(pg_temp.told('diseno_reclamo', 'reclamo:' || (SELECT r.id FROM public.diseno_reclamo r WHERE r.promesa_id = pg_temp.k('PD1'))),
          ARRAY['luis'], '... event 20 (reclamo) to the realizador')
  ELSE skip('no date of a year from 2027 on lies before today yet: the side after the agreed date runs from 2 January 2027', 1)
END;

-- ---------------------------------------------------------------------------
-- 5. Reconocimientos (13)
-- ---------------------------------------------------------------------------
SELECT ok((pg_temp.view_as('raul', 'K1') -> 'puede_reconocer')
            = jsonb_build_object('promesa', true, 'hito_keys', jsonb_build_array(pg_temp.k('H1'), pg_temp.k('H2')))
          AND (pg_temp.view_as('raul', 'K3') -> 'puede_reconocer') = jsonb_build_object('promesa', false, 'hito_keys', '[]'::jsonb)
          AND pg_temp.view_as('carla', 'K1') IS NULL,
  '(a), the setting on: a reader of the promesa may recognise the fulfilled promesa and each closed hito; nothing on a promesa still open; Carla reads nothing');
SELECT pg_temp.setmark('rk');
SELECT is(ARRAY[pg_temp.rk('raul', 'K1', NULL, 'Gracias por compartir las rúbricas'),
                pg_temp.rk('raul', 'K1', 'H1', 'Muy buena primera aplicación'),
                pg_temp.rk('carla', 'K1', NULL, 'x'), pg_temp.rk('raul', 'K1', 'HX', 'x'),
                pg_temp.rk('raul', 'K1', NULL, '   '), pg_temp.rk('raul', 'K1', NULL, repeat('x', 281)),
                pg_temp.rk('raul', 'K3', NULL, 'x'), pg_temp.since('rk')::text],
  ARRAY['ok', 'ok', 'P0002:not_found', '22023:unknown_hito', '22023:texto_required', '22023:text_too_long',
        '55000:not_closed', '2'],
  'Raúl recognises the promesa and a hito; refused for a person who does not read it, an unknown hito, an empty or too long text, an open promesa; two rows in all, no notice and no history row');
SELECT is(ARRAY[array_to_string(pg_temp.sorted(ARRAY(SELECT COALESCE(r ->> 'hito_key', 'promesa') || ':' || (r ->> 'author_name') || ':' || (r ->> 'mine')
                                                        FROM jsonb_array_elements(pg_temp.view_as('raul', 'K1') -> 'reconocimientos') r)), ','),
                array_to_string(pg_temp.sorted(ARRAY(SELECT COALESCE(r ->> 'hito_key', 'promesa') || ':' || (r ->> 'mine')
                                                        FROM jsonb_array_elements(pg_temp.view_as('lucia', 'K1') -> 'reconocimientos') r)), ','),
                array_to_string(pg_temp.q_all(ARRAY['lucia', 'tomas', 'carla'],
                                              format('SELECT count(*)::text FROM public.diseno_reconocimiento WHERE promesa_id = %L',
                                                     pg_temp.k('K1'))), ',')],
  ARRAY[array_to_string(pg_temp.sorted(ARRAY[pg_temp.k('H1')::text || ':Raúl Pinto:true', 'promesa:Raúl Pinto:true']), ','),
        array_to_string(pg_temp.sorted(ARRAY[pg_temp.k('H1')::text || ':false', 'promesa:false']), ','),
        'lucia:2,tomas:2,carla:0'],
  'the page shows them with the author''s name (mine for Raúl); the readers of the promesa read them from the table, Carla does not');
SELECT pg_temp.setmark('rki');
SELECT is(ARRAY[pg_temp.rk('irene', 'K1', NULL, 'Gracias por las rúbricas'),
                pg_temp.rk('irene', 'K1', 'H1', 'Gracias por la primera aplicación'),
                (pg_temp.view_as('irene', 'K1') -> 'puede_reconocer')::text,
                pg_temp.since('rki')::text],
  ARRAY['P0002:not_found', 'P0002:not_found',
        jsonb_build_object('promesa', false, 'hito_keys', '[]'::jsonb)::text, '0'],
  'the setting on: Irene, a collaborator who reads the promesa, may not recognise it nor a closed hito (refused as anybody not allowed); the page gives her no permission; nothing written');
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'audience_reconocimientos';
SELECT is(ARRAY[pg_temp.rk('raul', 'K1', NULL, 'x'), pg_temp.view_as('raul', 'K1') -> 'puede_reconocer' ->> 'promesa',
                pg_temp.view_as('lucia', 'K1') -> 'puede_reconocer' ->> 'promesa',
                pg_temp.rk('lucia', 'K1', 'H2', 'La muestra quedó excelente')],
  ARRAY['P0002:not_found', 'false', 'true', 'ok'],
  'the setting off: only the contraparte recognises; for anyone else it answers as for a promesa that is not theirs');
UPDATE public.diseno_setting SET value = 'true'::jsonb WHERE key = 'audience_reconocimientos';
SELECT is(pg_temp.rk('tomas', 'K2', NULL, 'Bien resuelto'), 'ok',
  'the setting on again: a reader recognises a promesa «Cerrada con reparación»');
-- A collaborator row that survives refuses neither the person a cargo nor the
-- promesa's stored contraparte (send-back 1 of R4-D3). School C: Olga
-- declares PX fulfilled and Nina, its contraparte, is satisfied; Pía and
-- Nina get collaborator rows on Olga's diseño (written directly, as Irene's
-- above); then Nina, of the equipo directivo, gives the course to Pía and
-- names Olga as Pía's contraparte through the product's own acts. PX, closed,
-- keeps Nina as its contraparte.
SELECT pg_temp.mk('PX', 'dC', 'prometida', 'nina', 'evaluacion:px', (SELECT f FROM yc), ARRAY[]::text[], '[]'::jsonb);
SELECT is(ARRAY[pg_temp.act('olga', 'PX', 'declarar_cumplimiento', pg_temp.cump()),
                pg_temp.act('nina', 'PX', 'declarar_satisfaccion', '{"reconocimiento": "Cumplió lo prometido"}'::jsonb)],
  ARRAY['state=cumplimiento_declarado', 'state=cumplida'],
  'school C: Olga declares PX fulfilled and Nina, its contraparte, declares satisfacción');
INSERT INTO public.diseno_collaborator (diseno_id, school_id, year, person_id, person_name, added_by, added_by_name)
VALUES (pg_temp.k('dC'), 920403, (SELECT y FROM yc), pg_temp.uid('pia'), 'Pía Rojas', pg_temp.uid('olga'), 'Olga Ruiz'),
       (pg_temp.k('dC'), 920403, (SELECT y FROM yc), pg_temp.uid('nina'), 'Nina Castro', pg_temp.uid('olga'), 'Olga Ruiz');
SELECT is(pg_temp.q('nina', format('SELECT (public.diseno_assign(%L, %L, NULL, %L) IS NOT NULL)::text',
                                   pg_temp.k('SYC'), pg_temp.k('SC'), pg_temp.uid('pia'))),
  'true', 'Nina gives the 5 BASICO A of school C to Pía, its collaborator (diseno_assign)');
SELECT is(pg_temp.q('nina', format('SELECT (public.diseno_contraparte_assign(920403, %s, %L, %L) IS NOT NULL)::text',
                                   (SELECT y FROM yc), pg_temp.uid('pia'), pg_temp.uid('olga'))),
  'true', '... and names Olga as Pía''s contraparte (diseno_contraparte_assign)');
SELECT is(ARRAY[public.diseno_is_a_cargo_for(pg_temp.uid('pia'), pg_temp.k('dC')),
                public.diseno_is_collaborator_for(pg_temp.uid('pia'), pg_temp.k('dC')),
                public.diseno_resolve_contraparte(pg_temp.k('dC')) IS NOT DISTINCT FROM pg_temp.uid('olga'),
                public.diseno_is_collaborator_for(pg_temp.uid('nina'), pg_temp.k('dC')),
                public.diseno_is_promesa_contraparte_for(pg_temp.uid('nina'), pg_temp.k('PX')),
                (SELECT p.state = 'cumplida' AND p.contraparte_id = pg_temp.uid('nina')
                   FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PX'))],
  ARRAY[true, true, true, true, true, true],
  'the state: Pía is the person a cargo and still counts as a collaborator; the diseño now resolves Olga; Nina counts as a collaborator and is still the stored contraparte of PX, «Cumplida»');
SELECT pg_temp.setmark('rkx');
SELECT is(ARRAY[pg_temp.rk('pia', 'PX', NULL, 'Gracias por dejar el camino hecho'),
                pg_temp.view_as('pia', 'PX') -> 'puede_reconocer' ->> 'promesa',
                pg_temp.rk('nina', 'PX', NULL, 'Un cierre muy claro'),
                pg_temp.view_as('nina', 'PX') -> 'puede_reconocer' ->> 'promesa',
                pg_temp.since('rkx')::text],
  ARRAY['ok', 'true', 'ok', 'true', '2'],
  'the setting on: Pía, a collaborator who became the person a cargo, recognises PX and the page says she may; so does Nina, its stored contraparte with a collaborator row while the diseño resolves Olga; two rows');
UPDATE public.diseno_setting SET value = 'false'::jsonb WHERE key = 'audience_reconocimientos';
SELECT is(ARRAY[pg_temp.rk('nina', 'PX', NULL, 'Lo reconozco otra vez'),
                pg_temp.view_as('nina', 'PX') -> 'puede_reconocer' ->> 'promesa',
                pg_temp.rk('pia', 'PX', NULL, 'x'),
                pg_temp.view_as('pia', 'PX') -> 'puede_reconocer' ->> 'promesa'],
  ARRAY['ok', 'true', 'P0002:not_found', 'false'],
  'the setting off: Nina, the stored contraparte, still recognises PX despite her collaborator row and the page says so; Pía, a cargo but not the contraparte, does not (the contraparte-only rule unchanged)');
UPDATE public.diseno_setting SET value = 'true'::jsonb WHERE key = 'audience_reconocimientos';
-- Tomás (community Uno, so in K1's audience) collaborates on Marta's diseño
-- for one check; his row is then ended.
INSERT INTO public.diseno_collaborator (diseno_id, school_id, year, person_id, person_name, added_by, added_by_name)
VALUES (pg_temp.k('d5'), 920401, 2027, pg_temp.uid('tomas'), 'Tomás Vera', pg_temp.uid('marta'), 'Marta Ríos');
SELECT pg_temp.setmark('rkt');
SELECT is(ARRAY[pg_temp.rk('tomas', 'K1', NULL, 'x'), pg_temp.view_as('tomas', 'K1') -> 'puede_reconocer' ->> 'promesa',
                pg_temp.since('rkt')::text],
  ARRAY['P0002:not_found', 'false', '0'],
  'the setting on: Tomás, a collaborator who is also in the audience of K1 (neither a cargo nor its contraparte), stays refused; nothing written');
UPDATE public.diseno_collaborator
   SET removed_at = now(), removal = 'removed', removed_by_name = 'Marta Ríos'
 WHERE diseno_id = pg_temp.k('d5') AND person_id = pg_temp.uid('tomas') AND removed_at IS NULL;

-- ---------------------------------------------------------------------------
-- 6. Revocar writes the closing row (2)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'K3', 'revocar', '{"reason": "El curso cambió de horario"}'::jsonb), 'state=revocada',
  'Marta revokes K3');
SELECT ok((SELECT c.revoke_reason = 'El curso cambió de horario' AND c.revoked_at IS NOT NULL AND c.declared_at IS NULL
                  AND c.nivel_alcanzado IS NULL AND c.que_funciono IS NULL
             FROM public.diseno_promesa_closing c WHERE c.promesa_id = pg_temp.k('K3'))
          AND pg_temp.view_as('raul', 'K3') -> 'cierre' ->> 'revoke_reason' = 'El curso cambió de horario',
  '... its closing row holds only the reason, and the page shows it');

-- ---------------------------------------------------------------------------
-- 7. Registro posterior (3)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE regp ON COMMIT DROP AS
  SELECT jsonb_build_object('nivel', 2, 'registered_month',
                            date_trunc('month', (now() - interval '10 days') AT TIME ZONE 'America/Santiago')::date) AS v;
SELECT is(pg_temp.q_all(ARRAY['marta', 'ana', 'irene', 'raul', 'carla'],
                        format('SELECT public.diseno_registro_posterior(%L)::text', pg_temp.k('K1'))),
  ARRAY['marta:' || (SELECT v::text FROM regp), 'ana:' || (SELECT v::text FROM regp), 'irene:' || (SELECT v::text FROM regp),
        'raul:<null>', 'carla:<null>'],
  'registro posterior: the level (2) and month of the newest registro completed after the promesa was made (not the earlier one, level 4), for the legado readers (the person a cargo, an overseer, a collaborator); not for a reader of the promesa who does not read the legado, nor for Carla');
SELECT is(pg_temp.view_as('marta', 'K1') -> 'registro_posterior', (SELECT v FROM regp),
  '... the page shows the same');
UPDATE public.diseno_setting SET value = '"a_cargo_only"'::jsonb WHERE key = 'ruta_level_readers';
SELECT is(pg_temp.q_all(ARRAY['marta', 'ana'], format('SELECT public.diseno_registro_posterior(%L)::text', pg_temp.k('K1'))),
  ARRAY['marta:' || (SELECT v::text FROM regp), 'ana:<null>'],
  '... with ruta_level_readers a_cargo_only, only the person a cargo');
UPDATE public.diseno_setting SET value = '"legado_readers"'::jsonb WHERE key = 'ruta_level_readers';

-- ---------------------------------------------------------------------------
-- 8. S17: the closings of 2027 read from a 2028 diseño (3)
-- ---------------------------------------------------------------------------
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES (pg_temp.k('SY28'), 920401, 2028, 300, ARRAY['6_basico'], '{"6_basico": 1}', 'semestral', 4, true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition, previous_course_year_id)
VALUES (pg_temp.k('5A28'), pg_temp.k('SY28'), 920401, 2028, '6_basico', '6 BASICO A', 920490, 'continues', pg_temp.k('5A'));
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
VALUES (pg_temp.k('SY28'), 920401, 2028, pg_temp.k('5A28'), NULL, pg_temp.uid('marta'), pg_temp.uid('marta'), 'Marta Ríos');
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  (pg_temp.k('d5_28'), 920401, 2028, 'course', pg_temp.k('5A28'), NULL, '6 BASICO A', 'job');
SELECT is(ARRAY[pg_temp.leg('marta', 'd5_28') ->> 'diseno_id', pg_temp.leg('marta', 'd5_28') ->> 'year',
                array_to_string(pg_temp.sorted(ARRAY(
                  SELECT (c ->> 'practica_name') || '|' || (c ->> 'state') || '|' || (c ->> 'realizador_name') || '|'
                         || COALESCE(c ->> 'nivel_alcanzado', '-') || '|' || COALESCE(c ->> 'que_funciono', '-') || '|'
                         || COALESCE(c ->> 'revoke_reason', '-') || '|' || (c ->> 'nivel_prometido')
                    FROM jsonb_array_elements(pg_temp.leg('marta', 'd5_28') -> 'cierres') c)), ';'),
                array_to_string(pg_temp.keys(pg_temp.leg('marta', 'd5_28') -> 'cierres' -> 0), ',')],
  ARRAY[pg_temp.k('d5')::text, '2027',
        array_to_string(pg_temp.sorted(ARRAY[
          'Práctica K1|cumplida|Marta Ríos|3|Las rúbricas compartidas|-|3',
          'Práctica K2|cerrada_con_reparacion|Marta Ríos|3|Las rúbricas compartidas|-|3',
          'Práctica K3|revocada|Marta Ríos|-|-|El curso cambió de horario|3',
          'Práctica K4|revocada|Marta Ríos|-|-|Cambió la persona a cargo del curso|3']), ';'),
        array_to_string(pg_temp.sorted(ARRAY['state', 'via_name', 'proceso_name', 'practica_name', 'realizador_name',
                                             'nivel_partida', 'nivel_prometido', 'nivel_alcanzado', 'evidence_links',
                                             'material_legado', 'que_funciono', 'que_no_funciono', 'que_recomiendo',
                                             'revoke_reason', 'closed_at']), ',')],
  'S17: from the 2028 diseño Marta reads the closed promesas of the 2027 diseño of the same course (not the new draft): the revoke reason from the closing row, else from the history row that revoked it');
SELECT is(pg_temp.q_all(ARRAY['marta', 'ana', 'raul', 'carla'],
                        format('SELECT (public.diseno_legado_cierres(%L) IS NOT NULL)::text', pg_temp.k('d5_28'))),
  ARRAY['marta:true', 'ana:true', 'raul:false', 'carla:false'],
  '... for the legado readers of the 2028 diseño only');
SELECT is(pg_temp.leg('marta', 'd5'), NULL::jsonb, '... a diseño with no earlier year gives nothing');

-- ---------------------------------------------------------------------------
-- 9. A switched-off school gets nothing (2)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.act('hana', 'MB', 'declarar_satisfaccion', '{"reconocimiento": "x"}'::jsonb),
                pg_temp.act('hana', 'MB', 'abrir_reclamo', '{"texto": "x"}'::jsonb),
                pg_temp.act('hugo', 'MB', 'nueva_promesa'),
                pg_temp.rk('hana', 'MB', NULL, 'x')],
  ARRAY['P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found'],
  'school B is off: the closing acts and a reconocimiento answer as for a promesa that is not theirs');
SELECT ok(pg_temp.view_as('hana', 'MB') IS NULL AND pg_temp.esp_as('hana') = '[]'::jsonb
          AND NOT public.diseno_esperan_any_for(pg_temp.uid('hana'))
          AND pg_temp.q('hugo', format('SELECT public.diseno_registro_posterior(%L)::text', pg_temp.k('MB'))) = '<null>'
          AND pg_temp.q('hugo', format('SELECT public.diseno_legado_cierres(%L)::text', pg_temp.k('dB'))) = '<null>'
          AND pg_temp.q('hana', format('SELECT public.diseno_sees_reclamo(%L)::text', pg_temp.k('MB'))) = 'false'
          AND pg_temp.q('hana', format('SELECT count(*)::text FROM public.diseno_promesa_closing WHERE promesa_id = %L',
                                       pg_temp.k('MB'))) = '0',
  '... no page, nothing waits (not even its declared cumplimiento), no registro posterior, no legado, no reclamo, no closing row from the table');

-- ---------------------------------------------------------------------------
-- 10. Deletions that work today keep working (13)
-- ---------------------------------------------------------------------------
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('raul')),
  'deleting Raúl''s profile (the author of reconocimientos) succeeds');
SELECT ok((SELECT count(*) = 2 AND bool_and(r.author_id IS NULL)
             FROM public.diseno_reconocimiento r WHERE r.author_name = 'Raúl Pinto'),
  '... his reconocimientos keep his name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('lucia')),
  'deleting Lucía''s profile (who opened the reclamo) succeeds');
SELECT ok((SELECT r.opened_by IS NULL AND r.opened_by_name = 'Lucía Mena' FROM public.diseno_reclamo r WHERE r.id = pg_temp.k('RC2')),
  '... the reclamo keeps her name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')),
  'deleting Marta''s profile (who proposed the reparaciones) succeeds');
SELECT ok((SELECT count(*) = 2 AND bool_and(r.proposed_by IS NULL AND r.proposed_by_name = 'Marta Ríos')
             FROM public.diseno_reparacion r WHERE r.reclamo_id = pg_temp.k('RC2')),
  '... the reparaciones keep her name');
SELECT lives_ok(format('DELETE FROM public.school_course_structure WHERE id = %L', pg_temp.k('ST5')),
  'deleting today''s 5 BASICO A succeeds');
SELECT lives_ok(format('DELETE FROM public.growth_communities WHERE id = %L', pg_temp.k('C1')),
  'deleting Marta''s community succeeds');
SELECT ok((SELECT p.final_community_ids = ARRAY[pg_temp.k('C1')] FROM public.diseno_promesa p WHERE p.id = pg_temp.k('K1'))
          AND (SELECT count(*) = 3 FROM public.diseno_promesa_closing c WHERE c.school_id = 920401)
          AND EXISTS (SELECT 1 FROM public.diseno_reclamo r WHERE r.id = pg_temp.k('RC2')),
  '... the closings, the reclamo and the frozen community stay');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920401', 'deleting school A succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_promesa_closing WHERE school_id = 920401)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reclamo WHERE school_id = 920401)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reparacion WHERE school_id = 920401)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reconocimiento WHERE school_id = 920401)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa WHERE school_id = 920401),
  '... its closings, reclamos, reparaciones, reconocimientos and promesas went with it');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920402', 'deleting school B (with a closing row) succeeds');
SELECT lives_ok('DELETE FROM public.schools WHERE id IN (920403, 920404)', 'deleting schools C and D succeeds');

SELECT * FROM finish();
ROLLBACK;
