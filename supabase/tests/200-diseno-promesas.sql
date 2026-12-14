-- =============================================================================
-- 200-diseno-promesas.sql — Diseño 2027, release 3, part 3: migration
-- 20261213100200_diseno_promesas.sql.
--
--   0. catalog: the seven tables, row security, rules, grants (the answer
--      comment of a condición is not a readable column), triggers, every
--      reference and its deletion rule, the keys (stored generated marks
--      inside the table's own key), the whole state table, who may execute
--      each of the 32 functions, fixed search paths
--   1. a draft (S29): only its person a cargo reads it; the refusals of the
--      edit write nothing
--   2. the proposal: events 6 and 7; the contraparte and the providers read
--      it from «Propuesta» (S29's exception); «Esperan tu respuesta»; what
--      each person may do
--   3. answers, return and re-send (S12, S12b): a reply to an earlier round is
--      stale; an unchanged «Cuenta conmigo» is kept, a changed text or person
--      is asked again; events 8 and 9; the promesa is made (event 10)
--   4. made (S10, S11b, S29): the audience reads it, with the history from
--      the making on and without comments; the readers
--   5. one open promesa per práctica; deleting a draft frees it; «en apoyo
--      de» and «Promesas que la sostienen»
--   6. revocation from «Prometida» (S15a): frozen realizador and communities,
--      event 17 for exactly the contraparte, the providers and the audience;
--      the práctica is free again
--   7. S13: no contraparte, nothing written; after the assignment it works
--   8. S14: the vía promesa of Ana with Pablo; the whole school reads it
--   9. S19b: Sofía and Nora match no part: every act refused, nothing written
--  10. «Devuelta» → «Borrador»; reminder 11 (day 5, day 12, day 19; once each;
--      answered people not reminded)
--  11. revocation from «En renegociación»; row 30 from every state; guard 31;
--      the stored contraparte loses the tie («necesita contraparte»)
--  12. S30: every release 4 act and sample pairs outside the table refused,
--      revocation refused from every other state, every release 3 row done;
--      no payload holds a level; the browser cannot set a state
--  12b. the mends of the first reading: the revision (a creation names none,
--      every save and act raises it by 1, an old or missing one is stale for a
--      save and for proponer, the readers return it); row 29 (a contraparte
--      who became the person a cargo: the last «Cuenta conmigo» does not make
--      the promesa); the lock order; reminder 11 sent only when every item
--      holds, only the newest pending row, one per person per Chile day, and
--      the items of a row that ended unsent are free again
--  13. guard 32: a school switched off answers as "not yours" (the early
--      history and diseno_is_contraparte_of too)
--  14. deleting a provider, the contraparte, the realizador and the school
--      succeeds and leaves the names
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(234);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE TEMP TABLE k (name text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON k TO anon, authenticated, service_role;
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
  PERFORM tests.authenticate_as('d27p_' || p);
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
-- The same query for several people: '<person>:<answer>' each.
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
-- What a person reads of a promesa: 'all' (the page and its rows), 'none'
-- (no page, no row of the promesa, its terms, condiciones, hitos or
-- history), or what is mixed.
CREATE OR REPLACE FUNCTION pg_temp.sees(who text, pk text) RETURNS text AS $$
DECLARE
  v_view boolean;
  n_p    bigint;
  n_t    bigint;
  n_c    bigint;
  n_h    bigint;
  n_a    bigint;
BEGIN
  PERFORM pg_temp.as_user(who);
  v_view := public.diseno_promesa_view(pg_temp.k(pk)) IS NOT NULL;
  SELECT count(x.id) INTO n_p FROM public.diseno_promesa x WHERE x.id = pg_temp.k(pk);
  SELECT count(x.id) INTO n_t FROM public.diseno_promesa_terms x WHERE x.promesa_id = pg_temp.k(pk);
  SELECT count(x.id) INTO n_c FROM public.diseno_condicion x WHERE x.promesa_id = pg_temp.k(pk);
  SELECT count(x.id) INTO n_h FROM public.diseno_hito x WHERE x.promesa_id = pg_temp.k(pk);
  SELECT count(x.id) INTO n_a FROM public.diseno_promesa_act x WHERE x.promesa_id = pg_temp.k(pk);
  PERFORM pg_temp.reset_auth();
  RETURN CASE WHEN v_view AND n_p = 1 AND n_t >= 1 THEN 'all'
              WHEN NOT v_view AND n_p + n_t + n_c + n_h + n_a = 0 THEN 'none'
              ELSE format('mixed:%s:%s:%s:%s:%s:%s', v_view, n_p, n_t, n_c, n_h, n_a) END;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.sees_all(ps text[], pk text) RETURNS text[] AS $$
DECLARE
  w   text;
  out text[] := '{}';
BEGIN
  FOREACH w IN ARRAY ps LOOP
    out := out || (w || ':' || pg_temp.sees(w, pk));
  END LOOP;
  RETURN out;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.all_as(ps text[], v text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT w || ':' || v FROM unnest(ps) WITH ORDINALITY AS t(w, o) ORDER BY o);
$$ LANGUAGE sql;
-- The acts a person may do now, as the page lists them.
CREATE OR REPLACE FUNCTION pg_temp.puede_all(ps text[], pk text) RETURNS text[] AS $$
  SELECT pg_temp.q_all(ps, format(
    'SELECT COALESCE((SELECT string_agg(x ->> ''act'', '','' ORDER BY o)
                        FROM jsonb_array_elements(public.diseno_promesa_view(%L) -> ''puede'') WITH ORDINALITY AS t(x, o)), '''')',
    pg_temp.k(pk)));
$$ LANGUAGE sql;
-- The history a person reads on the page, as act:to_state.
CREATE OR REPLACE FUNCTION pg_temp.hist(who text, pk text) RETURNS text AS $$
  SELECT pg_temp.q(who, format(
    'SELECT COALESCE((SELECT string_agg((x ->> ''act'') || '':'' || (x ->> ''to_state''), '','' ORDER BY o)
                        FROM jsonb_array_elements(public.diseno_promesa_view(%L) -> ''historia'') WITH ORDINALITY AS t(x, o)), '''')',
    pg_temp.k(pk)));
$$ LANGUAGE sql;
-- The revision the page shows now (read as the owner), added to a payload or
-- fields object that does not name one, as the page sends it.
CREATE OR REPLACE FUNCTION pg_temp.with_rev(pk text, j jsonb) RETURNS jsonb AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'object' AND NOT (j ? 'expected_revision')
                   AND EXISTS (SELECT 1 FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk))
              THEN j || jsonb_build_object('expected_revision',
                                           (SELECT p.revision FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk)))
              ELSE j END;
$$ LANGUAGE sql;
-- An act with explicit expectations: 'state=<state>' or '<sqlstate>:<message>'.
-- The payload gets the revision the page shows now unless it names one.
CREATE OR REPLACE FUNCTION pg_temp.act_x(who text, pk text, a text, st text, rnd integer, tid uuid, pl jsonb)
RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  pl := pg_temp.with_rev(pk, pl);
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_act(pg_temp.k(pk), a, st, rnd, tid, pl);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'state=' || (v ->> 'state');
END;
$$ LANGUAGE plpgsql;
-- An act with the expectations the page would send now (read as the owner).
CREATE OR REPLACE FUNCTION pg_temp.act(who text, pk text, a text, pl jsonb DEFAULT '{}'::jsonb) RETURNS text AS $$
DECLARE
  r record;
BEGIN
  SELECT p.state, p.proposal_round,
         CASE WHEN p.state = 'en_renegociacion'
              THEN (SELECT t.id FROM public.diseno_promesa_terms t
                     WHERE t.promesa_id = p.id AND t.kind = 'renegotiation' AND t.status = 'proposed'
                     ORDER BY t.terms_no DESC LIMIT 1)
              ELSE p.current_terms_id END AS tid
    INTO r
    FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  RETURN pg_temp.act_x(who, pk, a, r.state, r.proposal_round, r.tid, pl);
END;
$$ LANGUAGE plpgsql;
-- The distinct answers to a list of acts by one person.
CREATE OR REPLACE FUNCTION pg_temp.acts_by(who text, pk text, acts text[]) RETURNS text[] AS $$
DECLARE
  a   text;
  out text[] := '{}';
  r   text;
BEGIN
  FOREACH a IN ARRAY acts LOOP
    r := pg_temp.act(who, pk, a, '{}'::jsonb);
    IF NOT (r = ANY (out)) THEN
      out := out || r;
    END IF;
  END LOOP;
  RETURN pg_temp.sorted(out);
END;
$$ LANGUAGE plpgsql;
-- Writing a promesa: 'saved' or '<sqlstate>:<message>'. A creation (pk not
-- known yet) stores the new id under pk. An edit gets the revision the page
-- shows now unless the fields name one.
CREATE OR REPLACE FUNCTION pg_temp.save_x(who text, dk text, pk text, st text, f jsonb) RETURNS text AS $$
DECLARE
  v_old uuid := pg_temp.k(pk);
  v     uuid;
BEGIN
  f := pg_temp.with_rev(pk, f);
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_save(pg_temp.k(dk), v_old, st, f);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  IF v_old IS NULL THEN
    INSERT INTO k VALUES (pk, v);
  END IF;
  RETURN 'saved';
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.save(who text, dk text, pk text, f jsonb) RETURNS text AS $$
DECLARE
  v_st text;
BEGIN
  SELECT p.state INTO v_st FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  RETURN pg_temp.save_x(who, dk, pk, v_st, f);
END;
$$ LANGUAGE plpgsql;
-- A complete set of fields (one hito) with the given condiciones.
CREATE OR REPLACE FUNCTION pg_temp.full_fields(pkey text, conds jsonb) RETURNS jsonb AS $$
  SELECT jsonb_build_object(
    'practica_key', pkey, 'nivel_partida', 1, 'nivel_prometido', 3, 'fecha', '2027-11-30',
    'evidencia', 'Las rúbricas aplicadas y lo que dicen los estudiantes',
    'hitos', jsonb_build_array(jsonb_build_object('nombre', 'Primera aplicación', 'mes_inicio', '2027-04',
                                                  'fecha_fin', '2027-05-31', 'evidencia', 'Trabajos revisados')),
    'condiciones', conds);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.cond(texto text, who text) RETURNS jsonb AS $$
  SELECT jsonb_build_object('texto', texto, 'provider_id', pg_temp.uid(who));
$$ LANGUAGE sql;
-- The active condición row of a provider in the terms in force, its key.
CREATE OR REPLACE FUNCTION pg_temp.cid(pk text, who text) RETURNS uuid AS $$
  SELECT c.id FROM public.diseno_condicion c JOIN public.diseno_promesa p ON p.current_terms_id = c.terms_id
   WHERE p.id = pg_temp.k(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.ckey(pk text, who text) RETURNS uuid AS $$
  SELECT c.condicion_key FROM public.diseno_condicion c JOIN public.diseno_promesa p ON p.current_terms_id = c.terms_id
   WHERE p.id = pg_temp.k(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.condk(pk text, keywho text, texto text, who text) RETURNS jsonb AS $$
  SELECT jsonb_build_object('condicion_key', pg_temp.ckey(pk, keywho), 'texto', texto, 'provider_id', pg_temp.uid(who));
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.answer(pk text, who text, cmt text DEFAULT NULL) RETURNS jsonb AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('condicion_id', pg_temp.cid(pk, who), 'comment', cmt));
$$ LANGUAGE sql;
-- The recipients (scenario names) of the ledger rows of one event and occurrence.
CREATE OR REPLACE FUNCTION pg_temp.told(t text, occ text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                WHERE n.event_type = t AND n.occurrence = occ ORDER BY i.p);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nrow(t text, who text, occ text) RETURNS public.diseno_notice AS $$
  SELECT n FROM public.diseno_notice n WHERE n.event_type = t AND n.recipient_id = pg_temp.uid(who) AND n.occurrence = occ;
$$ LANGUAGE sql;
-- Who was asked (event 7) for the condiciones of a promesa in one round.
CREATE OR REPLACE FUNCTION pg_temp.asked(pk text, rnd integer) RETURNS text[] AS $$
  SELECT ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                WHERE n.event_type = 'diseno_condicion_pedida'
                  AND n.occurrence LIKE 'ask:%:' || rnd::text
                  AND n.entitlement_ref IN (SELECT c.id::text FROM public.diseno_condicion c WHERE c.promesa_id = pg_temp.k(pk))
                ORDER BY i.p);
$$ LANGUAGE sql;
-- A Chile day as the reminder occurrence, and noon of that day.
CREATE OR REPLACE FUNCTION pg_temp.day(n integer) RETURNS text AS $$
  SELECT 'day:' || to_char((now() AT TIME ZONE 'America/Santiago')::date + n, 'YYYY-MM-DD');
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.noon(n integer) RETURNS timestamptz AS $$
  SELECT (((now() AT TIME ZONE 'America/Santiago')::date + n) + time '12:00') AT TIME ZONE 'America/Santiago';
$$ LANGUAGE sql;
-- Put a promesa in a state as the owner (final states get a frozen realizador).
CREATE OR REPLACE FUNCTION pg_temp.put_state(pk text, s text) RETURNS void AS $$
DECLARE
  fin boolean := s IN ('revocada', 'cumplida', 'cerrada_con_reparacion');
BEGIN
  UPDATE public.diseno_promesa p
     SET state = s,
         final_realizador_key = CASE WHEN fin THEN pg_temp.uid('marta') END,
         final_realizador_id = CASE WHEN fin THEN pg_temp.uid('marta') END,
         final_realizador_name = CASE WHEN fin THEN 'Marta Ríos' END,
         final_community_ids = CASE WHEN fin THEN '{}'::uuid[] END,
         closed_at = CASE WHEN fin THEN now() END
   WHERE p.id = pg_temp.k(pk);
END;
$$ LANGUAGE plpgsql;
-- Each case 'state/person/act': the promesa is put in that state and the
-- person tries the act; returns every case whose answer is not the expected
-- one, and 'written:<n>' if anything was written. The state is restored.
CREATE OR REPLACE FUNCTION pg_temp.probe(pk text, cases text[], expected text) RETURNS text[] AS $$
DECLARE
  c      text;
  r      text;
  out    text[] := '{}';
  v_orig text;
  n0     bigint;
  n1     bigint;
BEGIN
  SELECT p.state INTO v_orig FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  SELECT (SELECT count(*) FROM public.diseno_promesa_act) + (SELECT count(*) FROM public.diseno_notice) INTO n0;
  FOREACH c IN ARRAY cases LOOP
    PERFORM pg_temp.put_state(pk, split_part(c, '/', 1));
    r := pg_temp.act(split_part(c, '/', 2), pk, split_part(c, '/', 3), '{}'::jsonb);
    IF r IS DISTINCT FROM expected THEN
      out := out || (c || '=' || COALESCE(r, '<null>'));
    END IF;
  END LOOP;
  PERFORM pg_temp.put_state(pk, v_orig);
  SELECT (SELECT count(*) FROM public.diseno_promesa_act) + (SELECT count(*) FROM public.diseno_notice) INTO n1;
  IF n1 <> n0 THEN
    out := out || ('written:' || (n1 - n0)::text);
  END IF;
  RETURN out;
END;
$$ LANGUAGE plpgsql;
-- Row 30 from each open state: Ana assigns Pablo to Marta (the promesa moves
-- to him, with a history row), then ends it (it moves back to Lucía).
CREATE OR REPLACE FUNCTION pg_temp.row30(pk text) RETURNS text[] AS $$
DECLARE
  s   text;
  out text[] := '{}';
  r1  text;
  r2  text;
  c1  uuid;
  c2  uuid;
  h   bigint;
BEGIN
  FOREACH s IN ARRAY ARRAY['borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion',
                           'cumplimiento_declarado', 'en_reclamo'] LOOP
    PERFORM pg_temp.put_state(pk, s);
    r1 := pg_temp.q('ana', format('SELECT public.diseno_contraparte_assign(920001, 2027, %L, %L)::text',
                                  pg_temp.uid('marta'), pg_temp.uid('pablo')));
    SELECT p.contraparte_id INTO c1 FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
    SELECT count(*) INTO h FROM public.diseno_promesa_act a
     WHERE a.promesa_id = pg_temp.k(pk) AND a.act = 'cambio_contraparte' AND a.actor_kind = 'system'
       AND a.from_state = s AND a.to_state = s AND a.actor_id = pg_temp.uid('ana')
       AND a.detail ->> 'to_name' = 'Pablo Rey';
    r2 := pg_temp.q('ana', format('SELECT public.diseno_contraparte_assign(920001, 2027, %L, NULL)::text',
                                  pg_temp.uid('marta')));
    SELECT p.contraparte_id INTO c2 FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
    out := out || (s || ':' || CASE WHEN r1 NOT LIKE 'ERR:%' AND r2 NOT LIKE 'ERR:%'
                                     AND c1 = pg_temp.uid('pablo') AND c2 = pg_temp.uid('lucia') AND h = 1
                                    THEN 'moved'
                                    ELSE format('%s|%s|%s|%s|%s', r1, r2, c1, c2, h) END);
  END LOOP;
  PERFORM pg_temp.put_state(pk, 'propuesta');
  UPDATE public.diseno_promesa p SET contraparte_accepted_round = NULL WHERE p.id = pg_temp.k(pk);
  RETURN out;
END;
$$ LANGUAGE plpgsql;

-- A database made from structure alone has none of the rows a migration wrote. This file reads the settings at
-- their built defaults (20261211100000) and the state table diseno_transition (20261213100200), through the
-- promesa functions and in its checks, so it writes those rows as the migrations do, each only when it is
-- missing. On a database built from the migrations the rows are there and these statements write nothing.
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
-- 0. Catalog (50)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE tb (t text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO tb VALUES ('diseno_promesa'), ('diseno_promesa_terms'), ('diseno_condicion'), ('diseno_hito'),
  ('diseno_promesa_act'), ('diseno_transition'), ('diseno_reminder_item');

SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_promesa) AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_terms)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_condicion) AND NOT EXISTS (SELECT 1 FROM public.diseno_hito)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_act) AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item),
  'the migration wrote no promesa rows');
SELECT is((SELECT count(*)::int FROM pg_class c JOIN tb ON tb.t = c.relname
            WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'), 7, 'the seven tables exist');
SELECT tests.rls_enabled('public', 'diseno_promesa');
SELECT tests.rls_enabled('public', 'diseno_promesa_terms');
SELECT tests.rls_enabled('public', 'diseno_condicion');
SELECT tests.rls_enabled('public', 'diseno_hito');
SELECT tests.rls_enabled('public', 'diseno_promesa_act');
SELECT tests.rls_enabled('public', 'diseno_transition');
SELECT tests.rls_enabled('public', 'diseno_reminder_item');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s|%s:%s:%s:%s', p.polrelid::regclass, p.polname, p.polcmd, p.polpermissive,
                                     p.polroles::regrole[]::text)
                         FROM pg_policy p JOIN tb ON p.polrelid = ('public.' || tb.t)::regclass)),
  pg_temp.sorted(ARRAY[
    'diseno_condicion|diseno_condicion_read:r:t:{authenticated}',
    'diseno_condicion|forced_password_change_guard:*:f:{authenticated}',
    'diseno_hito|diseno_hito_read:r:t:{authenticated}',
    'diseno_hito|forced_password_change_guard:*:f:{authenticated}',
    'diseno_promesa|diseno_promesa_read:r:t:{authenticated}',
    'diseno_promesa|forced_password_change_guard:*:f:{authenticated}',
    'diseno_promesa_act|diseno_alert_private:r:f:{authenticated}',
    'diseno_promesa_act|diseno_promesa_act_read:r:t:{authenticated}',
    'diseno_promesa_act|forced_password_change_guard:*:f:{authenticated}',
    'diseno_promesa_terms|diseno_promesa_terms_read:r:t:{authenticated}',
    'diseno_promesa_terms|forced_password_change_guard:*:f:{authenticated}',
    'diseno_reminder_item|forced_password_change_guard:*:f:{authenticated}',
    'diseno_transition|diseno_transition_read:r:t:{authenticated}',
    'diseno_transition|forced_password_change_guard:*:f:{authenticated}']),
  'one permissive SELECT rule per readable table, the alert restriction and the forced-password-change guard');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s', c.relname,
                                     CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                     a.privilege_type)
                         FROM pg_class c JOIN tb ON tb.t = c.relname, aclexplode(c.relacl) a
                        WHERE c.relnamespace = 'public'::regnamespace
                          AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))),
  pg_temp.sorted(ARRAY['diseno_hito:authenticated:SELECT', 'diseno_promesa:authenticated:SELECT',
                       'diseno_promesa_act:authenticated:SELECT', 'diseno_promesa_terms:authenticated:SELECT',
                       'diseno_transition:authenticated:SELECT']),
  'table grants: SELECT to authenticated on five tables; the condiciones by column; nothing on the reminder items');
SELECT ok(has_column_privilege('authenticated', 'public.diseno_condicion', 'texto', 'SELECT')
          AND has_column_privilege('authenticated', 'public.diseno_condicion', 'answer', 'SELECT')
          AND NOT has_column_privilege('authenticated', 'public.diseno_condicion', 'answer_comment', 'SELECT')
          AND NOT has_column_privilege('anon', 'public.diseno_condicion', 'texto', 'SELECT'),
  'the comment of an answer is not a readable column of the condiciones');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['anon', 'service_role']) r,
                unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege(r, 'public.' || tb.t, op))
  AND NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege('authenticated', 'public.' || tb.t, op))
  AND NOT has_sequence_privilege('authenticated', 'public.diseno_promesa_act_id_seq', 'USAGE')
  AND NOT has_sequence_privilege('service_role', 'public.diseno_promesa_act_id_seq', 'USAGE'),
  'no browser role writes any of the seven tables; anon and service_role hold nothing');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s.%s', t.tgrelid::regclass, t.tgname) FROM pg_trigger t JOIN tb
                          ON t.tgrelid = ('public.' || tb.t)::regclass WHERE NOT t.tgisinternal)),
  pg_temp.sorted(ARRAY['diseno_condicion.diseno_condicion_identity', 'diseno_promesa.diseno_promesa_identity',
                       'diseno_promesa_act.diseno_promesa_act_append_only']),
  'the identity guards and the append-only guard of the history');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)
                         FROM pg_constraint c
                         JOIN tb ON c.conrelid = ('public.' || tb.t)::regclass
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                        WHERE c.contype = 'f')),
  pg_temp.sorted(ARRAY[
    'diseno_promesa.contraparte_id>profiles:n', 'diseno_promesa.created_by>profiles:n',
    'diseno_promesa.diseno_id>diseno:c', 'diseno_promesa.en_apoyo_de>diseno_promesa:n',
    'diseno_promesa.final_realizador_id>profiles:n', 'diseno_promesa.nace_de>diseno_promesa:n',
    'diseno_promesa.school_id>schools:c',
    'diseno_promesa_terms.created_by>profiles:n', 'diseno_promesa_terms.promesa_id>diseno_promesa:c',
    'diseno_promesa_terms.school_id>schools:c',
    'diseno_condicion.promesa_id>diseno_promesa:c', 'diseno_condicion.provider_id>profiles:n',
    'diseno_condicion.school_id>schools:c', 'diseno_condicion.terms_id>diseno_promesa_terms:c',
    'diseno_hito.promesa_id>diseno_promesa:c', 'diseno_hito.school_id>schools:c',
    'diseno_hito.terms_id>diseno_promesa_terms:c',
    'diseno_promesa_act.actor_id>profiles:n', 'diseno_promesa_act.diseno_id>diseno:c',
    'diseno_promesa_act.promesa_id>diseno_promesa:c', 'diseno_promesa_act.school_id>schools:c',
    'diseno_reminder_item.notice_id>diseno_notice:c', 'diseno_reminder_item.promesa_id>diseno_promesa:c',
    'diseno_reminder_item.recipient_id>profiles:c', 'diseno_reminder_item.school_id>schools:c']),
  'every reference: schools, diseños and the promesa CASCADE; people SET NULL (a reminder item goes with its person); «en apoyo de» and «nace de» SET NULL');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s', c.conname,
                                     CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                                     (SELECT string_agg(a.attname, ',' ORDER BY x.ord)
                                        FROM unnest(c.conkey) WITH ORDINALITY AS x(attnum, ord)
                                        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = x.attnum))
                         FROM pg_constraint c JOIN tb ON c.conrelid = ('public.' || tb.t)::regclass
                        WHERE c.contype = 'u')),
  pg_temp.sorted(ARRAY['diseno_condicion_key_once:immediate:terms_id,condicion_key,active_mark',
                       'diseno_hito_key_once:immediate:terms_id,hito_key,active_mark',
                       'diseno_promesa_one_open:immediate:diseno_id,practica_key,open_mark',
                       'diseno_promesa_terms_no_once:immediate:promesa_id,terms_no',
                       'diseno_promesa_terms_one_open:immediate:promesa_id,open_mark']),
  'the keys are named keys of the tables, checked at once; the partial ones carry a mark');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s.%s', a.attrelid::regclass, a.attname)
                         FROM pg_attribute a JOIN tb ON a.attrelid = ('public.' || tb.t)::regclass
                        WHERE a.attgenerated = 's' AND NOT a.attisdropped)),
  pg_temp.sorted(ARRAY['diseno_condicion.active_mark', 'diseno_hito.active_mark', 'diseno_promesa.open_mark',
                       'diseno_promesa_terms.open_mark']),
  'the four marks are stored generated columns, and the only ones');
SELECT is(
  ARRAY(SELECT format('%s:%s', release, count(*)) FROM public.diseno_transition GROUP BY release ORDER BY release),
  ARRAY['3:20', '4:38'],
  'the whole state table: 20 rows of release 3, 38 of release 4');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean, svc_x boolean, secdef boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_norm_text(text)',                                                     false, false, false),
  ('public.diseno_try_uuid(text)',                                                      false, false, false),
  ('public.diseno_try_date(text)',                                                      false, false, false),
  ('public.diseno_person_communities(uuid, integer)',                                   false, false, true),
  ('public.diseno_has_school_role_for(uuid, integer)',                                  false, false, true),
  ('public.diseno_is_promesa_contraparte_for(uuid, uuid)',                              false, false, true),
  ('public.diseno_is_promesa_provider_for(uuid, uuid)',                                 false, false, true),
  ('public.diseno_in_audience_for(uuid, uuid)',                                         false, false, true),
  ('public.diseno_can_read_promesa_for(uuid, uuid)',                                    false, false, true),
  ('public.diseno_sees_early_history_for(uuid, uuid)',                                  false, false, true),
  ('public.diseno_promesa_audience(uuid)',                                              false, false, true),
  ('public.diseno_promesa_needs_contraparte(uuid)',                                     false, false, true),
  ('public.diseno_promesa_payload(uuid, uuid)',                                         false, false, true),
  ('public.diseno_promesa_log(uuid, text, uuid, text, text, text, text, jsonb)',        false, false, true),
  ('public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb)',     false, false, true),
  ('public.diseno_is_contraparte_of_for(uuid, uuid)',                                   false, false, true),
  ('public.diseno_on_contraparte_changed(uuid)',                                        false, false, true),
  ('public.diseno_notice_check(uuid)',                                                  false, false, true),
  ('public.diseno_reminder11_due(date)',                                                false, false, true),
  ('public.diseno_is_promesa_contraparte(uuid)',                                        true,  false, true),
  ('public.diseno_is_promesa_provider(uuid)',                                           true,  false, true),
  ('public.diseno_in_audience(uuid)',                                                   true,  false, true),
  ('public.diseno_can_read_promesa(uuid)',                                              true,  false, true),
  ('public.diseno_sees_early_history(uuid)',                                            true,  false, true),
  ('public.diseno_promesa_save(uuid, uuid, text, jsonb)',                               true,  false, true),
  ('public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb)',                 true,  false, true),
  ('public.diseno_promesa_view(uuid)',                                                  true,  false, true),
  ('public.diseno_promesas_of(uuid)',                                                   true,  false, true),
  ('public.diseno_promesa_form(uuid)',                                                  true,  false, true),
  ('public.diseno_promesa_people(uuid, text)',                                          true,  false, true),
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

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (920001) on, school B (920002) off; the
-- switch rows are written before any role exists.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27p_' || p, 'd27p-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'lucia', 'raul', 'carla', 'bruno', 'elena', 'diego',
                  'sofia', 'nora', 'hugo', 'mario']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('lucia', 'Lucía Mena'),
  ('raul', 'Raúl Soto'), ('carla', 'Carla Núñez'), ('bruno', 'Bruno Vega'), ('elena', 'Elena Paz'),
  ('diego', 'Diego Lara'), ('sofia', 'Sofía Bravo'), ('nora', 'Nora Vidal'), ('hugo', 'Hugo Sáez'),
  ('mario', 'Mario Gil')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (920001, 'D27P Colegio Los Aromos (pgTAP 200)'),
  (920002, 'D27P Escuela El Maitén (pgTAP 200)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (920001, true), (920002, false);
-- C1: Marta, Raúl, Carla, Bruno, led by Lucía. C2: Diego, no leader. Elena's
-- role and the equipo directivo have no community.
INSERT INTO public.growth_communities (id, school_id, name) VALUES
  ('20000000-0000-4000-8000-0000000000c1', 920001, 'D27P Comunidad Uno (pgTAP 200)'),
  ('20000000-0000-4000-8000-0000000000c2', 920001, 'D27P Comunidad Dos (pgTAP 200)');
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, c::uuid, true FROM (VALUES
  ('ana',   'equipo_directivo', 920001,        NULL),
  ('pablo', 'equipo_directivo', 920001,        NULL),
  ('marta', 'docente',          920001,        '20000000-0000-4000-8000-0000000000c1'),
  ('lucia', 'lider_comunidad',  920001,        '20000000-0000-4000-8000-0000000000c1'),
  ('raul',  'docente',          920001,        '20000000-0000-4000-8000-0000000000c1'),
  ('carla', 'docente',          920001,        '20000000-0000-4000-8000-0000000000c1'),
  ('bruno', 'docente',          920001,        '20000000-0000-4000-8000-0000000000c1'),
  ('elena', 'docente',          920001,        NULL),
  ('diego', 'docente',          920001,        '20000000-0000-4000-8000-0000000000c2'),
  ('sofia', 'consultor',        NULL::integer, NULL),
  ('nora',  'admin',            NULL::integer, NULL),
  ('mario', 'consultor',        NULL::integer, NULL),
  ('hugo',  'docente',          920002,        NULL)) v(p, r, s, c);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 920001, true, 'monitoring'),
  (pg_temp.uid('mario'), 920002, true, 'monitoring');

-- The rubrics: Evaluación of the course's grade (three prácticas), Liderazgo
-- (a school vía, no grade). Their snapshots are fixed as the basis of the
-- diseños below.
INSERT INTO k VALUES
  ('m1', '20000000-0000-4000-8000-0000000001a1'), ('m2', '20000000-0000-4000-8000-0000000001a2'),
  ('m3', '20000000-0000-4000-8000-0000000001a3'), ('l1', '20000000-0000-4000-8000-0000000001b1'),
  ('l2', '20000000-0000-4000-8000-0000000001b2'),
  ('TE', '20000000-0000-4000-8000-0000000002e1'), ('TL', '20000000-0000-4000-8000-0000000002e2'),
  ('SE', '20000000-0000-4000-8000-0000000003e1'), ('SL', '20000000-0000-4000-8000-0000000003e2'),
  ('C1', '20000000-0000-4000-8000-0000000000c1'),
  ('d5', '20000000-0000-4000-8000-000000000d05'), ('d1C', '20000000-0000-4000-8000-000000000d01'),
  ('dLid', '20000000-0000-4000-8000-000000000da1'), ('dB', '20000000-0000-4000-8000-000000000db5');
CREATE OR REPLACE FUNCTION pg_temp.md(m text, nm text, ord integer) RETURNS jsonb AS $$
  SELECT jsonb_build_object('id', pg_temp.k(m), 'name', nm, 'display_order', ord,
                            'indicators', jsonb_build_array(jsonb_build_object(
                              'id', gen_random_uuid(), 'name', 'Criterios claros', 'category', 'profundidad',
                              'display_order', 1, 'level_2_descriptor', btrim(nm) || ' nivel 2')));
$$ LANGUAGE sql;
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (920090, 'Grade 200 quinto', 920090);
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  (pg_temp.k('TE'), 'evaluacion', '200.1', 'D27P Evaluación (pgTAP 200)', 'published', 920090),
  (pg_temp.k('TL'), 'liderazgo',  '200.1', 'D27P Liderazgo (pgTAP 200)', 'published', NULL);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('SE'), pg_temp.k('TE'), '200.1', jsonb_build_object('objectives', jsonb_build_array(
     jsonb_build_object('id', gen_random_uuid(), 'name', 'Diseño de la evaluación', 'display_order', 1,
                        'modules', jsonb_build_array(pg_temp.md('m1', 'Construcción de rúbricas', 1),
                                                     pg_temp.md('m2', 'Retroalimentación oportuna', 2),
                                                     pg_temp.md('m3', 'Autoevaluación', 3))))),
   '2026-02-01T12:00:00Z'),
  (pg_temp.k('SL'), pg_temp.k('TL'), '200.1', jsonb_build_object('objectives', jsonb_build_array(
     jsonb_build_object('id', gen_random_uuid(), 'name', 'Conducción', 'display_order', 1,
                        'modules', jsonb_build_array(pg_temp.md('l1', 'Visión compartida', 1),
                                                     pg_temp.md('l2', 'Metas compartidas', 2))))),
   '2026-02-01T12:00:00Z');

-- 2027, confirmed. School A: 5 BASICO A (Marta), 1 BASICO C (Diego), the vía
-- Liderazgo (Ana). School B (off): 5 BASICO A (Hugo).
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  ('20000000-0000-4000-8000-0000000270a0', 920001, 2027, 300, ARRAY['1_basico', '5_basico'],
   '{"1_basico": 1, "5_basico": 1}', 'semestral', 3, true, 'confirmed', '{}', now()),
  ('20000000-0000-4000-8000-0000000270b0', 920002, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2,
   true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
VALUES
  ('20000000-0000-4000-8000-0000000275a0', '20000000-0000-4000-8000-0000000270a0', 920001, 2027, '5_basico', '5 BASICO A', 920090, 'opens'),
  ('20000000-0000-4000-8000-0000000271c0', '20000000-0000-4000-8000-0000000270a0', 920001, 2027, '1_basico', '1 BASICO C', 920090, 'opens'),
  ('20000000-0000-4000-8000-0000000275f0', '20000000-0000-4000-8000-0000000270b0', 920002, 2027, '5_basico', '5 BASICO A', 920090, 'opens');
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT sy::uuid, s, 2027, cy::uuid, area, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('20000000-0000-4000-8000-0000000270a0', 920001, '20000000-0000-4000-8000-0000000275a0', NULL, 'marta', 'Marta Ríos'),
  ('20000000-0000-4000-8000-0000000270a0', 920001, '20000000-0000-4000-8000-0000000271c0', NULL, 'diego', 'Diego Lara'),
  ('20000000-0000-4000-8000-0000000270a0', 920001, NULL, 'liderazgo', 'ana', 'Ana Fuentes'),
  ('20000000-0000-4000-8000-0000000270b0', 920002, '20000000-0000-4000-8000-0000000275f0', NULL, 'hugo', 'Hugo Sáez'))
  v(sy, s, cy, area, p, n);
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  (pg_temp.k('d5'),   920001, 2027, 'course', '20000000-0000-4000-8000-0000000275a0', NULL, '5 BASICO A', 'job'),
  (pg_temp.k('d1C'),  920001, 2027, 'course', '20000000-0000-4000-8000-0000000271c0', NULL, '1 BASICO C', 'job'),
  (pg_temp.k('dLid'), 920001, 2027, 'via', NULL, 'liderazgo', 'Liderazgo', 'job'),
  (pg_temp.k('dB'),   920002, 2027, 'course', '20000000-0000-4000-8000-0000000275f0', NULL, '5 BASICO A', 'job');
INSERT INTO public.diseno_ruta_basis (diseno_id, school_id, area, template_snapshot_id, basis) VALUES
  (pg_temp.k('d5'),   920001, 'evaluacion', pg_temp.k('SE'), 'published'),
  (pg_temp.k('d1C'),  920001, 'evaluacion', pg_temp.k('SE'), 'published'),
  (pg_temp.k('dLid'), 920001, 'liderazgo',  pg_temp.k('SL'), 'published'),
  (pg_temp.k('dB'),   920002, 'evaluacion', pg_temp.k('SE'), 'published');

-- ---------------------------------------------------------------------------
-- 1. A draft; S29: only its person a cargo reads it (10)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.save('marta', 'd5', 'P1', pg_temp.full_fields('evaluacion:construccion de rubricas', jsonb_build_array(
            pg_temp.cond('Dos horas de planificación conjunta', 'raul'),
            pg_temp.cond('Revisar las rúbricas antes de aplicarlas', 'elena')))),
  'saved', 'Marta writes a draft for a práctica of her ruta');
SELECT ok(p.state = 'borrador' AND p.proposal_round = 0 AND p.contraparte_id IS NULL AND p.deleted_at IS NULL
          AND p.module_id = pg_temp.k('m1') AND p.area = 'evaluacion' AND p.via_name = public.diseno_area_label('evaluacion')
          AND p.proceso_name = 'Diseño de la evaluación' AND p.practica_name = 'Construcción de rúbricas'
          AND p.nivel_partida = 1 AND p.created_by = pg_temp.uid('marta') AND p.created_by_name = 'Marta Ríos'
          AND t.terms_no = 1 AND t.kind = 'original' AND t.status = 'editing' AND t.nivel_prometido = 3
          AND t.fecha = '2027-11-30' AND t.promesa_id = p.id
          AND (SELECT count(*) = 2 AND bool_and(c.answer = 'pending' AND c.provider_id = c.provider_key)
                 FROM public.diseno_condicion c WHERE c.terms_id = t.id AND c.removed_at IS NULL)
          AND (SELECT count(*) = 1 AND bool_and(h.mes_inicio = '2027-04-01' AND h.fecha_fin = '2027-05-31')
                 FROM public.diseno_hito h WHERE h.terms_id = t.id AND h.removed_at IS NULL),
  '... in «Borrador», with the three names of the práctica frozen, one set of terms, two condiciones and a hito')
FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
WHERE p.id = pg_temp.k('P1');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_promesa_act WHERE promesa_id = pg_temp.k('P1'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE payload ->> 'path' = '/diseno/promesas/' || pg_temp.k('P1')),
  '... a draft writes no history and tells nobody');
SELECT is(pg_temp.puede_all(ARRAY['marta'], 'P1'), ARRAY['marta:editar,eliminar,proponer'],
  'Marta may edit, delete or propose her draft');
SELECT is(pg_temp.sees('marta', 'P1'), 'all', 'Marta reads her draft');
SELECT is(pg_temp.sees_all(ARRAY['ana', 'pablo', 'sofia', 'nora', 'lucia', 'raul', 'carla', 'bruno', 'elena', 'diego',
                                 'hugo', 'mario'], 'P1'),
          pg_temp.all_as(ARRAY['ana', 'pablo', 'sofia', 'nora', 'lucia', 'raul', 'carla', 'bruno', 'elena', 'diego',
                               'hugo', 'mario'], 'none'),
  'S29: nobody else reads a draft, by the page or any table: not the equipo directivo, the consultor, the admin, the leader or the people it names');
SELECT is(ARRAY[
    pg_temp.save_x('lucia', 'd5', 'P1', 'borrador', '{}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1dup', NULL, '{"practica_key": "evaluacion:construccion de rubricas"}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1x', NULL, '{"practica_key": "evaluacion:no existe"}'::jsonb),
    pg_temp.save_x('diego', 'd5', 'P1y', NULL, '{"practica_key": "evaluacion:autoevaluacion"}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador', '{"foo": 1}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador', jsonb_build_object('condiciones', jsonb_build_array(pg_temp.cond('x', 'hugo')))),
    pg_temp.save_x('marta', 'd5', 'P1', 'devuelta', '{}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador', '{"fecha": "2028-01-01"}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador', jsonb_build_object('condiciones', jsonb_build_array(pg_temp.cond('x', 'marta')))),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador', '{"practica_key": "evaluacion:autoevaluacion"}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador', '{"nivel_partida": 5}'::jsonb),
    pg_temp.save_x('marta', 'd5', 'P1', 'borrador',
                   '{"hitos": [{"nombre": "x", "mes_inicio": "2027-06", "fecha_fin": "2027-05-01"}]}'::jsonb)],
  ARRAY['P0002:not_found', '55000:practica_taken', '22023:unknown_practica', 'P0002:not_found', '22023:unknown_field',
        '22023:provider_not_eligible', '55000:stale', '22023:invalid_fecha', '22023:provider_not_eligible',
        '22023:practica_frozen', '22023:invalid_nivel', '22023:invalid_hitos'],
  'the refusals: Lucía cannot edit it; one open promesa per práctica; an unknown práctica; Diego is not a cargo; an unknown field; a provider of another school, or Marta herself; a stale state; a date outside the year; a frozen práctica; a level out of range; a hito ending before it starts');
SELECT ok((SELECT count(*) = 1 FROM public.diseno_promesa WHERE diseno_id = pg_temp.k('d5'))
          AND pg_temp.k('P1dup') IS NULL AND pg_temp.k('P1x') IS NULL AND pg_temp.k('P1y') IS NULL
          AND (SELECT count(*) = 2 FROM public.diseno_condicion WHERE promesa_id = pg_temp.k('P1') AND removed_at IS NULL)
          AND (SELECT count(*) = 1 FROM public.diseno_hito WHERE promesa_id = pg_temp.k('P1') AND removed_at IS NULL)
          AND (SELECT nivel_partida = 1 FROM public.diseno_promesa WHERE id = pg_temp.k('P1'))
          AND (SELECT fecha = '2027-11-30' FROM public.diseno_promesa_terms WHERE promesa_id = pg_temp.k('P1')),
  '... each refusal writes nothing');
SELECT is(pg_temp.save('marta', 'd5', 'P2', '{"practica_key": "evaluacion:retroalimentacion oportuna"}'::jsonb), 'saved',
  'Marta writes a second draft for another práctica');
SELECT is(pg_temp.act('marta', 'P2', 'proponer'), '22023:invalid_niveles', '... which cannot be proposed while incomplete');

-- ---------------------------------------------------------------------------
-- 2. The proposal (round 1): events 6 and 7; S29's exception (10)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'P1', 'proponer'), 'state=propuesta', 'Marta proposes her promesa');
SELECT ok(p.state = 'propuesta' AND p.proposal_round = 1 AND p.contraparte_id = pg_temp.uid('lucia')
          AND p.contraparte_name = 'Lucía Mena' AND p.contraparte_accepted_round IS NULL AND p.proposed_at IS NOT NULL
          AND t.status = 'proposed',
  '... the contraparte resolved now (Lucía) is fixed on it, round 1, the terms proposed')
FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
WHERE p.id = pg_temp.k('P1');
SELECT is(pg_temp.told('diseno_promesa_propuesta', 'propose:' || pg_temp.k('P1') || ':1'), ARRAY['lucia'],
  'event 6 to the contraparte only');
SELECT is(pg_temp.asked('P1', 1), ARRAY['elena', 'raul'], 'event 7 to each provider');
SELECT ok((SELECT bool_and(public.diseno_notice_check(n.id) = 'send' AND n.channel = 'notice_email')
             FROM public.diseno_notice n
            WHERE n.payload ->> 'path' = '/diseno/promesas/' || pg_temp.k('P1')),
  '... notice and email, and each is entitled to it now');
SELECT is(ARRAY(SELECT a.act || ':' || a.actor_kind || ':' || a.from_state || '>' || a.to_state || ':' || a.proposal_round
                  || ':' || (a.detail ->> 'asked')
                  FROM public.diseno_promesa_act a WHERE a.promesa_id = pg_temp.k('P1') ORDER BY a.id),
  ARRAY['proponer:realizador:borrador>propuesta:1:2'], 'the history holds the proposal');
SELECT is(pg_temp.sees_all(ARRAY['lucia', 'raul', 'elena', 'marta'], 'P1'),
          pg_temp.all_as(ARRAY['lucia', 'raul', 'elena', 'marta'], 'all'),
  'S29''s exception: the contraparte and the people named in a condición read it from «Propuesta»');
SELECT is(pg_temp.sees_all(ARRAY['ana', 'pablo', 'sofia', 'nora', 'carla', 'bruno', 'diego', 'hugo', 'mario'], 'P1'),
          pg_temp.all_as(ARRAY['ana', 'pablo', 'sofia', 'nora', 'carla', 'bruno', 'diego', 'hugo', 'mario'], 'none'),
  '... nobody else does yet');
SELECT is(pg_temp.q_all(ARRAY['lucia', 'raul', 'carla'],
            'SELECT string_agg((x ->> ''as'') || '':'' || (x ->> ''subject_label'') || '':'' || (x ->> ''realizador_name''), '','' ORDER BY x ->> ''as'')
               FROM jsonb_array_elements(public.diseno_esperan_respuesta()) x'),
  ARRAY['lucia:contraparte:5 BASICO A:Marta Ríos', 'raul:provider:5 BASICO A:Marta Ríos', 'carla:<null>'],
  '«Esperan tu respuesta»: Lucía as contraparte, Raúl as provider, nothing for Carla');
SELECT is(pg_temp.puede_all(ARRAY['marta', 'lucia', 'raul', 'elena', 'carla'], 'P1'),
  ARRAY['marta:retirar', 'lucia:aceptar,devolver', 'raul:cuenta_conmigo,no_puedo', 'elena:cuenta_conmigo,no_puedo', 'carla:'],
  'what each may do in «Propuesta»');

-- ---------------------------------------------------------------------------
-- 3. Answers, return and re-send; S12, S12b (38)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('raul', 'P1', 'cuenta_conmigo', pg_temp.answer('P1', 'raul')), 'state=propuesta',
  'Raúl answers «Cuenta conmigo»');
SELECT ok((SELECT c.answer = 'cuenta_conmigo' AND c.agreed_texto = c.texto AND c.agreed_provider_key = pg_temp.uid('raul')
                  AND c.answered_round = 1 AND c.answered_at IS NOT NULL
             FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('P1', 'raul'))
          AND pg_temp.told('diseno_condicion_respondida', 'answer:' || pg_temp.cid('P1', 'raul') || ':1:cuenta_conmigo')
              = ARRAY['marta'],
  '... his answer and what he answered are kept; Marta is told (event 8)');
SELECT is(pg_temp.act('raul', 'P1', 'cuenta_conmigo', pg_temp.answer('P1', 'raul')), '22023:condicion_not_pending',
  'Raúl cannot answer twice');
SELECT is(pg_temp.act('raul', 'P1', 'cuenta_conmigo', pg_temp.answer('P1', 'elena')), '22023:not_your_condicion',
  'Raúl cannot answer Elena''s condición');
SELECT is(pg_temp.act('elena', 'P1', 'no_puedo', pg_temp.answer('P1', 'elena')), '22023:comment_required',
  '«No puedo» needs a comment');
SELECT is(pg_temp.act('elena', 'P1', 'no_puedo', pg_temp.answer('P1', 'elena', 'No tengo horas libres ese mes')),
  'state=devuelta', 'Elena answers «No puedo»: the promesa is returned');
SELECT ok(p.state = 'devuelta' AND t.status = 'editing'
          AND (SELECT c.answer = 'no_puedo' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('P1', 'elena'))
          AND (SELECT c.answer = 'cuenta_conmigo' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('P1', 'raul')),
  '... the terms can be edited again; Raúl''s answer stays')
FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
WHERE p.id = pg_temp.k('P1');
SELECT is(pg_temp.keys((pg_temp.nrow('diseno_condicion_respondida', 'marta',
                                     'answer:' || pg_temp.cid('P1', 'elena') || ':1:no_puedo')).payload),
  ARRAY['actor_name', 'answer', 'path', 'provider_name', 'realizador_name', 'school_name', 'subject_kind',
        'subject_label', 'to'],
  'event 8 to Marta carries names, the course label and the path only');
SELECT is(pg_temp.act_x('lucia', 'P1', 'aceptar', 'propuesta', 1,
                        (SELECT current_terms_id FROM public.diseno_promesa WHERE id = pg_temp.k('P1')), '{}'::jsonb),
  '55000:stale', 'Lucía''s acceptance of round 1 arrives after the return: stale');
SELECT is(pg_temp.act('lucia', 'P1', 'devolver', '{"comment": "x"}'::jsonb), '55000:invalid_transition',
  'a returned promesa cannot be returned again');
SELECT is(pg_temp.save('marta', 'd5', 'P1', jsonb_build_object('condiciones', jsonb_build_array(
            pg_temp.condk('P1', 'raul', 'Dos horas de planificación conjunta', 'raul'),
            pg_temp.condk('P1', 'elena', 'Revisar las rúbricas una vez al mes', 'elena')))),
  'saved', 'Marta edits the returned promesa: Elena''s condición gets a new text');
SELECT is(pg_temp.act('marta', 'P1', 'proponer'), 'state=propuesta', '... and sends it again (round 2)');
SELECT is(pg_temp.asked('P1', 2), ARRAY['elena'], 'S12b: Elena, whose condición changed, is asked again; Raúl is not');
SELECT ok((SELECT c.answer = 'cuenta_conmigo' AND c.answered_round = 1 FROM public.diseno_condicion c
            WHERE c.id = pg_temp.cid('P1', 'raul'))
          AND (SELECT c.answer = 'pending' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('P1', 'elena')),
  '... Raúl''s «Cuenta conmigo» is kept, Elena''s answer is pending again');
SELECT is(pg_temp.told('diseno_promesa_propuesta', 'propose:' || pg_temp.k('P1') || ':2'), ARRAY['lucia'],
  '... Lucía is asked to answer again');
SELECT is(pg_temp.act_x('lucia', 'P1', 'aceptar', 'propuesta', 1,
                        (SELECT current_terms_id FROM public.diseno_promesa WHERE id = pg_temp.k('P1')), '{}'::jsonb),
  '55000:stale', 'S12b: an answer to round 1 after the re-send is refused (stale)');
SELECT is(pg_temp.act('lucia', 'P1', 'devolver'), '22023:comment_required', 'returning needs a comment');
SELECT is(pg_temp.act('lucia', 'P1', 'devolver', '{"comment": "Falta precisar la evidencia"}'::jsonb), 'state=devuelta',
  'Lucía returns it');
SELECT is(pg_temp.told('diseno_promesa_devuelta', 'return:' || pg_temp.k('P1') || ':2'), ARRAY['marta'],
  'event 9 to Marta');
SELECT is(pg_temp.save('marta', 'd5', 'P1', jsonb_build_object('condiciones', jsonb_build_array(
            pg_temp.condk('P1', 'raul', 'Dos horas de planificación conjunta', 'raul'),
            pg_temp.condk('P1', 'elena', 'Revisar las rúbricas una vez al mes', 'bruno')))),
  'saved', 'Marta names Bruno instead of Elena for the second condición');
SELECT ok((SELECT count(*) = 1 FROM public.diseno_condicion c
            WHERE c.promesa_id = pg_temp.k('P1') AND c.provider_key = pg_temp.uid('elena') AND c.removed_at IS NOT NULL)
          AND (SELECT c.condicion_key = (SELECT e.condicion_key FROM public.diseno_condicion e
                                          WHERE e.promesa_id = pg_temp.k('P1') AND e.provider_key = pg_temp.uid('elena'))
                      AND c.answer = 'pending' AND c.provider_name = 'Bruno Vega'
                 FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('P1', 'bruno')),
  '... Elena''s row is ended and a new row under the same key names Bruno');
SELECT is(pg_temp.act('marta', 'P1', 'proponer'), 'state=propuesta', '... and sends it again (round 3)');
SELECT is(pg_temp.asked('P1', 3), ARRAY['bruno'], 'S12b: the new person is asked; Raúl is not');
SELECT is(pg_temp.sees('elena', 'P1'), 'none', 'Elena, no longer named, reads nothing of it');
SELECT is(pg_temp.act('marta', 'P1', 'retirar'), 'state=borrador', 'Marta withdraws the proposal');
SELECT ok(p.state = 'borrador' AND p.proposal_round = 3 AND p.contraparte_id = pg_temp.uid('lucia')
          AND p.contraparte_accepted_round IS NULL AND t.status = 'editing',
  '... back to «Borrador», the round and the contraparte kept')
FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
WHERE p.id = pg_temp.k('P1');
SELECT is(pg_temp.sees_all(ARRAY['lucia', 'raul', 'bruno'], 'P1'), pg_temp.all_as(ARRAY['lucia', 'raul', 'bruno'], 'none'),
  '... a draft again: the contraparte and the providers read nothing');
SELECT is(pg_temp.save('marta', 'd5', 'P1', jsonb_build_object('condiciones', jsonb_build_array(
            pg_temp.condk('P1', 'raul', 'Tres horas de planificación conjunta', 'raul'),
            pg_temp.condk('P1', 'bruno', 'Revisar las rúbricas una vez al mes', 'bruno')))),
  'saved', 'Marta changes the text of Raúl''s condición');
SELECT is(pg_temp.act('marta', 'P1', 'proponer'), 'state=propuesta', '... and proposes (round 4)');
SELECT is(pg_temp.asked('P1', 4), ARRAY['bruno', 'raul'], 'S12b: Raúl, whose text changed, is asked again');
SELECT is(pg_temp.act('lucia', 'P1', 'aceptar'), 'state=propuesta',
  'S12: Lucía accepts while Raúl and Bruno have not answered: it stays «Propuesta»');
SELECT is(pg_temp.puede_all(ARRAY['lucia'], 'P1'), ARRAY['lucia:devolver'], '... she may still return it, not accept twice');
SELECT is(pg_temp.act('lucia', 'P1', 'aceptar'), '55000:already_accepted', '... a second acceptance is refused');
SELECT is(pg_temp.act('bruno', 'P1', 'cuenta_conmigo', pg_temp.answer('P1', 'bruno', 'Los martes en la tarde')),
  'state=propuesta', 'Bruno answers «Cuenta conmigo»: still «Propuesta»');
SELECT is(pg_temp.act('raul', 'P1', 'cuenta_conmigo', pg_temp.answer('P1', 'raul')), 'state=prometida',
  'S12: Raúl answers «Cuenta conmigo»: it becomes «Prometida»');
SELECT ok(p.state = 'prometida' AND p.made_at IS NOT NULL AND p.contraparte_accepted_round = 4
          AND t.status = 'agreed' AND t.decided_at IS NOT NULL AND p.open_mark,
  '... made, the terms agreed')
FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
WHERE p.id = pg_temp.k('P1');
SELECT is(pg_temp.told('diseno_promesa_hecha', 'made:' || pg_temp.k('P1')),
  ARRAY['ana', 'bruno', 'carla', 'lucia', 'marta', 'pablo'],
  'event 10 to Marta and her audience (her community and the equipo directivo), not to Raúl who made it so');
SELECT ok((SELECT bool_and(CASE WHEN n.recipient_id = pg_temp.uid('marta')
                                THEN n.channel = 'notice_email' AND n.entitlement = 'realizador'
                                ELSE n.channel = 'notice' AND n.entitlement = 'audience' END
                           AND n.entitlement_ref = pg_temp.k('P1')::text AND n.event_no = 10
                           AND public.diseno_notice_check(n.id) = 'send')
             FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_promesa_hecha' AND n.occurrence = 'made:' || pg_temp.k('P1')),
  '... Marta by notice and email as realizador, the audience by notice; each entitled now');

-- ---------------------------------------------------------------------------
-- 4. Made: S10, S11b, S29; the readers (15)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.sees_all(ARRAY['ana', 'pablo', 'sofia', 'nora', 'lucia', 'raul', 'carla', 'bruno'], 'P1'),
          pg_temp.all_as(ARRAY['ana', 'pablo', 'sofia', 'nora', 'lucia', 'raul', 'carla', 'bruno'], 'all'),
  'S29 and S10: from «Prometida» the overseers and Marta''s community read it');
SELECT is(pg_temp.sees_all(ARRAY['diego', 'hugo', 'mario', 'elena'], 'P1'),
          pg_temp.all_as(ARRAY['diego', 'hugo', 'mario', 'elena'], 'none'),
  'S11b: Diego (another community), Hugo and Mario (school B), and Elena (no community, no longer named) read nothing');
SELECT is(pg_temp.hist('carla', 'P1'), 'cuenta_conmigo:prometida', 'S10: Carla reads the history from the making on');
-- Second mend of the third reading (2): the caller form of the audience
-- answers only for a promesa the caller may read now. Carla belongs to the
-- audience of Marta's draft P2 (the internal rule says so), yet asked about
-- it she gets the answer of an id that does not exist; about P1, made, she
-- gets true as before.
SELECT is(ARRAY[public.diseno_in_audience_for(pg_temp.uid('carla'), pg_temp.k('P2'))::text,
                (SELECT p.state FROM public.diseno_promesa p WHERE p.id = pg_temp.k('P2')),
                pg_temp.q('carla', format('SELECT public.diseno_in_audience(%L)::text', pg_temp.k('P2'))),
                pg_temp.q('carla', format('SELECT public.diseno_in_audience(%L)::text', gen_random_uuid())),
                pg_temp.q('carla', format('SELECT public.diseno_in_audience(%L)::text', pg_temp.k('P1')))],
  ARRAY['true', 'borrador', 'false', 'false', 'true'],
  'diseno_in_audience: Carla, audience of the draft P2, gets for its id exactly the answer of an unknown id; for the made P1, true');
SELECT is(pg_temp.q('carla', format('SELECT count(*)::text FROM public.diseno_promesa_act WHERE promesa_id = %L',
                                    pg_temp.k('P1'))), '1', '... also by a direct read');
SELECT is(pg_temp.q('marta', format('SELECT count(*)::text FROM public.diseno_promesa_act WHERE promesa_id = %L',
                                    pg_temp.k('P1'))), '11', 'Marta reads the whole history (11 acts)');
SELECT is(pg_temp.q_all(ARRAY['marta', 'lucia', 'carla'], format(
            'SELECT x ->> ''answer_comment'' FROM jsonb_array_elements(public.diseno_promesa_view(%L) -> ''condiciones'') x
              WHERE x ->> ''provider_name'' = ''Bruno Vega''', pg_temp.k('P1'))),
  ARRAY['marta:Los martes en la tarde', 'lucia:Los martes en la tarde', 'carla:<null>'],
  'S10: the comment of an answer is for the people of the promesa, not for Carla');
SELECT ok(pg_temp.q('carla', 'SELECT answer_comment FROM public.diseno_condicion LIMIT 1') LIKE 'ERR:42501:%',
  '... nor can she read it from the table');
-- Release 4, first part (20261214100000): in «Prometida» Marta may also
-- realise it; alerta_condicion is listed once per agreed condición (each
-- entry carries its condicion_id; P1 has two), the others once. Closing part
-- (20261214100100): Lucía, the contraparte, is offered abrir_reclamo only
-- once P1's agreed date (2027-11-30, a date of the promesa's year, so it
-- cannot be set later for good) has passed, Chile time; her expected list is
-- worked out from that date, so the assertion holds on either side of it.
SELECT is(pg_temp.puede_all(ARRAY['marta', 'lucia', 'raul', 'bruno', 'carla', 'ana', 'sofia', 'nora'], 'P1'),
  ARRAY['marta:alerta_condicion,alerta_condicion,avance,declarar_hito,dicha_ante_claustro,renegociar,revocar',
        'lucia:' || (SELECT CASE WHEN t.fecha < (now() AT TIME ZONE 'America/Santiago')::date
                                 THEN 'abrir_reclamo' ELSE '' END
                       FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
                      WHERE p.id = pg_temp.k('P1') AND t.fecha = '2027-11-30'),
        'raul:', 'bruno:', 'carla:', 'ana:', 'sofia:', 'nora:'],
  'in «Prometida» only Marta may act: revoke, and the realising acts of release 4 (an alert per condición); Lucía may open a reclamo only once the agreed date has passed');
SELECT is(pg_temp.q_all(ARRAY['diego', 'hugo', 'mario'], format('SELECT public.diseno_promesas_of(%L)::text', pg_temp.k('d5'))),
  ARRAY['diego:<null>', 'hugo:<null>', 'mario:<null>'], 'S11b: the promesas of the 5 BASICO A: nothing for them');
SELECT is(pg_temp.q_all(ARRAY['marta', 'carla', 'ana'], format(
            'SELECT string_agg(x ->> ''state'', '','' ORDER BY o) FROM jsonb_array_elements(public.diseno_promesas_of(%L) -> ''promesas'') WITH ORDINALITY AS t(x, o)',
            pg_temp.k('d5'))),
  ARRAY['marta:prometida,borrador', 'carla:prometida', 'ana:prometida'],
  'the tab «Promesas»: the draft only for Marta');
SELECT is(pg_temp.q('marta', format(
            'SELECT (f -> ''contraparte'' ->> ''status'') || ''|'' || COALESCE(f -> ''contraparte'' ->> ''name'', ''-'') || ''|''
                    || (f -> ''audiencia'' ->> ''count'') || ''|'' || jsonb_array_length(f -> ''apoyables'') || ''|''
                    || jsonb_array_length(f -> ''ocupadas'') || ''|'' || (f -> ''audiencia'' -> ''grupos'' -> 0 ->> ''name'')
               FROM (SELECT public.diseno_promesa_form(%L) AS f) x', pg_temp.k('d5'))),
  'resolved|Lucía Mena|6|1|2|D27P Comunidad Uno (pgTAP 200)',
  'the form «Hacer una promesa»: the contraparte, how many will read it and which groups, one promesa to support, two prácticas taken');
SELECT is(pg_temp.q('carla', format('SELECT public.diseno_promesa_form(%L)::text', pg_temp.k('d5'))), '<null>',
  '... only for the person a cargo');
SELECT is(pg_temp.q('marta', format(
            'SELECT string_agg((x ->> ''name'') || ''/'' || (x ->> ''role''), '','' ORDER BY x ->> ''name'')
               FROM jsonb_array_elements(public.diseno_promesa_people(%L, %L)) x', pg_temp.k('d5'), 'RA')),
  'Diego Lara/docente,Raúl Soto/docente',
  'the people search: people with a role at the school whose name holds the letters, accents ignored');
SELECT is(pg_temp.q_all(ARRAY['marta', 'carla'], format('SELECT public.diseno_promesa_people(%L, %L)::text', pg_temp.k('d5'), 'a')),
  ARRAY['marta:[]', 'carla:<null>'], '... one letter finds nobody; only the person a cargo may search');

-- ---------------------------------------------------------------------------
-- 5. One open promesa per práctica; deletion of a draft; «en apoyo de» (7)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'P2', 'eliminar'), 'state=borrador', 'Marta deletes her second draft');
SELECT ok(p.deleted_at IS NOT NULL AND p.open_mark IS NULL AND t.status = 'abandoned'
          AND EXISTS (SELECT 1 FROM public.diseno_promesa_act a WHERE a.promesa_id = p.id AND a.act = 'eliminar'),
  '... it is marked, its terms abandoned, the act in its history')
FROM public.diseno_promesa p JOIN public.diseno_promesa_terms t ON t.id = p.current_terms_id
WHERE p.id = pg_temp.k('P2');
SELECT is(pg_temp.sees('marta', 'P2'), 'none', '... nobody reads a deleted draft');
SELECT is(pg_temp.save('marta', 'd5', 'P2b', '{"practica_key": "evaluacion:retroalimentacion oportuna"}'::jsonb), 'saved',
  'the práctica is free again: a new draft for it');
SELECT is(pg_temp.save('marta', 'd5', 'P2b', jsonb_build_object('en_apoyo_de', pg_temp.k('P1'))), 'saved',
  'it supports the promesa already made');
SELECT is(ARRAY[
    pg_temp.save('marta', 'd5', 'P2b', jsonb_build_object('en_apoyo_de', pg_temp.k('P2'))),
    pg_temp.save('marta', 'd5', 'P2b', jsonb_build_object('en_apoyo_de', pg_temp.k('P2b'))),
    pg_temp.save('marta', 'd5', 'P2b', jsonb_build_object('en_apoyo_de', gen_random_uuid()))],
  ARRAY['22023:invalid_en_apoyo_de', '22023:invalid_en_apoyo_de', '22023:invalid_en_apoyo_de'],
  '... not a deleted draft, not itself, not an unknown promesa');
SELECT is(pg_temp.q_all(ARRAY['marta', 'carla'], format(
            'SELECT jsonb_array_length(public.diseno_promesa_view(%L) -> ''sostienen'')::text', pg_temp.k('P1'))),
  ARRAY['marta:1', 'carla:0'], '«Promesas que la sostienen» lists only what the reader may read');

-- ---------------------------------------------------------------------------
-- 6. Revocation from «Prometida»: S15a (11)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'P1', 'revocar'), '22023:reason_required', 'revoking needs a reason');
SELECT is(pg_temp.act('lucia', 'P1', 'revocar', '{"reason": "x"}'::jsonb), '55000:invalid_transition',
  'only the realizador revokes');
SELECT is(pg_temp.act('marta', 'P1', 'revocar', '{"reason": "Cambió la prioridad del curso"}'::jsonb), 'state=revocada',
  'S15a: Marta revokes her promesa in time');
SELECT ok(p.state = 'revocada' AND p.final_realizador_key = pg_temp.uid('marta') AND p.final_realizador_id = pg_temp.uid('marta')
          AND p.final_realizador_name = 'Marta Ríos' AND p.final_community_ids = ARRAY[pg_temp.k('C1')]
          AND p.closed_at IS NOT NULL AND p.open_mark IS NULL
          AND EXISTS (SELECT 1 FROM public.diseno_promesa_act a WHERE a.promesa_id = p.id AND a.act = 'revocar'
                         AND a.from_state = 'prometida' AND a.to_state = 'revocada' AND a.comment = 'Cambió la prioridad del curso'),
  '... the realizador and her communities are frozen; the reason is in the history')
FROM public.diseno_promesa p WHERE p.id = pg_temp.k('P1');
SELECT is(pg_temp.told('diseno_promesa_revocada', 'revoke:' || pg_temp.k('P1')),
  ARRAY['ana', 'bruno', 'carla', 'lucia', 'pablo', 'raul'],
  'event 17 to exactly the contraparte, the providers and the audience');
SELECT ok((SELECT bool_and(CASE WHEN n.recipient_id = pg_temp.uid('lucia')
                                THEN n.channel = 'notice_email' AND n.entitlement = 'promesa_contraparte'
                                     AND n.entitlement_ref = pg_temp.k('P1')::text
                                WHEN n.recipient_id IN (pg_temp.uid('raul'), pg_temp.uid('bruno'))
                                THEN n.channel = 'notice_email' AND n.entitlement = 'provider'
                                     AND n.entitlement_ref = (SELECT c.id::text FROM public.diseno_condicion c
                                                               WHERE c.promesa_id = pg_temp.k('P1') AND c.removed_at IS NULL
                                                                 AND c.provider_id = n.recipient_id)
                                ELSE n.channel = 'notice' AND n.entitlement = 'audience' END
                           AND n.event_no = 17)
             FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_promesa_revocada' AND n.occurrence = 'revoke:' || pg_temp.k('P1')),
  '... the contraparte and the providers by notice and email, the audience by notice');
SELECT ok((SELECT bool_and(public.diseno_notice_check(n.id) = 'send') FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_promesa_revocada' AND n.occurrence = 'revoke:' || pg_temp.k('P1')),
  '... each still entitled');
SELECT is(pg_temp.sees_all(ARRAY['marta', 'carla', 'lucia', 'raul', 'ana', 'sofia'], 'P1'),
          pg_temp.all_as(ARRAY['marta', 'carla', 'lucia', 'raul', 'ana', 'sofia'], 'all'),
  'the revoked promesa stays readable by its people and its audience');
SELECT is(pg_temp.hist('carla', 'P1'), 'cuenta_conmigo:prometida,revocar:revocada', '... Carla reads the revocation');
SELECT is(pg_temp.puede_all(ARRAY['marta', 'lucia'], 'P1'), ARRAY['marta:', 'lucia:'], '... nobody may act on it');
SELECT is(pg_temp.save('marta', 'd5', 'P1c', pg_temp.full_fields('evaluacion:construccion de rubricas', jsonb_build_array(
            pg_temp.cond('Dos horas de planificación conjunta', 'raul'),
            pg_temp.cond('Revisar las rúbricas una vez al mes', 'bruno')))),
  'saved', 'the revocation frees the práctica: a new promesa for it');

-- ---------------------------------------------------------------------------
-- 7. S13: no contraparte (8)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.q('diego', format(
            'SELECT (f -> ''contraparte'' ->> ''status'') || ''|'' || COALESCE(f -> ''contraparte'' ->> ''name'', ''-'') || ''|''
                    || (f -> ''audiencia'' ->> ''count'') || ''|'' || jsonb_array_length(f -> ''apoyables'') || ''|''
                    || jsonb_array_length(f -> ''ocupadas'')
               FROM (SELECT public.diseno_promesa_form(%L) AS f) x', pg_temp.k('d1C'))),
  'none|-|2|0|0', 'Diego''s form: no contraparte; two people would read it (the equipo directivo)');
SELECT is(pg_temp.save('diego', 'd1C', 'PD', pg_temp.full_fields('evaluacion:construccion de rubricas', '[]'::jsonb)),
  'saved', 'S13: Diego saves a draft');
SELECT is(pg_temp.q('diego', format(
            'SELECT (v ->> ''proponer_bloqueado'') || ''|'' || (SELECT string_agg(x ->> ''act'', '','') FROM jsonb_array_elements(v -> ''puede'') x)
               FROM (SELECT public.diseno_promesa_view(%L) AS v) y', pg_temp.k('PD'))),
  'no_contraparte|editar,eliminar', '... the page says why he cannot propose');
SELECT is(pg_temp.act('diego', 'PD', 'proponer'), '55000:no_contraparte', '... and proposing is refused');
SELECT ok(p.state = 'borrador' AND p.proposal_round = 0 AND p.contraparte_id IS NULL AND p.proposed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_act a WHERE a.promesa_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n WHERE n.payload ->> 'path' = '/diseno/promesas/' || p.id),
  '... writing nothing')
FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PD');
SELECT ok(pg_temp.q('ana', format('SELECT public.diseno_contraparte_assign(920001, 2027, %L, %L)::text',
                                  pg_temp.uid('diego'), pg_temp.uid('pablo'))) NOT LIKE 'ERR:%',
  'Ana names Pablo contraparte of Diego');
SELECT is(pg_temp.act('diego', 'PD', 'proponer'), 'state=propuesta', '... now Diego proposes');
SELECT ok(p.contraparte_id = pg_temp.uid('pablo') AND p.contraparte_name = 'Pablo Rey',
  '... to Pablo') FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PD');

-- ---------------------------------------------------------------------------
-- 8. S14: the vía (8)
-- ---------------------------------------------------------------------------
SELECT ok(pg_temp.q('ana', format('SELECT public.diseno_contraparte_choose(%L, %L)::text',
                                  pg_temp.k('dLid'), pg_temp.uid('pablo'))) NOT LIKE 'ERR:%',
  'Ana chooses Pablo as contraparte of Liderazgo');
SELECT is(pg_temp.save('ana', 'dLid', 'PV', pg_temp.full_fields('liderazgo:vision compartida', jsonb_build_array(
            pg_temp.cond('Un espacio en cada consejo de profesores', 'elena')))),
  'saved', 'Ana writes a promesa of the vía');
SELECT is(pg_temp.act('ana', 'PV', 'proponer'), 'state=propuesta', '... proposes it');
SELECT is(pg_temp.act('pablo', 'PV', 'aceptar'), 'state=propuesta', '... Pablo accepts');
SELECT is(pg_temp.act('elena', 'PV', 'cuenta_conmigo', pg_temp.answer('PV', 'elena')), 'state=prometida',
  '... Elena answers «Cuenta conmigo»: made');
SELECT is(pg_temp.sees_all(ARRAY['pablo', 'marta', 'lucia', 'raul', 'carla', 'bruno', 'elena', 'diego', 'sofia', 'nora'], 'PV'),
          pg_temp.all_as(ARRAY['pablo', 'marta', 'lucia', 'raul', 'carla', 'bruno', 'elena', 'diego', 'sofia', 'nora'], 'all'),
  'S14: everyone of school A with a role of the first six rows reads it, and the overseers');
SELECT is(pg_temp.sees_all(ARRAY['hugo', 'mario'], 'PV'), pg_temp.all_as(ARRAY['hugo', 'mario'], 'none'),
  '... Hugo and Mario do not');
SELECT is(pg_temp.told('diseno_promesa_hecha', 'made:' || pg_temp.k('PV')),
  ARRAY['ana', 'bruno', 'carla', 'diego', 'lucia', 'marta', 'pablo', 'raul'],
  '... event 10 to Ana and the whole school with a role (Elena made it so)');

-- ---------------------------------------------------------------------------
-- 9. S19b: Sofía and Nora match no part (5)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.acts_by('sofia', 'PV', ARRAY['proponer', 'eliminar', 'aceptar', 'devolver', 'cuenta_conmigo', 'no_puedo',
                                               'retirar', 'revocar', 'renegociar', 'declarar_cumplimiento', 'abrir_reclamo']),
  ARRAY['55000:invalid_transition'], 'S19b: every act of Sofía is refused');
SELECT is(pg_temp.acts_by('nora', 'PV', ARRAY['proponer', 'eliminar', 'aceptar', 'devolver', 'cuenta_conmigo', 'no_puedo',
                                              'retirar', 'revocar', 'renegociar', 'declarar_cumplimiento', 'abrir_reclamo']),
  ARRAY['55000:invalid_transition'], '... and of Nora');
SELECT ok(pg_temp.save_x('sofia', 'dLid', 'PV', 'prometida', '{}'::jsonb) = '55000:invalid_transition'
          AND pg_temp.save_x('nora', 'dLid', 'PV', 'prometida', '{}'::jsonb) = '55000:invalid_transition'
          AND pg_temp.save_x('sofia', 'd5', 'PS', NULL, '{"practica_key": "evaluacion:autoevaluacion"}'::jsonb) = 'P0002:not_found',
  '... neither edits nor creates a promesa');
SELECT is(pg_temp.acts_by('sofia', 'PD', ARRAY['aceptar', 'devolver', 'retirar']), ARRAY['P0002:not_found'],
  '... and a proposal she cannot read is "not found"');
SELECT ok(p.state = 'prometida' AND (SELECT count(*) = 3 FROM public.diseno_promesa_act a WHERE a.promesa_id = p.id)
          AND pg_temp.k('PS') IS NULL,
  '... nothing written') FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PV');

-- ---------------------------------------------------------------------------
-- 10. «Devuelta» → «Borrador»; reminder 11 (16)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.act('marta', 'P1c', 'proponer'), 'state=propuesta', 'Marta proposes the new promesa');
SELECT is(pg_temp.act('lucia', 'P1c', 'devolver', '{"comment": "Conversemos antes"}'::jsonb), 'state=devuelta',
  '... Lucía returns it');
SELECT is(pg_temp.act('marta', 'P1c', 'retirar'), 'state=borrador', 'row 10: Marta withdraws a returned promesa');
SELECT is(pg_temp.act('marta', 'P1c', 'proponer'), 'state=propuesta', '... and proposes it again (round 2)');
SELECT is(pg_temp.act('raul', 'P1c', 'cuenta_conmigo', pg_temp.answer('P1c', 'raul')), 'state=propuesta',
  '... Raúl answers; Lucía and Bruno have not');
UPDATE public.diseno_promesa SET proposed_at = pg_temp.noon(-5) WHERE id = pg_temp.k('P1c');
SELECT public.diseno_sweep(50) AS swept_day_5;
SELECT is(pg_temp.told('diseno_recordatorios', pg_temp.day(0)), ARRAY['bruno', 'lucia'],
  'reminder 11 on day 5: one row each for the contraparte and the provider who have not answered; not Raúl');
SELECT ok((SELECT count(*) = 2
                  AND bool_and(n.event_no = 11 AND n.channel = 'notice_email' AND n.entitlement = 'reminder'
                               AND n.entitlement_ref = substr(pg_temp.day(0), 5)
                               AND pg_temp.keys(n.payload) = ARRAY['count', 'items', 'path']
                               AND (n.payload ->> 'count')::int = 1 AND jsonb_array_length(n.payload -> 'items') = 1
                               AND pg_temp.keys(n.payload -> 'items' -> 0)
                                   = ARRAY['as', 'days', 'path', 'realizador_name', 'subject_label']
                               AND (n.payload -> 'items' -> 0 ->> 'days')::int = 5
                               AND n.payload -> 'items' -> 0 ->> 'as'
                                   = CASE WHEN n.recipient_id = pg_temp.uid('lucia') THEN 'contraparte' ELSE 'provider' END
                               AND n.payload -> 'items' -> 0 ->> 'path' = '/diseno/promesas/' || pg_temp.k('P1c'))
             FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_recordatorios' AND n.occurrence = pg_temp.day(0))
          AND (SELECT count(*) = 2 AND bool_and(ri.item_key LIKE '%:0' AND ri.reminder_no = 11 AND ri.proposal_round = 2
                                                AND ri.notice_id IS NOT NULL)
                 FROM public.diseno_reminder_item ri WHERE ri.promesa_id = pg_temp.k('P1c')),
  '... the payload lists the item (course label, name, how long, path) and the count; the items are recorded');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'lucia', pg_temp.day(0))).id), 'send',
  '... Lucía is entitled to it while she has not answered');
SELECT public.diseno_sweep(50) AS swept_again;
SELECT ok((SELECT count(*) = 2 FROM public.diseno_notice WHERE event_type = 'diseno_recordatorios')
          AND (SELECT count(*) = 2 FROM public.diseno_reminder_item),
  '... a second run the same day adds nothing');
-- The next day (day 6): the day-5 rows belong to yesterday.
UPDATE public.diseno_notice SET occurrence = pg_temp.day(-1)
 WHERE event_type = 'diseno_recordatorios' AND occurrence = pg_temp.day(0);
UPDATE public.diseno_promesa SET proposed_at = pg_temp.noon(-6) WHERE id = pg_temp.k('P1c');
SELECT public.diseno_sweep(50) AS swept_day_6;
SELECT ok((SELECT count(*) = 2 FROM public.diseno_notice WHERE event_type = 'diseno_recordatorios')
          AND (SELECT count(*) = 2 FROM public.diseno_reminder_item),
  'day 6: nobody is reminded again');
UPDATE public.diseno_promesa SET proposed_at = pg_temp.noon(-12) WHERE id = pg_temp.k('P1c');
SELECT public.diseno_sweep(50) AS swept_day_12;
SELECT is(pg_temp.told('diseno_recordatorios', pg_temp.day(0)), ARRAY['bruno', 'lucia'], 'day 12: reminded once more');
SELECT ok((SELECT bool_and((n.payload -> 'items' -> 0 ->> 'days')::int = 12) FROM public.diseno_notice n
            WHERE n.event_type = 'diseno_recordatorios' AND n.occurrence = pg_temp.day(0))
          AND (SELECT count(*) = 4 AND count(*) FILTER (WHERE ri.item_key LIKE '%:1') = 2 FROM public.diseno_reminder_item ri),
  '... for the second week');
SELECT public.diseno_sweep(50) AS swept_day_12_again;
SELECT ok((SELECT count(*) = 4 FROM public.diseno_notice WHERE event_type = 'diseno_recordatorios')
          AND (SELECT count(*) = 4 FROM public.diseno_reminder_item),
  '... once');
SELECT is(pg_temp.act('lucia', 'P1c', 'aceptar'), 'state=propuesta', 'Lucía accepts; Bruno still has not answered');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'lucia', pg_temp.day(0))).id), 'lost:reminder',
  '... her unsent reminder no longer holds');
UPDATE public.diseno_notice SET occurrence = pg_temp.day(-2)
 WHERE event_type = 'diseno_recordatorios' AND occurrence = pg_temp.day(0);
UPDATE public.diseno_promesa SET proposed_at = pg_temp.noon(-19) WHERE id = pg_temp.k('P1c');
SELECT public.diseno_sweep(50) AS swept_day_19;
SELECT is(pg_temp.told('diseno_recordatorios', pg_temp.day(0)), ARRAY['bruno'], 'day 19: only Bruno, who has not answered');

-- ---------------------------------------------------------------------------
-- 11. «En renegociación» → «Revocada»; row 30; guard 31; the contraparte
--     loses the tie (16)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.save('marta', 'd5', 'P2b', pg_temp.full_fields('evaluacion:retroalimentacion oportuna', '[]'::jsonb)),
  'saved', 'Marta completes her draft (no condición)');
SELECT is(pg_temp.act('marta', 'P2b', 'proponer'), 'state=propuesta', '... proposes it');
SELECT is(pg_temp.act('lucia', 'P2b', 'aceptar'), 'state=prometida', '... Lucía accepts: with no condición it is made');
UPDATE public.diseno_promesa SET state = 'en_renegociacion' WHERE id = pg_temp.k('P2b');
SELECT is(pg_temp.act('marta', 'P2b', 'revocar', '{"reason": "No alcanzamos"}'::jsonb), 'state=revocada',
  'row 11: revocation from «En renegociación»');
SELECT is(pg_temp.save('marta', 'd5', 'PX', pg_temp.full_fields('evaluacion:autoevaluacion', '[]'::jsonb)), 'saved',
  'a third promesa of Marta');
SELECT is(pg_temp.act('marta', 'PX', 'proponer'), 'state=propuesta', '... proposed to Lucía');
SELECT is(pg_temp.row30('PX'),
  ARRAY['borrador:moved', 'propuesta:moved', 'devuelta:moved', 'prometida:moved', 'en_renegociacion:moved',
        'cumplimiento_declarado:moved', 'en_reclamo:moved'],
  'row 30: from each open state, an assignment moves the promesa to the new contraparte (history row by the system) and its end moves it back');
SELECT is(pg_temp.told('diseno_promesa_propuesta', 'propose:' || pg_temp.k('PX') || ':1'), ARRAY['lucia', 'pablo'],
  '... in «Propuesta» the new contraparte is asked');
SELECT ok((SELECT p.state = 'revocada' AND p.contraparte_id = pg_temp.uid('lucia') FROM public.diseno_promesa p
            WHERE p.id = pg_temp.k('P1'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_act a
                           WHERE a.promesa_id IN (pg_temp.k('P1'), pg_temp.k('P2b')) AND a.act = 'cambio_contraparte'),
  '... a final promesa keeps its contraparte');
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('marta');
SELECT is(pg_temp.act('lucia', 'PX', 'aceptar'), '55000:promesa_waits',
  'guard 31: while Marta has no active role, the promesa waits');
SELECT is(pg_temp.q('lucia', format(
            'SELECT (v ->> ''espera_realizador'') || ''|'' || jsonb_array_length(v -> ''puede'') FROM (SELECT public.diseno_promesa_view(%L) AS v) x',
            pg_temp.k('PX'))),
  'true|0', '... the page says so and offers no act');
UPDATE public.user_roles SET is_active = true WHERE user_id = pg_temp.uid('marta');
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('lucia');
SELECT is(pg_temp.q('marta', format('SELECT public.diseno_promesa_view(%L) ->> ''necesita_contraparte''', pg_temp.k('PX'))),
  'true', 'Lucía''s role is deactivated: Marta''s page shows «necesita contraparte»');
SELECT is(pg_temp.act('lucia', 'PX', 'aceptar'), 'P0002:not_found', '... Lucía can no longer act on it');
CREATE TEMP TABLE mark ON COMMIT DROP AS SELECT max(a.id) AS id FROM public.diseno_promesa_act a;
SELECT ok(pg_temp.q('ana', format('SELECT public.diseno_contraparte_assign(920001, 2027, %L, %L)::text',
                                  pg_temp.uid('marta'), pg_temp.uid('pablo'))) NOT LIKE 'ERR:%',
  'Ana names Pablo contraparte of Marta');
SELECT ok((SELECT bool_and(p.contraparte_id = pg_temp.uid('pablo') AND p.contraparte_accepted_round IS NULL)
             FROM public.diseno_promesa p WHERE p.id IN (pg_temp.k('PX'), pg_temp.k('P1c')))
          AND (SELECT count(*) = 2 FROM public.diseno_promesa_act a
                WHERE a.promesa_id IN (pg_temp.k('PX'), pg_temp.k('P1c')) AND a.act = 'cambio_contraparte'
                  AND a.detail ->> 'from_name' = 'Lucía Mena' AND a.detail ->> 'to_name' = 'Pablo Rey'
                  AND a.id > (SELECT m.id FROM mark m)),
  '... both waiting proposals move to him');
SELECT is(pg_temp.act('pablo', 'PX', 'aceptar'), 'state=prometida', '... and he accepts');

-- ---------------------------------------------------------------------------
-- 12. S30: the state table; payloads; the browser cannot set a state (6)
-- ---------------------------------------------------------------------------
-- Release 4 (20261214100000 and the closing part 20261214100100): rows 12 to
-- 24 and 26 to 28 are let through to their own checks (the empty payload then
-- fails them, writing nothing); the system row 29 stays refused. Rows 14 and
-- 15 need an open renegotiation's terms for a provider to exist, so they are
-- proved in test 203; row 25 (nueva_promesa) needs nothing more than the
-- revision and would write a new promesa, so it is proved in test 204.
SELECT is(pg_temp.probe('P1c', x.closing, '55000:invalid_transition')
          || ARRAY(SELECT split_part(o.v, '=', 1)
                     FROM unnest(pg_temp.probe('P1c', x.opened, '55000:invalid_transition')) WITH ORDINALITY AS o(v, n)
                    ORDER BY o.n),
          x.opened,
  'S30: row 29 is refused by the act function; the acts of release 4 are let through; writing nothing')
  FROM (SELECT ARRAY(SELECT t.from_state || '/' || CASE t.actor_kind WHEN 'contraparte' THEN 'pablo'
                                                                     WHEN 'provider' THEN 'bruno' ELSE 'marta' END
                            || '/' || t.act
                       FROM public.diseno_transition t
                      WHERE t.release = 4 AND t.row_no = 29 ORDER BY 1) AS closing,
               ARRAY(SELECT t.from_state || '/' || CASE t.actor_kind WHEN 'contraparte' THEN 'pablo'
                                                                     WHEN 'provider' THEN 'bruno' ELSE 'marta' END
                            || '/' || t.act
                       FROM public.diseno_transition t
                      WHERE t.release = 4 AND (t.row_no BETWEEN 12 AND 24 OR t.row_no BETWEEN 26 AND 28)
                        AND t.row_no NOT IN (14, 15) ORDER BY 1) AS opened) x;
SELECT is(pg_temp.probe('P1c', ARRAY['propuesta/marta/aceptar', 'propuesta/bruno/devolver', 'prometida/marta/proponer',
                                     'prometida/bruno/no_puedo', 'devuelta/marta/eliminar', 'borrador/marta/retirar',
                                     'propuesta/marta/editar', 'borrador/marta/editar', 'propuesta/pablo/cambio_contraparte',
                                     'devuelta/pablo/aceptar', 'propuesta/marta/inventado'],
                        '55000:invalid_transition'),
  '{}'::text[], 'S30: sample pairs outside the table are refused, writing nothing');
SELECT is(pg_temp.probe('P1c', ARRAY['borrador/marta/revocar', 'propuesta/marta/revocar', 'devuelta/marta/revocar',
                                     'cumplimiento_declarado/marta/revocar', 'en_reclamo/marta/revocar',
                                     'revocada/marta/revocar', 'cumplida/marta/revocar',
                                     'cerrada_con_reparacion/marta/revocar'],
                        '55000:invalid_transition'),
  '{}'::text[], 'S15a: revocation is refused from every other state');
SELECT is(ARRAY(SELECT x FROM (
                  SELECT t.from_state || '/' || t.actor_kind || '/' || t.act AS x
                    FROM public.diseno_transition t WHERE t.release = 3 AND t.act <> 'editar'
                  EXCEPT
                  SELECT a.from_state || '/' || a.actor_kind || '/' || a.act FROM public.diseno_promesa_act a
                   WHERE a.school_id = 920001) y ORDER BY x),
  '{}'::text[], 'S30: every release 3 row of the table was done in this test (the edit through diseno_promesa_save)');
SELECT ok(EXISTS (SELECT 1 FROM public.diseno_notice n WHERE n.school_id = 920001 AND n.event_no IN (6, 7, 8, 9, 10, 11, 17))
          AND NOT EXISTS (
            SELECT 1 FROM public.diseno_notice n, jsonb_object_keys(n.payload) AS x(key)
             WHERE n.school_id = 920001 AND n.event_no IN (6, 7, 8, 9, 10, 11, 17)
               AND x.key NOT IN ('subject_label', 'subject_kind', 'school_name', 'realizador_name', 'actor_name', 'path',
                                 'to', 'round', 'answer', 'provider_name', 'count', 'items'))
          AND NOT EXISTS (
            SELECT 1 FROM public.diseno_notice n, jsonb_array_elements(n.payload -> 'items') AS i(item),
                          jsonb_object_keys(i.item) AS x(key)
             WHERE n.school_id = 920001 AND n.event_no = 11
               AND x.key NOT IN ('subject_label', 'realizador_name', 'as', 'days', 'path')),
  'no payload of events 6, 7, 8, 9, 10, 11 and 17 holds a level, a date of a registro or a text of a promesa: only these keys');
SELECT ok(pg_temp.q('marta', format('UPDATE public.diseno_promesa SET state = %L WHERE id = %L RETURNING state',
                                    'prometida', pg_temp.k('P1c'))) LIKE 'ERR:42501:%'
          AND pg_temp.q('marta', 'INSERT INTO public.diseno_transition VALUES (''borrador'', ''realizador'', ''x'', ''prometida'', NULL, 3, 1, false) RETURNING act')
              LIKE 'ERR:42501:%'
          AND pg_temp.q('marta', 'DELETE FROM public.diseno_promesa_act RETURNING act') LIKE 'ERR:42501:%',
  'S30: the browser cannot set a state, add a transition or remove history');

-- ---------------------------------------------------------------------------
-- 12b. The mends of the first reading: the revision (blocker 5), row 29
--      (blocker 4), the lock order (blocker 2), reminder 11 (blockers 1
--      and 6) (18)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.save_x('marta', 'd5', 'PR', NULL,
            '{"practica_key": "evaluacion:retroalimentacion oportuna", "expected_revision": 0}'::jsonb),
  '22023:invalid_fields', 'blocker 5: a creation names no revision');
SELECT is(pg_temp.save_x('marta', 'd5', 'PR', NULL, pg_temp.full_fields('evaluacion:retroalimentacion oportuna',
            jsonb_build_array(pg_temp.cond('Una hora de observación de aula', 'raul')))),
  'saved', 'Marta writes a new draft (one condición, for Raúl)');
SELECT is(ARRAY[(SELECT p.revision::text FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PR')),
                pg_temp.q('marta', format('SELECT public.diseno_promesa_view(%L) ->> ''revision''', pg_temp.k('PR'))),
                pg_temp.q('marta', format('SELECT x ->> ''revision'' FROM jsonb_array_elements(public.diseno_promesas_of(%L) -> ''promesas'') x
                                            WHERE x ->> ''promesa_id'' = %L', pg_temp.k('d5'), pg_temp.k('PR'))),
                pg_temp.q('marta', format('SELECT x ->> ''revision'' FROM jsonb_array_elements(public.diseno_promesa_form(%L) -> ''ocupadas'') x
                                            WHERE x ->> ''promesa_id'' = %L', pg_temp.k('d5'), pg_temp.k('PR')))],
  ARRAY['1', '1', '1', '1'], '... it leaves its creation with revision 1, shown by the page, the list and the form');
SELECT is(ARRAY[pg_temp.save_x('marta', 'd5', 'PR', 'borrador',
                               '{"evidencia": "Lo que muestran las rúbricas", "expected_revision": 1}'::jsonb),
                pg_temp.save_x('marta', 'd5', 'PR', 'borrador',
                               '{"evidencia": "Lo de la otra pestaña", "expected_revision": 1}'::jsonb),
                pg_temp.q('marta', format('SELECT public.diseno_promesa_save(%L, %L, ''borrador'', ''{"evidencia": "Sin revisión"}''::jsonb)::text',
                                          pg_temp.k('d5'), pg_temp.k('PR'))),
                pg_temp.save_x('marta', 'd5', 'PR', 'borrador', '{"evidencia": "Texto", "expected_revision": "2"}'::jsonb)],
  ARRAY['saved', '55000:stale', 'ERR:55000:stale', '55000:stale'],
  'two screens on revision 1: the first save passes, the second is stale; a save without a revision, or with one that is not a number, is stale too');
SELECT ok((SELECT p.revision = 2 FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PR'))
          AND (SELECT t.evidencia = 'Lo que muestran las rúbricas' FROM public.diseno_promesa_terms t
                 JOIN public.diseno_promesa p ON p.current_terms_id = t.id WHERE p.id = pg_temp.k('PR')),
  '... the first text stays; the save raised the revision by exactly 1');
SELECT is(ARRAY[pg_temp.act_x('marta', 'PR', 'proponer', 'borrador', 0,
                              (SELECT current_terms_id FROM public.diseno_promesa WHERE id = pg_temp.k('PR')),
                              '{"expected_revision": 1}'::jsonb),
                pg_temp.q('marta', format('SELECT public.diseno_promesa_act(%L, ''proponer'', ''borrador'', 0, %L, ''{}''::jsonb)::text',
                                          pg_temp.k('PR'), (SELECT current_terms_id FROM public.diseno_promesa WHERE id = pg_temp.k('PR'))))],
  ARRAY['55000:stale', 'ERR:55000:stale'],
  'a screen that did not see the last save cannot propose: proponer with an old revision, or none, is stale');
SELECT is(pg_temp.q('marta', format('SELECT (v ->> ''state'') || '':'' || (v ->> ''revision'')
                                       FROM (SELECT public.diseno_promesa_act(%L, ''proponer'', ''borrador'', 0, %L,
                                                                              ''{"expected_revision": 2}''::jsonb) AS v) x',
                                    pg_temp.k('PR'), (SELECT current_terms_id FROM public.diseno_promesa WHERE id = pg_temp.k('PR')))),
  'propuesta:3', '... with the revision it showed, the proposal passes and returns the next revision');
SELECT is(pg_temp.q('pablo', format('SELECT x ->> ''revision'' FROM jsonb_array_elements(public.diseno_esperan_respuesta()) x
                                      WHERE x ->> ''promesa_id'' = %L', pg_temp.k('PR'))),
  '3', '«Esperan tu respuesta» carries the revision to its contraparte, Pablo');
SELECT is(pg_temp.act('pablo', 'PR', 'aceptar'), 'state=propuesta', 'Pablo accepts; Raúl has not answered yet');
-- Row 29: Pablo becomes the person a cargo of the 5° A (as the owner).
UPDATE public.diseno_assignment SET is_active = false, ended_at = now(), end_reason = 'replaced'
 WHERE course_year_id = '20000000-0000-4000-8000-0000000275a0' AND is_active;
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
VALUES ('20000000-0000-4000-8000-0000000270a0', 920001, 2027, '20000000-0000-4000-8000-0000000275a0', NULL,
        pg_temp.uid('pablo'), pg_temp.uid('pablo'), 'Pablo Rey');
SELECT is(pg_temp.act('raul', 'PR', 'cuenta_conmigo', pg_temp.answer('PR', 'raul')), 'state=propuesta',
  'blocker 4, row 29: the contraparte who accepted is now the person a cargo; the last «Cuenta conmigo» does not make the promesa');
SELECT ok(p.state = 'propuesta' AND p.made_at IS NULL AND p.contraparte_accepted_round = p.proposal_round
          AND (SELECT c.answer = 'cuenta_conmigo' FROM public.diseno_condicion c WHERE c.id = pg_temp.cid('PR', 'raul')),
  '... Raúl''s answer is kept and the promesa waits in «Propuesta» for the acceptance of a valid contraparte')
FROM public.diseno_promesa p WHERE p.id = pg_temp.k('PR');
-- Marta is the person a cargo again (as the owner).
UPDATE public.diseno_assignment SET is_active = false, ended_at = now(), end_reason = 'replaced'
 WHERE course_year_id = '20000000-0000-4000-8000-0000000275a0' AND is_active;
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
VALUES ('20000000-0000-4000-8000-0000000270a0', 920001, 2027, '20000000-0000-4000-8000-0000000275a0', NULL,
        pg_temp.uid('marta'), pg_temp.uid('marta'), 'Marta Ríos');
-- Blocker 2: the lock order. A concurrent pair cannot run in pgTAP; the order
-- is proved on the functions' text (the assign and choose acts: test 199).
SELECT ok((SELECT position('PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE' IN p.prosrc) > 0
                  AND position('PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE' IN p.prosrc)
                      < position('FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id FOR UPDATE' IN p.prosrc)
             FROM pg_proc p WHERE p.oid = 'public.diseno_promesa_act(uuid, text, text, integer, uuid, jsonb)'::regprocedure)
          AND (SELECT position('PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE' IN p.prosrc) > 0
                      AND position('PERFORM 1 FROM public.diseno d WHERE d.id = v_lock_d FOR NO KEY UPDATE' IN p.prosrc)
                          < position('FROM public.diseno_promesa pr WHERE pr.id = p_promesa_id FOR UPDATE' IN p.prosrc)
                 FROM pg_proc p WHERE p.oid = 'public.diseno_promesa_save(uuid, uuid, text, jsonb)'::regprocedure)
          AND (SELECT position('PERFORM 1 FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE' IN p.prosrc) > 0
                      AND position('PERFORM 1 FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE' IN p.prosrc)
                          < position('diseno_resolve_contraparte' IN p.prosrc)
                      AND position('PERFORM 1 FROM public.diseno d WHERE d.id = p_diseno_id FOR NO KEY UPDATE' IN p.prosrc)
                          < position('FOR UPDATE' IN p.prosrc)
                 FROM pg_proc p WHERE p.oid = 'public.diseno_on_contraparte_changed(uuid)'::regprocedure),
  'blocker 2: the act, the save and the move of row 30 lock the diseño row before the promesa rows (and row 30 before it resolves the new contraparte)');
-- Third mend of the third reading (3): the reminder step takes the lock set
-- of its whole batch (the diseño rows in id order, then the promesa rows
-- diseño by diseño) before it writes any reminder row or item. A concurrent
-- pair cannot run in pgTAP; the order is proved on the function's text (the
-- step itself is exercised by the reminder checks above and below).
SELECT ok((SELECT position('ORDER BY d.id' IN p.prosrc) > 0
                  AND position('FOR SHARE OF d' IN p.prosrc) > position('ORDER BY d.id' IN p.prosrc)
                  AND position('ORDER BY pr.diseno_id, pr.id' IN p.prosrc) > position('FOR SHARE OF d' IN p.prosrc)
                  AND position('FOR KEY SHARE' IN p.prosrc) > position('ORDER BY pr.diseno_id, pr.id' IN p.prosrc)
                  AND position('FOR KEY SHARE' IN p.prosrc) < position('diseno_notice_enqueue(' || chr(10) || '      v_sid, 11::smallint' IN p.prosrc)
                  AND position('FOR KEY SHARE' IN p.prosrc) < position('INSERT INTO public.diseno_reminder_item' IN p.prosrc)
                  AND position('FOR KEY SHARE' IN p.prosrc) < position('UPDATE public.diseno_reminder_item' IN p.prosrc)
                  AND position('u.promesa_id = ANY (v_locked)' IN p.prosrc) > 0
             FROM pg_proc p WHERE p.oid = 'public.diseno_sweep(integer)'::regprocedure),
  'third mend: the reminder step locks the diseño rows (id order) and then their promesa rows before it writes any reminder row or item, and writes items of those promesas only');
-- Blocker 1: Pablo, contraparte of P1c (still waiting for him) and of PX
-- (made since), has a reminder row that lists both (written as the owner).
INSERT INTO k SELECT 'rem1', public.diseno_notice_enqueue(
  920001, 11::smallint, 'diseno_recordatorios', pg_temp.day(-30), pg_temp.uid('pablo'), 'notice_email', 'reminder',
  substr(pg_temp.day(-30), 5),
  jsonb_build_object('count', 2, 'path', '/diseno', 'items', jsonb_build_array(
    jsonb_build_object('subject_label', '5 BASICO A', 'realizador_name', 'Marta Ríos', 'as', 'contraparte', 'days', 19,
                       'path', '/diseno/promesas/' || pg_temp.k('P1c')),
    jsonb_build_object('subject_label', '5 BASICO A', 'realizador_name', 'Marta Ríos', 'as', 'contraparte', 'days', 19,
                       'path', '/diseno/promesas/' || pg_temp.k('PX')))),
  false);
INSERT INTO public.diseno_reminder_item
  (item_key, recipient_id, notice_id, school_id, promesa_id, reminder_no, proposal_round, waits_as)
SELECT 't200a:' || x.pk, pg_temp.uid('pablo'), pg_temp.k('rem1'), 920001, p.id, 11, p.proposal_round, 'contraparte'
  FROM (VALUES ('P1c'), ('PX')) x(pk) JOIN public.diseno_promesa p ON p.id = pg_temp.k(x.pk);
SELECT is(public.diseno_notice_check(pg_temp.k('rem1')), 'lost:reminder',
  'blocker 1: one item of the row no longer holds (PX is made): the whole row is refused, never sent with an item he may no longer be shown');
INSERT INTO k SELECT 'rem2', public.diseno_notice_enqueue(
  920001, 11::smallint, 'diseno_recordatorios', pg_temp.day(-29), pg_temp.uid('pablo'), 'notice_email', 'reminder',
  substr(pg_temp.day(-29), 5),
  jsonb_build_object('count', 1, 'path', '/diseno', 'items', jsonb_build_array(
    jsonb_build_object('subject_label', '5 BASICO A', 'realizador_name', 'Marta Ríos', 'as', 'contraparte', 'days', 19,
                       'path', '/diseno/promesas/' || pg_temp.k('P1c')))),
  false);
INSERT INTO public.diseno_reminder_item
  (item_key, recipient_id, notice_id, school_id, promesa_id, reminder_no, proposal_round, waits_as)
SELECT 't200b:P1c', pg_temp.uid('pablo'), pg_temp.k('rem2'), 920001, p.id, 11, p.proposal_round, 'contraparte'
  FROM public.diseno_promesa p WHERE p.id = pg_temp.k('P1c');
SELECT is(public.diseno_notice_check(pg_temp.k('rem2')), 'send', '... a row whose every item still holds is sent');
-- Blocker 6: Bruno has three pending reminder rows (days 5, 12 and 19, as if
-- the dispatcher had been down); each item still holds.
SELECT is(ARRAY[public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(-1))).id),
                public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id)],
  ARRAY['lost:reminder', 'send'],
  'blocker 6: of Bruno''s pending reminder rows only the newest may be sent; an older one is refused');
UPDATE public.diseno_notice n SET email_status = 'accepted', email_attempts = 1, email_attempted_at = now()
 WHERE n.id = (pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(-2))).id;
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id), 'lost:reminder',
  '... and once one reminder email of his left today, no other reminder row of his is sent the same Chile day');
UPDATE public.diseno_notice n SET email_status = 'pending', email_attempts = 0, email_attempted_at = NULL
 WHERE n.id = (pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(-2))).id;
-- His newest row ends with nothing sent (as the dispatcher leaves a refused
-- row) and the next day comes (his day rows move back one day).
UPDATE public.diseno_notice n
   SET bell_status = 'dropped', email_status = 'dropped', status = 'closed', closed_at = now(),
       last_verdict = 'lost:reminder', occurrence = pg_temp.day(-3)
 WHERE n.id = (pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id;
-- The day his newest row took (diseno_reminder_day) moves back with it.
UPDATE public.diseno_reminder_day rd SET chile_day = rd.chile_day - 1 WHERE rd.recipient_id = pg_temp.uid('bruno');
SELECT public.diseno_sweep(50) AS swept_after_refusal;
SELECT ok((pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id IS NOT NULL
          AND (SELECT count(*) = 1 AND bool_and(ri.notice_id = (pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id)
                 FROM public.diseno_reminder_item ri
                WHERE ri.recipient_id = pg_temp.uid('bruno') AND ri.promesa_id = pg_temp.k('P1c') AND ri.item_key LIKE '%:2')
          AND public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id) = 'send',
  '... an item whose row ended with nothing sent is free again: the next sweep lists it in a new row, which may be sent');

-- ---------------------------------------------------------------------------
-- 13. Guard 32: a school switched off (7)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.save('hugo', 'dB', 'PH', '{"practica_key": "evaluacion:construccion de rubricas"}'::jsonb),
  'P0002:not_found', 'school B is off: Hugo cannot write a promesa');
SELECT is(ARRAY[pg_temp.q('marta', format('SELECT public.diseno_sees_early_history(%L)::text', pg_temp.k('P1'))),
                pg_temp.q('pablo', format('SELECT public.diseno_is_contraparte_of(%L)::text', pg_temp.k('d5')))],
  ARRAY['true', 'true'],
  'while school A is on, Marta reads the early history of her revoked promesa and Pablo is a contraparte of the 5° A');
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 920001;
SELECT is(ARRAY[pg_temp.q('marta', format('SELECT public.diseno_sees_early_history(%L)::text', pg_temp.k('P1'))),
                pg_temp.q('pablo', format('SELECT public.diseno_is_contraparte_of(%L)::text', pg_temp.k('d5')))],
  ARRAY['false', 'false'],
  'blocker 3: school A off: both helpers answer false, as for a promesa or a diseño that does not exist');
SELECT is(pg_temp.q_all(ARRAY['ana', 'pablo', 'marta', 'nora'], format('SELECT public.diseno_promesa_view(%L)::text', pg_temp.k('PV'))),
  pg_temp.all_as(ARRAY['ana', 'pablo', 'marta', 'nora'], '<null>'), 'school A switched off: nobody reads its promesas');
SELECT is(ARRAY[pg_temp.act('pablo', 'P1c', 'aceptar'),
                pg_temp.save('marta', 'd5', 'P1c', '{"evidencia": "x"}'::jsonb)],
  ARRAY['P0002:not_found', 'P0002:not_found'], '... nobody acts or writes, as if it were not theirs');
SELECT is(pg_temp.q_all(ARRAY['bruno', 'marta'], 'SELECT public.diseno_esperan_respuesta()::text'),
  ARRAY['bruno:[]', 'marta:[]'], '... nothing waits for an answer');
SELECT is(public.diseno_notice_check((pg_temp.nrow('diseno_recordatorios', 'bruno', pg_temp.day(0))).id), 'defer:off',
  '... an unsent reminder waits');

-- ---------------------------------------------------------------------------
-- 14. Deletions that work today keep working (9)
-- ---------------------------------------------------------------------------
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('raul')),
  'deleting Raúl''s profile (a provider) succeeds');
SELECT ok((SELECT count(*) >= 2 AND bool_and(c.provider_id IS NULL AND c.provider_name = 'Raúl Soto')
             FROM public.diseno_condicion c WHERE c.provider_key = pg_temp.uid('raul'))
          AND (SELECT count(*) >= 3 AND bool_and(a.actor_id IS NULL AND a.actor_name = 'Raúl Soto')
                 FROM public.diseno_promesa_act a WHERE a.act = 'cuenta_conmigo' AND a.actor_kind = 'provider'
                  AND a.promesa_id IN (pg_temp.k('P1'), pg_temp.k('P1c'))
                  AND a.actor_name = 'Raúl Soto'),
  '... his condiciones and his acts keep his name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('lucia')),
  'deleting Lucía''s profile (a contraparte) succeeds');
SELECT ok((SELECT p.contraparte_id IS NULL AND p.contraparte_name = 'Lucía Mena' FROM public.diseno_promesa p
            WHERE p.id = pg_temp.k('P1'))
          AND (SELECT count(*) >= 4 AND bool_and(a.actor_id IS NULL) FROM public.diseno_promesa_act a
                WHERE a.actor_name = 'Lucía Mena'),
  '... the promesa and the history keep her name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')),
  'deleting Marta''s profile (the realizador) succeeds');
SELECT ok(p.final_realizador_id IS NULL AND p.final_realizador_key = pg_temp.uid('marta')
          AND p.final_realizador_name = 'Marta Ríos' AND p.created_by IS NULL AND p.created_by_name = 'Marta Ríos',
  '... the revoked promesa keeps who she was') FROM public.diseno_promesa p WHERE p.id = pg_temp.k('P1');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920001', 'deleting school A succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_promesa WHERE school_id = 920001)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_terms WHERE school_id = 920001)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_condicion WHERE school_id = 920001)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_hito WHERE school_id = 920001)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa_act WHERE school_id = 920001)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_item WHERE school_id = 920001),
  '... its promesas, terms, condiciones, hitos, history and reminder items went with it');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920002', 'deleting school B succeeds');

SELECT * FROM finish();
ROLLBACK;
