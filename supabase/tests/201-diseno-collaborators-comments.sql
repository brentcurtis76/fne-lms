-- =============================================================================
-- 201-diseno-collaborators-comments.sql — Diseño 2027, release 3, part 4:
-- migration 20261213100300_diseno_collaborators_comments.sql.
--
--   0. catalog: the two tables, row security, rules, grants, triggers, every
--      reference and its deletion rule, the one-active-row key (a stored
--      generated mark inside the table's own key), who may execute each of
--      the 20 functions, fixed search paths
--   1. S7: Marta adds Irene and Bruno (event 4); both read the legado and her
--      draft; Hugo, Marta herself, Lucía (her contraparte) and an unknown id
--      are refused, also inside a list with a valid person, writing nothing;
--      Irene cannot add anyone; an active collaborator is skipped
--   2. collaborator_scope 'community'; the search of «Agregar personas»
--   3. the people of the diseño (diseno_people)
--   4. S8: Irene comments on a hito of the draft (event 5 to Marta); Marta
--      answers (Irene told, notice only) and resolves; Irene cannot resolve,
--      edit Marta's comment, or write the promesa; the refusals of a comment;
--      edit and delete; a deleted comment holds no text for anybody;
--      «Conversación del curso»; Lucía does not read the thread of a draft
--  4b. blocker 10: Irene, a collaborator, is assigned as Marta's contraparte:
--      while she is, she is not a collaborator (no draft, no draft thread,
--      listed as contraparte only); a collaborator again once it ends
--   5. S9: Marta removes Bruno (event 4, end); he reads and writes nothing,
--      his comment stays with his name; the hook (event 6): the active
--      collaborator is told, the removed one is not; Lucía reads the promesa's
--      thread from «Propuesta» on; a provider reads none; a contraparte of one
--      promesa reads no comment of another; the counts
--   6. S10, S19b: Carla, Ana, Sofía, Nora and Raúl read no comment and write
--      none, in every open state; Sofía, Ana and Nora change no collaborator
--      and no comment
--   7. Bruno added again (a new row); «Salir de este curso» by Irene
--  7b. a collaborator row gives while its person keeps the school tie,
--      checked at each reading: Bruno's role at the school ends, or the
--      school is switched off: no legado, no draft, no comment, not listed,
--      not told, no «Donde colaboro»; all of it back with the tie while his
--      row is still active (Irene, whose row ended, gets nothing back). The
--      community scope and who is a cargo decide only who may be added:
--      out of Marta's community, with Diego of another community a cargo, or
--      with nobody a cargo, Bruno keeps everything and is still listed,
--      while people outside the community may not be added
--   8. diseno_notice_check: the three new entitlements, and one case of each
--      earlier entitlement as before
--  8b. fourth mend of the third reading: one reminder per person and Chile
--      day, owned by one row (diseno_reminder_day): a second row of the same
--      day is refused for the bell and the email; the next day a new one is
--      sent
--   9. the readers of the legado (blocker 7: a contraparte stored on an open
--      promesa); school A switched off: every function refuses or answers
--      nothing
--  10. deleting the people (authors, collaborators, the person a cargo, a
--      person reminded) and the schools succeeds and keeps the names; the
--      reminder days go with their person and their school
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(128);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE TEMP TABLE k (name text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON k TO anon, authenticated, service_role;
CREATE TEMP TABLE snap (name text PRIMARY KEY, v text) ON COMMIT DROP;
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
CREATE OR REPLACE FUNCTION pg_temp.all_as(ps text[], v text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT w || ':' || v FROM unnest(ps) WITH ORDINALITY AS t(w, o) ORDER BY o);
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
-- Everything the acts of this migration could write, as one fingerprint (read
-- as the owner): the collaborator rows, the comments, the ledger, the
-- promesas and their history.
CREATE OR REPLACE FUNCTION pg_temp.sig() RETURNS text AS $$
  SELECT md5(COALESCE((SELECT string_agg(to_jsonb(c)::text, '|' ORDER BY c.id) FROM public.diseno_collaborator c), '')
             || '#' || COALESCE((SELECT string_agg(to_jsonb(c)::text, '|' ORDER BY c.id) FROM public.diseno_comment c), '')
             || '#' || COALESCE((SELECT string_agg(n.id::text, '|' ORDER BY n.id) FROM public.diseno_notice n), '')
             || '#' || COALESCE((SELECT string_agg(to_jsonb(p)::text, '|' ORDER BY p.id) FROM public.diseno_promesa p), '')
             || '#' || (SELECT count(*)::text FROM public.diseno_promesa_act));
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.snap(n text) RETURNS void AS $$
  INSERT INTO snap VALUES (n, pg_temp.sig()) ON CONFLICT (name) DO UPDATE SET v = EXCLUDED.v;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.same(n text) RETURNS boolean AS $$
  SELECT pg_temp.sig() = (SELECT v FROM snap WHERE name = n);
$$ LANGUAGE sql;
-- Scenario names of a jsonb array of person ids, sorted.
CREATE OR REPLACE FUNCTION pg_temp.names(a jsonb) RETURNS text AS $$
  SELECT COALESCE((SELECT string_agg(COALESCE(i.p, '?'), ',' ORDER BY COALESCE(i.p, '?'))
                     FROM jsonb_array_elements_text(a) AS x(v) LEFT JOIN ids i ON i.id = x.v::uuid), '');
$$ LANGUAGE sql;
-- «Agregar personas» on the 5° A: 'added=<names>;skipped=<names>' or
-- '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.add_ids(who text, people uuid[]) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_collaborators_add(pg_temp.k('d5'), people);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'added=' || pg_temp.names(v -> 'added') || ';skipped=' || pg_temp.names(v -> 'skipped');
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.add(who text, people text[]) RETURNS text AS $$
  SELECT pg_temp.add_ids(who, ARRAY(SELECT pg_temp.uid(x) FROM unnest(people) WITH ORDINALITY AS t(x, o) ORDER BY o));
$$ LANGUAGE sql;
-- «Quitar» / «Salir de este curso»: 'removal=<kind>' or '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.rm(who text, person text) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_collaborator_remove(pg_temp.k('d5'), pg_temp.uid(person));
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'removal=' || (v ->> 'removal');
END;
$$ LANGUAGE plpgsql;
-- Writing a comment on the 5° A (pk: the promesa's key name, NULL for the
-- course): 'written' (the new id kept under ck) or '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.cw(who text, ck text, pk text, part text, pkey uuid, body text,
                                      reply text DEFAULT NULL) RETURNS text AS $$
DECLARE
  v uuid;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_comment_write(pg_temp.k('d5'), pg_temp.k(pk), part, pkey, body, pg_temp.k(reply));
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  INSERT INTO k VALUES (ck, v) ON CONFLICT (name) DO UPDATE SET id = EXCLUDED.id;
  RETURN 'written';
END;
$$ LANGUAGE plpgsql;
-- Edit, delete or resolve a comment: 'ok' or '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.cact(who text, a text, ck text, body text DEFAULT NULL) RETURNS text AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  BEGIN
    IF a = 'edit' THEN
      v := public.diseno_comment_edit(pg_temp.k(ck), body);
    ELSIF a = 'delete' THEN
      v := public.diseno_comment_delete(pg_temp.k(ck));
    ELSE
      v := public.diseno_comment_resolve(pg_temp.k(ck));
    END IF;
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'ok';
END;
$$ LANGUAGE plpgsql;
-- What a person reads of one thread (pk NULL: the course's): 'reads' (the
-- reader and a direct SELECT give every comment of it), 'none' (no reader
-- answer, no row), or what is mixed.
CREATE OR REPLACE FUNCTION pg_temp.thread(who text, pk text) RETURNS text AS $$
DECLARE
  v  jsonb;
  n  bigint;
  nt bigint;
BEGIN
  SELECT count(*) INTO nt FROM public.diseno_comment c
   WHERE c.diseno_id = pg_temp.k('d5') AND c.promesa_id IS NOT DISTINCT FROM pg_temp.k(pk);
  PERFORM pg_temp.as_user(who);
  v := public.diseno_comments(pg_temp.k('d5'), pg_temp.k(pk));
  SELECT count(*) INTO n FROM public.diseno_comment c
   WHERE c.diseno_id = pg_temp.k('d5') AND c.promesa_id IS NOT DISTINCT FROM pg_temp.k(pk);
  PERFORM pg_temp.reset_auth();
  RETURN CASE WHEN v IS NULL AND n = 0 THEN 'none'
              WHEN v IS NOT NULL AND nt > 0 AND n = nt AND jsonb_array_length(v -> 'comments') = nt THEN 'reads'
              ELSE format('mixed:%s:%s:%s', COALESCE(jsonb_array_length(v -> 'comments')::text, 'null'), n, nt) END;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.threads(ps text[], pk text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT w || ':' || pg_temp.thread(w, pk) FROM unnest(ps) WITH ORDINALITY AS t(w, o) ORDER BY o);
$$ LANGUAGE sql;
-- A thread as the screen shows it: 'can_write/can_resolve|author:mine:state,...'.
CREATE OR REPLACE FUNCTION pg_temp.tl(who text, pk text) RETURNS text AS $$
  SELECT pg_temp.q(who, format(
    'SELECT (v ->> ''can_write'') || ''/'' || (v ->> ''can_resolve'') || ''|''
            || COALESCE((SELECT string_agg((x ->> ''author_name'') || '':'' || (x ->> ''mine'') || '':''
                                           || CASE WHEN (x ->> ''deleted'')::boolean THEN ''deleted''
                                                   WHEN x ->> ''resolved_at'' IS NOT NULL THEN ''resolved''
                                                   ELSE ''open'' END, '','' ORDER BY o)
                           FROM jsonb_array_elements(v -> ''comments'') WITH ORDINALITY AS t(x, o)), '''')
       FROM (SELECT public.diseno_comments(%L, %L) AS v) s WHERE v IS NOT NULL',
    pg_temp.k('d5'), pg_temp.k(pk)));
$$ LANGUAGE sql;
-- The people of the 5° A as a person reads them:
-- 'a cargo|contraparte|collaborator:role,...|can_manage|can_leave'.
CREATE OR REPLACE FUNCTION pg_temp.people(who text) RETURNS text AS $$
  SELECT pg_temp.q(who, format(
    'SELECT concat_ws(''|'', v -> ''a_cargo'' ->> ''name'', v -> ''contraparte'' ->> ''name'',
                      (SELECT string_agg((x ->> ''name'') || '':'' || (x ->> ''role''), '','' ORDER BY o)
                         FROM jsonb_array_elements(v -> ''collaborators'') WITH ORDINALITY AS t(x, o)),
                      v ->> ''can_manage'', v ->> ''can_leave'')
       FROM (SELECT public.diseno_people(%L) AS v) s WHERE v IS NOT NULL', pg_temp.k('d5')));
$$ LANGUAGE sql;
-- The search of «Agregar personas»: 'name:role:group,...', '' or '<null>'.
CREATE OR REPLACE FUNCTION pg_temp.cand(who text, query text) RETURNS text AS $$
  SELECT pg_temp.q(who, format(
    'SELECT CASE WHEN v IS NULL THEN NULL
                 ELSE COALESCE((SELECT string_agg((x ->> ''name'') || '':'' || (x ->> ''role'') || '':'' || (x ->> ''group''),
                                                  '','' ORDER BY o)
                                  FROM jsonb_array_elements(v) WITH ORDINALITY AS t(x, o)), '''') END
       FROM (SELECT public.diseno_collaborator_candidates(%L, %L) AS v) s', pg_temp.k('d5'), query));
$$ LANGUAGE sql;
-- The open comments per thread a person reads: '<course or ->;<promesa>=<n>,...'.
CREATE OR REPLACE FUNCTION pg_temp.counts(who text) RETURNS text AS $$
  SELECT pg_temp.q(who, format(
    'SELECT COALESCE(v ->> ''curso'', ''-'') || '';''
            || COALESCE((SELECT string_agg(kk.name || ''='' || (x ->> ''open''), '','' ORDER BY kk.name)
                           FROM jsonb_array_elements(v -> ''promesas'') AS t(x)
                           JOIN k kk ON kk.id = (x ->> ''promesa_id'')::uuid), '''')
       FROM (SELECT public.diseno_comment_counts(%L) AS v) s WHERE v IS NOT NULL', pg_temp.k('d5')));
$$ LANGUAGE sql;
-- The recipients (scenario names) of the ledger rows of one event and occurrence.
CREATE OR REPLACE FUNCTION pg_temp.told(t text, occ text) RETURNS text[] AS $$
  SELECT ARRAY(SELECT i.p FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                WHERE n.event_type = t AND n.occurrence = occ ORDER BY i.p);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nrow(t text, who text, occ text) RETURNS public.diseno_notice AS $$
  SELECT n FROM public.diseno_notice n WHERE n.event_type = t AND n.recipient_id = pg_temp.uid(who) AND n.occurrence = occ;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.ck_row(t text, who text, occ text) RETURNS text AS $$
  SELECT COALESCE(public.diseno_notice_check((pg_temp.nrow(t, who, occ)).id), '<no row>');
$$ LANGUAGE sql;
-- A ledger row written by the owner with a given entitlement, and the
-- verdict of the check on it.
CREATE OR REPLACE FUNCTION pg_temp.chk(n integer, ent text, who text, ref text, occ text DEFAULT 't201:') RETURNS text AS $$
DECLARE
  v uuid;
BEGIN
  v := public.diseno_notice_enqueue(920101, 1::smallint, 'diseno_test_check', occ || n::text, pg_temp.uid(who),
                                    'notice', ent, ref, '{}'::jsonb, false);
  RETURN ent || '=' || COALESCE(public.diseno_notice_check(v), '<no row>');
END;
$$ LANGUAGE plpgsql;
-- The revision the page shows now (read as the owner), added to a payload or
-- fields object that does not name one, as the page sends it.
CREATE OR REPLACE FUNCTION pg_temp.with_rev(pk text, j jsonb) RETURNS jsonb AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'object' AND NOT (j ? 'expected_revision')
                   AND EXISTS (SELECT 1 FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk))
              THEN j || jsonb_build_object('expected_revision',
                                           (SELECT p.revision FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk)))
              ELSE j END;
$$ LANGUAGE sql;
-- Writing a promesa (the committed function): 'saved' or '<sqlstate>:<message>'.
CREATE OR REPLACE FUNCTION pg_temp.save_x(who text, pk text, st text, f jsonb) RETURNS text AS $$
DECLARE
  v_old uuid := pg_temp.k(pk);
  v     uuid;
BEGIN
  f := pg_temp.with_rev(pk, f);
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_save(pg_temp.k('d5'), v_old, st, f);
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
-- An act on a promesa with the expectations the page would send now.
CREATE OR REPLACE FUNCTION pg_temp.act(who text, pk text, a text, pl jsonb DEFAULT '{}'::jsonb) RETURNS text AS $$
DECLARE
  r record;
  v jsonb;
BEGIN
  SELECT p.state, p.proposal_round, p.current_terms_id INTO r FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  pl := pg_temp.with_rev(pk, pl);
  PERFORM pg_temp.as_user(who);
  BEGIN
    v := public.diseno_promesa_act(pg_temp.k(pk), a, r.state, r.proposal_round, r.current_terms_id, pl);
  EXCEPTION WHEN others THEN
    PERFORM pg_temp.reset_auth();
    RETURN SQLSTATE || ':' || SQLERRM;
  END;
  PERFORM pg_temp.reset_auth();
  RETURN 'state=' || (v ->> 'state');
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.full_fields(pkey text, conds jsonb) RETURNS jsonb AS $$
  SELECT jsonb_build_object(
    'practica_key', pkey, 'nivel_partida', 1, 'nivel_prometido', 3, 'fecha', '2027-11-30',
    'evidencia', 'Las rúbricas aplicadas y lo que dicen los estudiantes',
    'hitos', jsonb_build_array(jsonb_build_object('nombre', 'Primera aplicación', 'mes_inicio', '2027-04',
                                                  'fecha_fin', '2027-05-31', 'evidencia', 'Trabajos revisados')),
    'condiciones', conds);
$$ LANGUAGE sql;
-- The stable keys of a promesa's hito and of a provider's condición, and the
-- id of that condición, in the terms in force.
CREATE OR REPLACE FUNCTION pg_temp.hkey(pk text) RETURNS uuid AS $$
  SELECT h.hito_key FROM public.diseno_hito h JOIN public.diseno_promesa p ON p.current_terms_id = h.terms_id
   WHERE p.id = pg_temp.k(pk) AND h.removed_at IS NULL ORDER BY h.created_at, h.id LIMIT 1;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.ckey(pk text, who text) RETURNS uuid AS $$
  SELECT c.condicion_key FROM public.diseno_condicion c JOIN public.diseno_promesa p ON p.current_terms_id = c.terms_id
   WHERE p.id = pg_temp.k(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.cid(pk text, who text) RETURNS uuid AS $$
  SELECT c.id FROM public.diseno_condicion c JOIN public.diseno_promesa p ON p.current_terms_id = c.terms_id
   WHERE p.id = pg_temp.k(pk) AND c.provider_key = pg_temp.uid(who) AND c.removed_at IS NULL;
$$ LANGUAGE sql;
-- S10, S19b: in every open state of a promesa, each person reads no comment
-- of it or of the course, and writes none; once it is «Prometida» each of them
-- reads the promesa itself. Returns every answer that is not the expected
-- one, and 'written' if anything was written. The state is restored.
CREATE OR REPLACE FUNCTION pg_temp.outsiders(pk text, ps text[]) RETURNS text[] AS $$
DECLARE
  s      text;
  w      text;
  r      text;
  out    text[] := '{}';
  v_orig text;
BEGIN
  SELECT p.state INTO v_orig FROM public.diseno_promesa p WHERE p.id = pg_temp.k(pk);
  PERFORM pg_temp.snap('outsiders');
  FOREACH s IN ARRAY ARRAY['borrador', 'propuesta', 'devuelta', 'prometida', 'en_renegociacion'] LOOP
    UPDATE public.diseno_promesa p SET state = s WHERE p.id = pg_temp.k(pk);
    FOREACH w IN ARRAY ps LOOP
      r := pg_temp.thread(w, pk) || '/' || pg_temp.thread(w, NULL) || '/'
           || pg_temp.cw(w, 'never', pk, NULL, NULL, 'Hola') || '/' || pg_temp.cw(w, 'never', NULL, NULL, NULL, 'Hola');
      IF r <> 'none/none/P0002:not_found/P0002:not_found' THEN
        out := out || (s || '/' || w || '=' || r);
      END IF;
      IF s = 'prometida' THEN
        r := pg_temp.q(w, format('SELECT public.diseno_can_read_promesa(%L)::text', pg_temp.k(pk)));
        IF r <> 'true' THEN
          out := out || (s || '/' || w || '=promesa:' || r);
        END IF;
      END IF;
    END LOOP;
  END LOOP;
  UPDATE public.diseno_promesa p SET state = v_orig WHERE p.id = pg_temp.k(pk);
  IF NOT pg_temp.same('outsiders') THEN
    out := out || 'written'::text;
  END IF;
  RETURN out;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 0. Catalog (34)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE tb (t text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO tb VALUES ('diseno_collaborator'), ('diseno_comment');

SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_collaborator) AND NOT EXISTS (SELECT 1 FROM public.diseno_comment)
          AND (SELECT count(*) = 2 FROM pg_class c JOIN tb ON tb.t = c.relname
                WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'),
  'the two tables exist and the migration wrote no row');
SELECT tests.rls_enabled('public', 'diseno_collaborator');
SELECT tests.rls_enabled('public', 'diseno_comment');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s|%s:%s:%s:%s', p.polrelid::regclass, p.polname, p.polcmd, p.polpermissive,
                                     p.polroles::regrole[]::text)
                         FROM pg_policy p JOIN tb ON p.polrelid = ('public.' || tb.t)::regclass)),
  pg_temp.sorted(ARRAY[
    'diseno_collaborator|diseno_collaborator_read:r:t:{authenticated}',
    'diseno_collaborator|forced_password_change_guard:*:f:{authenticated}',
    'diseno_comment|diseno_comment_read:r:t:{authenticated}',
    'diseno_comment|forced_password_change_guard:*:f:{authenticated}']),
  'one SELECT rule for authenticated per table and the forced-password-change guard');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s', c.relname,
                                     CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END,
                                     a.privilege_type)
                         FROM pg_class c JOIN tb ON tb.t = c.relname, aclexplode(c.relacl) a
                        WHERE c.relnamespace = 'public'::regnamespace
                          AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))),
  ARRAY['diseno_collaborator:authenticated:SELECT', 'diseno_comment:authenticated:SELECT'],
  'table grants: SELECT to authenticated, nothing else to any API role');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['anon', 'service_role']) r,
                unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege(r, 'public.' || tb.t, op))
  AND NOT EXISTS (
  SELECT 1 FROM tb, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
   WHERE has_table_privilege('authenticated', 'public.' || tb.t, op)),
  'no browser role writes either table; anon and service_role hold nothing');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s.%s:%s', t.tgrelid::regclass, t.tgname,
                                     CASE WHEN (t.tgtype & 16) <> 0 THEN 'update' ELSE '' END
                                     || CASE WHEN (t.tgtype & 8) <> 0 THEN '+delete' ELSE '' END)
                         FROM pg_trigger t JOIN tb ON t.tgrelid = ('public.' || tb.t)::regclass
                        WHERE NOT t.tgisinternal)),
  ARRAY['diseno_collaborator.diseno_collaborator_identity:update', 'diseno_comment.diseno_comment_identity:update'],
  'the identity guards, on changes only (a removal by the database is never stopped)');
SELECT is(
  pg_temp.sorted(ARRAY(SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)
                         FROM pg_constraint c
                         JOIN tb ON c.conrelid = ('public.' || tb.t)::regclass
                         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                        WHERE c.contype = 'f')),
  pg_temp.sorted(ARRAY[
    'diseno_collaborator.added_by>profiles:n', 'diseno_collaborator.diseno_id>diseno:c',
    'diseno_collaborator.person_id>profiles:c', 'diseno_collaborator.removed_by>profiles:n',
    'diseno_collaborator.school_id>schools:c',
    'diseno_comment.author_id>profiles:n', 'diseno_comment.diseno_id>diseno:c',
    'diseno_comment.promesa_id>diseno_promesa:c', 'diseno_comment.reply_to>diseno_comment:n',
    'diseno_comment.resolved_by>profiles:n', 'diseno_comment.school_id>schools:c']),
  'every reference: schools, diseños and promesas CASCADE; the collaborator CASCADE (an access row); every other person and the reply SET NULL');
SELECT ok((SELECT array_agg(format('%s:%s:%s', c.conname,
                                   CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                                   (SELECT string_agg(a.attname, ',' ORDER BY x.ord)
                                      FROM unnest(c.conkey) WITH ORDINALITY AS x(attnum, ord)
                                      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = x.attnum)))
             FROM pg_constraint c JOIN tb ON c.conrelid = ('public.' || tb.t)::regclass
            WHERE c.contype = 'u')
          = ARRAY['diseno_collaborator_one_active:immediate:diseno_id,person_id,active_mark']
          AND (SELECT array_agg(format('%s.%s', a.attrelid::regclass, a.attname))
                 FROM pg_attribute a JOIN tb ON a.attrelid = ('public.' || tb.t)::regclass
                WHERE a.attgenerated = 's' AND NOT a.attisdropped)
              = ARRAY['diseno_collaborator.active_mark']
          AND NOT EXISTS (SELECT 1 FROM pg_index i JOIN tb ON i.indrelid = ('public.' || tb.t)::regclass
                           WHERE i.indisunique AND NOT i.indisprimary
                             AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid)),
  'one active row per diseño and person: a named key of the table with a stored generated mark, and no other unique index');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_is_collaborator_for(uuid, uuid)',                                false),
  ('public.diseno_collaborator_eligible_for(uuid, uuid)',                          false),
  ('public.diseno_can_read_comments_for(uuid, uuid, uuid)',                        false),
  ('public.diseno_people_payload(uuid, uuid)',                                     false),
  ('public.diseno_school_role_of(uuid, integer)',                                  false),
  ('public.diseno_legado_readers(uuid)',                                           false),
  ('public.diseno_promesa_notify_collaborators(uuid, smallint, text, text, jsonb)', false),
  ('public.diseno_notice_check(uuid)',                                             false),
  ('public.diseno_is_collaborator(uuid)',                                          true),
  ('public.diseno_can_read_comments(uuid, uuid)',                                  true),
  ('public.diseno_collaborators_add(uuid, uuid[])',                                true),
  ('public.diseno_collaborator_remove(uuid, uuid)',                                true),
  ('public.diseno_comment_write(uuid, uuid, text, uuid, text, uuid)',              true),
  ('public.diseno_comment_edit(uuid, text)',                                       true),
  ('public.diseno_comment_delete(uuid)',                                           true),
  ('public.diseno_comment_resolve(uuid)',                                          true),
  ('public.diseno_people(uuid)',                                                   true),
  ('public.diseno_collaborator_candidates(uuid, text)',                            true),
  ('public.diseno_comments(uuid, uuid)',                                           true),
  ('public.diseno_comment_counts(uuid)',                                           true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND NOT has_function_privilege('service_role', f.sig, 'EXECUTE')
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure)
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER, search path pinned, EXECUTE authenticated=%s and nobody else', f.sig, f.auth_x))
FROM fn f ORDER BY f.sig;

-- The reminder day (fourth mend of the third reading; the table is created by
-- the promesas migration, its first user): row security, no rule but the
-- forced-password-change guard, no right for any API role, its references,
-- its one key inside the table.
SELECT tests.rls_enabled('public', 'diseno_reminder_day');
SELECT is(pg_temp.sorted(ARRAY(SELECT format('%s:%s:%s', p.polname, p.polcmd, p.polroles::regrole[]::text)
                                 FROM pg_policy p WHERE p.polrelid = 'public.diseno_reminder_day'::regclass)),
  ARRAY['forced_password_change_guard:*:{authenticated}'],
  'diseno_reminder_day: no rule but the forced-password-change guard');
SELECT ok(NOT EXISTS (SELECT 1 FROM pg_class c, aclexplode(c.relacl) a
                       WHERE c.oid = 'public.diseno_reminder_day'::regclass
                         AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))
          AND NOT EXISTS (SELECT 1 FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r,
                                        unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) op
                           WHERE has_table_privilege(r, 'public.diseno_reminder_day', op)),
  'diseno_reminder_day: no API role reads or writes it');
SELECT is(pg_temp.sorted(ARRAY(SELECT format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype)
                                 FROM pg_constraint c
                                 JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                                WHERE c.conrelid = 'public.diseno_reminder_day'::regclass AND c.contype = 'f')),
  ARRAY['diseno_reminder_day.notice_id>diseno_notice:c'],
  'diseno_reminder_day: its one reference is its ledger row, and it goes with it (and so with its person and its school)');
SELECT ok((SELECT array_agg(format('%s:%s:%s', c.conname,
                                   CASE WHEN c.condeferrable THEN 'deferrable' ELSE 'immediate' END,
                                   (SELECT string_agg(a.attname, ',' ORDER BY x.ord)
                                      FROM unnest(c.conkey) WITH ORDINALITY AS x(attnum, ord)
                                      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = x.attnum)))
             FROM pg_constraint c WHERE c.conrelid = 'public.diseno_reminder_day'::regclass AND c.contype = 'u')
          = ARRAY['diseno_reminder_day_once:immediate:recipient_id,chile_day']
          AND NOT EXISTS (SELECT 1 FROM pg_index i
                           WHERE i.indrelid = 'public.diseno_reminder_day'::regclass
                             AND i.indisunique AND NOT i.indisprimary
                             AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid))
          AND obj_description('public.diseno_reminder_day'::regclass, 'pg_class') IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                           WHERE a.attrelid = 'public.diseno_reminder_day'::regclass AND a.attnum > 0
                             AND NOT a.attisdropped AND a.attname <> 'id'
                             AND col_description(a.attrelid, a.attnum) IS NULL)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_reminder_day),
  'diseno_reminder_day: one owner per person and Chile day, a named key of the table and no other unique index; described in words; empty');

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School A (920101) on, school B (920102) off.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27c_' || p, 'd27c-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'marta', 'lucia', 'raul', 'carla', 'bruno', 'irene', 'elena', 'diego',
                  'sofia', 'nora', 'hugo']) p;
INSERT INTO public.profiles (id, name, email)
SELECT pg_temp.uid(p), n, 'd27c-' || p || '@example.test' FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('marta', 'Marta Ríos'), ('lucia', 'Lucía Mena'),
  ('raul', 'Raúl Pinto'), ('carla', 'Carla Núñez'), ('bruno', 'Bruno Lagos'), ('irene', 'Irene Soto'),
  ('elena', 'Elena Paz'), ('diego', 'Diego Lara'), ('sofia', 'Sofía Bravo'), ('nora', 'Nora Vidal'),
  ('hugo', 'Hugo Sáez')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email;
INSERT INTO public.schools (id, name) VALUES
  (920101, 'D27C Colegio Los Aromos (pgTAP 201)'),
  (920102, 'D27C Escuela El Maitén (pgTAP 201)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (920101, true), (920102, false);
-- A database made from structure alone has none of the rows a migration wrote. This file reads the settings at
-- their built defaults (20261211100000), changes collaborator_scope for its checks, and acts on promesas, which
-- read the state table diseno_transition (20261213100200); so it writes those rows as the migrations do, each
-- only when it is missing. On a database built from the migrations the rows are there and these statements
-- write nothing.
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
-- C1: Marta, Raúl, Carla, Bruno, Irene, led by Lucía. C2: Diego. Elena's role
-- and the equipo directivo have no community.
INSERT INTO public.growth_communities (id, school_id, name) VALUES
  ('20100000-0000-4000-8000-0000000000c1', 920101, 'D27C Comunidad Uno (pgTAP 201)'),
  ('20100000-0000-4000-8000-0000000000c2', 920101, 'D27C Comunidad Dos (pgTAP 201)');
INSERT INTO public.user_roles (user_id, role_type, school_id, community_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, c::uuid, true FROM (VALUES
  ('ana',   'equipo_directivo', 920101,        NULL),
  ('pablo', 'equipo_directivo', 920101,        NULL),
  ('marta', 'docente',          920101,        '20100000-0000-4000-8000-0000000000c1'),
  ('lucia', 'lider_comunidad',  920101,        '20100000-0000-4000-8000-0000000000c1'),
  ('raul',  'docente',          920101,        '20100000-0000-4000-8000-0000000000c1'),
  ('carla', 'docente',          920101,        '20100000-0000-4000-8000-0000000000c1'),
  ('bruno', 'docente',          920101,        '20100000-0000-4000-8000-0000000000c1'),
  ('irene', 'docente',          920101,        '20100000-0000-4000-8000-0000000000c1'),
  ('elena', 'docente',          920101,        NULL),
  ('diego', 'docente',          920101,        '20100000-0000-4000-8000-0000000000c2'),
  ('sofia', 'consultor',        NULL::integer, NULL),
  ('nora',  'admin',            NULL::integer, NULL),
  ('hugo',  'docente',          920102,        NULL)) v(p, r, s, c);
INSERT INTO public.consultant_assignments (consultant_id, school_id, is_active, assignment_type) VALUES
  (pg_temp.uid('sofia'), 920101, true, 'monitoring');

-- The rubric of the course's grade (three prácticas), fixed as the basis of
-- the diseños below.
INSERT INTO k VALUES
  ('m1', '20100000-0000-4000-8000-0000000001a1'), ('m2', '20100000-0000-4000-8000-0000000001a2'),
  ('m3', '20100000-0000-4000-8000-0000000001a3'),
  ('TE', '20100000-0000-4000-8000-0000000002e1'), ('SE', '20100000-0000-4000-8000-0000000003e1'),
  ('d5', '20100000-0000-4000-8000-000000000d05'), ('dB', '20100000-0000-4000-8000-000000000db5'),
  ('nope', gen_random_uuid());
CREATE OR REPLACE FUNCTION pg_temp.md(m text, nm text, ord integer) RETURNS jsonb AS $$
  SELECT jsonb_build_object('id', pg_temp.k(m), 'name', nm, 'display_order', ord,
                            'indicators', jsonb_build_array(jsonb_build_object(
                              'id', gen_random_uuid(), 'name', 'Criterios claros', 'category', 'profundidad',
                              'display_order', 1, 'level_2_descriptor', btrim(nm) || ' nivel 2')));
$$ LANGUAGE sql;
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (920190, 'Grade 201 quinto', 920190);
INSERT INTO public.assessment_templates (id, area, version, name, status, grade_id) VALUES
  (pg_temp.k('TE'), 'evaluacion', '201.1', 'D27C Evaluación (pgTAP 201)', 'published', 920190);
INSERT INTO public.assessment_template_snapshots (id, template_id, version, snapshot_data, created_at) VALUES
  (pg_temp.k('SE'), pg_temp.k('TE'), '201.1', jsonb_build_object('objectives', jsonb_build_array(
     jsonb_build_object('id', gen_random_uuid(), 'name', 'Diseño de la evaluación', 'display_order', 1,
                        'modules', jsonb_build_array(pg_temp.md('m1', 'Construcción de rúbricas', 1),
                                                     pg_temp.md('m2', 'Retroalimentación oportuna', 2),
                                                     pg_temp.md('m3', 'Autoevaluación', 3))))),
   '2026-02-01T12:00:00Z');

-- 2027, confirmed. School A: 5 BASICO A (Marta). School B (off): 5 BASICO A (Hugo).
INSERT INTO public.diseno_school_year
  (id, school_id, year, total_students, grade_levels, courses_per_level, period_system, programme_stage,
   stage_confirmed, status, copied_from, confirmed_at)
VALUES
  ('20100000-0000-4000-8000-0000000270a0', 920101, 2027, 300, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 3,
   true, 'confirmed', '{}', now()),
  ('20100000-0000-4000-8000-0000000270b0', 920102, 2027, 100, ARRAY['5_basico'], '{"5_basico": 1}', 'semestral', 2,
   true, 'confirmed', '{}', now());
INSERT INTO public.diseno_course_year
  (id, school_year_id, school_id, year, grade_level, course_name, grade_id, disposition)
VALUES
  ('20100000-0000-4000-8000-0000000275a0', '20100000-0000-4000-8000-0000000270a0', 920101, 2027, '5_basico', '5 BASICO A', 920190, 'opens'),
  ('20100000-0000-4000-8000-0000000275f0', '20100000-0000-4000-8000-0000000270b0', 920102, 2027, '5_basico', '5 BASICO A', 920190, 'opens');
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
SELECT sy::uuid, s, 2027, cy::uuid, NULL, pg_temp.uid(p), pg_temp.uid(p), n FROM (VALUES
  ('20100000-0000-4000-8000-0000000270a0', 920101, '20100000-0000-4000-8000-0000000275a0', 'marta', 'Marta Ríos'),
  ('20100000-0000-4000-8000-0000000270b0', 920102, '20100000-0000-4000-8000-0000000275f0', 'hugo', 'Hugo Sáez'))
  v(sy, s, cy, p, n);
INSERT INTO public.diseno (id, school_id, year, subject_kind, course_year_id, area, subject_label, opened_by_step) VALUES
  (pg_temp.k('d5'), 920101, 2027, 'course', '20100000-0000-4000-8000-0000000275a0', NULL, '5 BASICO A', 'job'),
  (pg_temp.k('dB'), 920102, 2027, 'course', '20100000-0000-4000-8000-0000000275f0', NULL, '5 BASICO A', 'job');
INSERT INTO public.diseno_ruta_basis (diseno_id, school_id, area, template_snapshot_id, basis) VALUES
  (pg_temp.k('d5'), 920101, 'evaluacion', pg_temp.k('SE'), 'published'),
  (pg_temp.k('dB'), 920102, 'evaluacion', pg_temp.k('SE'), 'published');

-- Marta's two drafts (through the committed function): P1 with a hito and a
-- condición for Raúl; P2 with a hito and no condición.
SELECT pg_temp.save_x('marta', 'P1', NULL, pg_temp.full_fields('evaluacion:construccion de rubricas',
         jsonb_build_array(jsonb_build_object('texto', 'Dos horas de planificación conjunta',
                                              'provider_id', pg_temp.uid('raul')))));
SELECT pg_temp.save_x('marta', 'P2', NULL, pg_temp.full_fields('evaluacion:retroalimentacion oportuna', '[]'::jsonb));

-- ---------------------------------------------------------------------------
-- 1. S7: Marta adds Irene and Bruno (11)
-- ---------------------------------------------------------------------------
SELECT ok(pg_temp.k('P1') IS NOT NULL AND pg_temp.k('P2') IS NOT NULL
          AND (SELECT bool_and(p.state = 'borrador') FROM public.diseno_promesa p WHERE p.diseno_id = pg_temp.k('d5'))
          AND pg_temp.hkey('P1') IS NOT NULL AND pg_temp.ckey('P1', 'raul') IS NOT NULL
          AND public.diseno_resolve_contraparte(pg_temp.k('d5')) = pg_temp.uid('lucia'),
  'fixtures: Marta''s two drafts, a hito and Raúl''s condición; Lucía is the contraparte of the 5° A');
SELECT is(pg_temp.q_all(ARRAY['irene', 'bruno'],
            format('SELECT (public.diseno_can_read_legado(%L) OR public.diseno_can_read_promesa(%L))::text',
                   pg_temp.k('d5'), pg_temp.k('P1'))),
  ARRAY['irene:false', 'bruno:false'], 'before being added, Irene and Bruno read neither the legado nor the draft');
SELECT is(pg_temp.add('marta', ARRAY['irene', 'bruno']), 'added=bruno,irene;skipped=', 'S7: Marta adds Irene and Bruno');
SELECT ok((SELECT count(*) = 2
                  AND bool_and(c.removed_at IS NULL AND c.removal IS NULL AND c.active_mark
                               AND c.added_by = pg_temp.uid('marta') AND c.added_by_name = 'Marta Ríos'
                               AND c.school_id = 920101 AND c.year = 2027)
                  AND array_agg(c.person_name ORDER BY c.person_name) = ARRAY['Bruno Lagos', 'Irene Soto']
             FROM public.diseno_collaborator c WHERE c.diseno_id = pg_temp.k('d5')),
  '... two active rows, with their names and who added them');
SELECT is(ARRAY(SELECT i.p || ':' || n.channel || ':' || n.entitlement || ':' || n.entitlement_ref::text
                       || ':' || (n.occurrence = 'collab:' || c.id::text)::text
                  FROM public.diseno_notice n
                  JOIN ids i ON i.id = n.recipient_id
                  LEFT JOIN public.diseno_collaborator c ON c.person_id = n.recipient_id AND c.diseno_id = pg_temp.k('d5')
                 WHERE n.event_type = 'diseno_colaborador' ORDER BY i.p),
  ARRAY['bruno:notice_email:collaborator:' || pg_temp.k('d5') || ':true',
        'irene:notice_email:collaborator:' || pg_temp.k('d5') || ':true'],
  'event 4 for exactly those two: notice and email, entitlement collaborator, occurrence collab:<row id>');
SELECT ok(pg_temp.keys(n.payload) = ARRAY['actor_name', 'change', 'path', 'school_name', 'subject_kind', 'subject_label']
          AND n.payload ->> 'actor_name' = 'Marta Ríos' AND n.payload ->> 'subject_label' = '5 BASICO A'
          AND n.payload ->> 'change' = 'added' AND n.payload ->> 'path' = '/diseno/' || pg_temp.k('d5')
          AND public.diseno_notice_check(n.id) = 'send',
  '... its payload: names, the course label as stored and the path of the diseño; Irene is entitled to it now')
FROM public.diseno_notice n
WHERE n.event_type = 'diseno_colaborador' AND n.recipient_id = pg_temp.uid('irene');
SELECT is(pg_temp.q_all(ARRAY['irene', 'bruno'],
            format('SELECT (public.diseno_is_collaborator(%L) AND public.diseno_can_read_legado(%L)
                            AND public.diseno_can_read_promesa(%L) AND public.diseno_promesa_view(%L) IS NOT NULL
                            AND (SELECT count(*) FROM public.diseno_promesa p WHERE p.id = %L) = 1)::text',
                   pg_temp.k('d5'), pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('P1'), pg_temp.k('P1'))),
  ARRAY['irene:true', 'bruno:true'], 'both open the legado and read Marta''s draft promesa, by the page and the table');
SELECT pg_temp.snap('s7');
SELECT is(ARRAY[pg_temp.add('marta', ARRAY['hugo']),
                pg_temp.add('marta', ARRAY['carla', 'hugo']),
                pg_temp.add_ids('marta', ARRAY[pg_temp.k('nope')]),
                pg_temp.add_ids('marta', ARRAY[pg_temp.uid('carla'), NULL]),
                pg_temp.add('marta', ARRAY['marta']),
                pg_temp.add('marta', ARRAY['carla', 'lucia']),
                pg_temp.add('irene', ARRAY['carla']),
                pg_temp.add('marta', '{}'::text[])],
  ARRAY['22023:person_not_eligible', '22023:person_not_eligible', '22023:person_not_eligible',
        '22023:person_not_eligible', '22023:cannot_add_self', '22023:already_contraparte', 'P0002:not_found',
        '22023:no_people'],
  'the refusals: Hugo (no role in school A), also in a list with Carla; an unknown id; an empty id; Marta herself; Lucía, her contraparte; Irene cannot add anyone; an empty list');
SELECT ok(pg_temp.same('s7') AND NOT EXISTS (SELECT 1 FROM public.diseno_collaborator c
                                             WHERE c.person_id IN (pg_temp.uid('carla'), pg_temp.uid('hugo'))),
  '... each refusal writes nothing at all: no row, no notice (not even for Carla)');
SELECT is(pg_temp.add('marta', ARRAY['irene']), 'added=;skipped=irene', 'adding Irene again skips her silently');
SELECT ok(pg_temp.same('s7'), '... nothing written');

-- ---------------------------------------------------------------------------
-- 2. collaborator_scope and the search of «Agregar personas» (4)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_setting SET value = '"community"'::jsonb WHERE key = 'collaborator_scope';
SELECT is(ARRAY[pg_temp.add('marta', ARRAY['diego']), pg_temp.add('marta', ARRAY['carla', 'elena']),
                pg_temp.cand('marta', 'ar')],
  ARRAY['22023:person_not_eligible', '22023:person_not_eligible', 'Carla Núñez:docente:comunidad'],
  'collaborator_scope community: Diego (another community) and Elena (no community) are refused, Carla''s list with Elena too; the search keeps only «Tu comunidad»');
SELECT ok(pg_temp.same('s7'), '... nothing written');
UPDATE public.diseno_setting SET value = '"school"'::jsonb WHERE key = 'collaborator_scope';
SELECT is(ARRAY[pg_temp.cand('marta', 'ar'), pg_temp.cand('marta', 'en'), pg_temp.cand('marta', 'D27C-DIEGO@'),
                pg_temp.cand('marta', 'a'), pg_temp.cand('irene', 'ar'), pg_temp.cand('ana', 'ar')],
  ARRAY['Carla Núñez:docente:comunidad,Diego Lara:docente:colegio',
        'Ana Fuentes:equipo_directivo:colegio,Elena Paz:docente:colegio',
        'Diego Lara:docente:colegio', '', '<null>', '<null>'],
  'collaborator_scope school: «Tu comunidad» then «Tu colegio»; never an active collaborator (Irene) or the contraparte (Lucía); found by email; two letters at least; the person a cargo only');
SELECT is(pg_temp.q('marta', format(
            'SELECT (jsonb_array_length(v) = 6
                     AND position(''@'' IN v::text) = 0
                     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) AS t(x), jsonb_object_keys(x) AS j(kk)
                                      WHERE kk NOT IN (''person_id'', ''name'', ''role'', ''group'')))::text
               FROM (SELECT public.diseno_collaborator_candidates(%L, ''d27c-'') AS v) s', pg_temp.k('d5'))),
  'true', 'searching by the shared part of the emails finds the six eligible people; no email and no other key is returned');

-- ---------------------------------------------------------------------------
-- 3. The people of the diseño (1)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.people('marta'), pg_temp.people('irene'), pg_temp.people('ana'), pg_temp.people('carla'),
                pg_temp.people('hugo')],
  ARRAY['Marta Ríos|Lucía Mena|Bruno Lagos:docente,Irene Soto:docente|true|false',
        'Marta Ríos|Lucía Mena|Bruno Lagos:docente,Irene Soto:docente|false|true',
        'Marta Ríos|Lucía Mena|Bruno Lagos:docente,Irene Soto:docente|false|false',
        '<null>', '<null>'],
  'diseno_people: the person a cargo, the contraparte and the collaborators for the legado readers; Marta manages, Irene may leave; nothing for Carla or Hugo');

-- ---------------------------------------------------------------------------
-- 4. S8: comments on the draft; «Conversación del curso» (19)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.cw('irene', 'c1', 'P1', 'hito', pg_temp.hkey('P1'), 'Podríamos mover este hito a mayo'), 'written',
  'S8: Irene comments on a hito of Marta''s draft');
SELECT ok(c.promesa_id = pg_temp.k('P1') AND c.part = 'hito' AND c.part_key = pg_temp.hkey('P1')
          AND c.author_id = pg_temp.uid('irene') AND c.author_name = 'Irene Soto'
          AND c.body = 'Podríamos mover este hito a mayo' AND c.deleted_at IS NULL AND c.resolved_at IS NULL
          AND pg_temp.told('diseno_comentario', 'comment:' || c.id) = ARRAY['marta'],
  '... the comment points at the hito by its stable key; event 5 for Marta only')
FROM public.diseno_comment c WHERE c.id = pg_temp.k('c1');
SELECT ok(n.channel = 'notice_email' AND n.entitlement = 'a_cargo' AND n.entitlement_ref = pg_temp.k('d5')::text
          AND pg_temp.keys(n.payload) = ARRAY['actor_name', 'path', 'school_name', 'subject_kind', 'subject_label',
                                              'thread', 'to']
          AND n.payload ->> 'actor_name' = 'Irene Soto' AND n.payload ->> 'thread' = 'promesa'
          AND n.payload ->> 'path' = '/diseno/promesas/' || pg_temp.k('P1')
          AND position('mayo' IN n.payload::text) = 0 AND public.diseno_notice_check(n.id) = 'send',
  '... notice and email to Marta (a_cargo); no text of the comment travels')
FROM public.diseno_notice n
WHERE n.id = (pg_temp.nrow('diseno_comentario', 'marta', 'comment:' || pg_temp.k('c1'))).id;
SELECT is(pg_temp.cw('marta', 'c2', 'P1', NULL, NULL, 'Sí, lo cambio a mayo', 'c1'), 'written', 'Marta answers');
SELECT is(ARRAY(SELECT i.p || ':' || n.channel || ':' || n.entitlement || ':' || (n.entitlement_ref = pg_temp.k('c2')::text)::text
                  FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                 WHERE n.event_type = 'diseno_comentario' AND n.occurrence = 'comment:' || pg_temp.k('c2') ORDER BY i.p),
  ARRAY['irene:notice:comment_thread:true'], '... Irene, who wrote before in the thread, is told (notice only); Marta is not told of her own answer');
SELECT is(pg_temp.cact('marta', 'resolve', 'c1'), 'ok', 'Marta marks Irene''s comment «Resuelto»');
SELECT ok(c.resolved_at IS NOT NULL AND c.resolved_by = pg_temp.uid('marta') AND c.resolved_by_name = 'Marta Ríos'
          AND c.body IS NOT NULL AND c.deleted_at IS NULL,
  '... resolved by her; the comment and its text stay')
FROM public.diseno_comment c WHERE c.id = pg_temp.k('c1');
SELECT pg_temp.snap('s8');
SELECT is(ARRAY[pg_temp.cact('marta', 'resolve', 'c1'), pg_temp.cact('irene', 'resolve', 'c2'), pg_temp.cact('irene', 'resolve', 'c1'),
                pg_temp.cact('irene', 'edit', 'c2', 'Otro texto'), pg_temp.cact('irene', 'delete', 'c2'),
                pg_temp.save_x('irene', 'P1', 'borrador', '{"evidencia": "Otra evidencia"}'::jsonb),
                pg_temp.act('irene', 'P1', 'proponer'), pg_temp.act('irene', 'P1', 'eliminar'),
                pg_temp.save_x('irene', 'Pnueva', NULL, '{"practica_key": "evaluacion:autoevaluacion"}'::jsonb)],
  ARRAY['ok', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found', '55000:invalid_transition',
        '55000:invalid_transition', '55000:invalid_transition', 'P0002:not_found'],
  'Marta resolving again is accepted; S8: Irene cannot resolve, cannot edit or delete Marta''s comment, cannot write, propose or delete the draft, cannot start a promesa');
SELECT ok(pg_temp.same('s8'), '... nothing written: the second resolution changed nothing, each refusal wrote nothing');
SELECT is(ARRAY[pg_temp.cw('irene', 'x1', 'P1', NULL, NULL, '   ' || chr(10)),
                pg_temp.cw('irene', 'x2', 'P1', NULL, NULL, repeat('a', 4001)),
                pg_temp.cw('irene', 'x3', 'P1', 'hito', pg_temp.k('nope'), 'Hola'),
                pg_temp.cw('irene', 'x4', NULL, 'hito', pg_temp.hkey('P1'), 'Hola'),
                pg_temp.cw('irene', 'x5', 'P1', 'niveles', pg_temp.hkey('P1'), 'Hola'),
                pg_temp.cw('irene', 'x6', 'P1', 'condicion', pg_temp.hkey('P1'), 'Hola'),
                pg_temp.cw('irene', 'x7', 'P1', 'autor', NULL, 'Hola'),
                pg_temp.cw('irene', 'x8', 'P1', NULL, NULL, 'Hola', 'nope'),
                pg_temp.cw('lucia', 'x9', 'P1', NULL, NULL, 'Hola')],
  ARRAY['22023:body_required', '22023:body_too_long', '22023:invalid_part', '22023:invalid_part', '22023:invalid_part',
        '22023:invalid_part', '22023:invalid_part', '22023:invalid_reply', 'P0002:not_found'],
  'the refusals of a comment: an empty body, more than 4,000 characters, a hito that does not exist, a part on the course''s thread, a key on niveles, a hito''s key as a condición, an unknown part, an answer to no comment of the thread; Lucía cannot comment a draft');
SELECT ok(pg_temp.same('s8'), '... nothing written');
SELECT is(ARRAY[pg_temp.cw('irene', 'c3', 'P1', 'condicion', pg_temp.ckey('P1', 'raul'), repeat('b', 4000)),
                pg_temp.cact('irene', 'edit', 'c3', '  Mejor: dos horas cada mes  ')],
  ARRAY['written', 'ok'], 'Irene writes 4,000 characters on Raúl''s condición, then edits her comment');
SELECT ok(c.body = 'Mejor: dos horas cada mes' AND c.edited_at IS NOT NULL AND c.part = 'condicion'
          AND c.part_key = pg_temp.ckey('P1', 'raul') AND c.deleted_at IS NULL,
  '... on the condición by its stable key; the edit is kept, trimmed')
FROM public.diseno_comment c WHERE c.id = pg_temp.k('c3');
SELECT is(ARRAY[pg_temp.cact('irene', 'delete', 'c3'), pg_temp.cact('irene', 'delete', 'c3'),
                pg_temp.cact('irene', 'edit', 'c3', 'Otra vez'), pg_temp.cact('marta', 'resolve', 'c3')],
  ARRAY['ok', 'ok', '55000:comment_deleted', '55000:comment_deleted'],
  'Irene deletes it (a second time changes nothing); a deleted comment is neither edited nor resolved');
SELECT is(pg_temp.q_all(ARRAY['marta', 'irene', 'bruno'],
            format('SELECT ((SELECT count(*) FROM public.diseno_comment c
                              WHERE c.id = %L AND c.body IS NULL AND c.deleted_at IS NOT NULL) = 1
                            AND (SELECT (x ->> ''deleted'')::boolean AND x -> ''body'' = ''null''::jsonb
                                   FROM jsonb_array_elements(public.diseno_comments(%L, %L) -> ''comments'') AS t(x)
                                  WHERE x ->> ''comment_id'' = %L))::text',
                   pg_temp.k('c3'), pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('c3'))),
  pg_temp.all_as(ARRAY['marta', 'irene', 'bruno'], 'true'),
  'a deleted comment shows no text to anyone, by the reader or by a direct SELECT');
SELECT is(ARRAY[pg_temp.tl('marta', 'P1'), pg_temp.tl('irene', 'P1')],
  ARRAY['true/true|Irene Soto:false:resolved,Marta Ríos:true:open,Irene Soto:false:deleted',
        'true/false|Irene Soto:true:resolved,Marta Ríos:false:open,Irene Soto:true:deleted'],
  'the thread oldest first, with whose each comment is; Marta may resolve, Irene may only write');
SELECT is(ARRAY[pg_temp.cw('bruno', 'b1', NULL, NULL, NULL, 'Propongo revisar juntos el plan del curso'),
                pg_temp.cw('lucia', 'l1', NULL, NULL, NULL, 'Me parece bien')],
  ARRAY['written', 'written'], '«Conversación del curso»: Bruno writes, Lucía (the course''s contraparte) answers');
SELECT is(ARRAY[array_to_string(pg_temp.told('diseno_comentario', 'comment:' || pg_temp.k('b1')), ','),
                array_to_string(pg_temp.told('diseno_comentario', 'comment:' || pg_temp.k('l1')), ',')],
  ARRAY['marta', 'bruno,marta'], '... event 5: Marta for each; Bruno for Lucía''s answer');
SELECT is(pg_temp.threads(ARRAY['marta', 'irene', 'bruno', 'lucia'], NULL) || pg_temp.threads(ARRAY['marta', 'irene', 'bruno', 'lucia'], 'P1'),
  ARRAY['marta:reads', 'irene:reads', 'bruno:reads', 'lucia:reads', 'marta:reads', 'irene:reads', 'bruno:reads', 'lucia:none'],
  'the course''s thread: the person a cargo, the collaborators, the contraparte; the draft''s thread: not the contraparte');

-- ---------------------------------------------------------------------------
-- 4b. Blocker 10: a collaborator who becomes the contraparte (5)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.q('irene', format('SELECT (public.diseno_is_collaborator(%L) AND public.diseno_can_read_promesa(%L)
                                                    AND public.diseno_promesa_view(%L) IS NOT NULL)::text',
                                          pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('P1'))),
                pg_temp.thread('irene', 'P1')],
  ARRAY['true', 'reads'], 'blocker 10: Irene, a collaborator, reads Marta''s draft and its thread');
-- The act runs in its own statement: a check in the same statement would
-- read the stable resolver with the statement's earlier snapshot.
INSERT INTO snap VALUES ('assign_irene', pg_temp.q('ana', format('SELECT public.diseno_contraparte_assign(920101, 2027, %L, %L)::text',
                                                                 pg_temp.uid('marta'), pg_temp.uid('irene'))));
SELECT ok((SELECT v NOT LIKE 'ERR:%' AND v <> '<null>' FROM snap WHERE name = 'assign_irene')
          AND public.diseno_resolve_contraparte(pg_temp.k('d5')) = pg_temp.uid('irene')
          AND (SELECT count(*) = 1 FROM public.diseno_collaborator c
                WHERE c.person_id = pg_temp.uid('irene') AND c.removed_at IS NULL),
  '... Ana assigns Irene as Marta''s contraparte; Irene''s collaborator row stays');
SELECT is(ARRAY[pg_temp.q('irene', format('SELECT (public.diseno_is_collaborator(%L) OR public.diseno_can_read_promesa(%L)
                                                   OR public.diseno_promesa_view(%L) IS NOT NULL
                                                   OR EXISTS (SELECT 1 FROM public.diseno_promesa p WHERE p.id = %L))::text',
                                          pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('P1'), pg_temp.k('P1'))),
                pg_temp.thread('irene', 'P1'), pg_temp.thread('irene', NULL), pg_temp.people('marta'),
                (SELECT count(*)::text FROM public.diseno_legado_readers(pg_temp.k('d5')) lr
                  WHERE lr.person_id = pg_temp.uid('irene')),
                pg_temp.chk(1, 'collaborator', 'irene', pg_temp.k('d5')::text, 't201-irene-cp:')],
  ARRAY['false', 'none', 'reads', 'Marta Ríos|Irene Soto|Bruno Lagos:docente|true|false', '1',
        'collaborator=lost:collaborator'],
  '... while she is the contraparte she is not a collaborator: she reads neither the draft nor its thread, only the contraparte''s course thread; diseno_people shows her as contraparte only; event 3 lists her once; a collaborator notice is not hers');
INSERT INTO snap VALUES ('end_irene', pg_temp.q('ana', format('SELECT COALESCE(public.diseno_contraparte_assign(920101, 2027, %L, NULL)::text, ''ended'')',
                                                               pg_temp.uid('marta'))));
SELECT ok((SELECT v = 'ended' FROM snap WHERE name = 'end_irene')
          AND public.diseno_resolve_contraparte(pg_temp.k('d5')) = pg_temp.uid('lucia'),
  '... Ana ends the assignment: Lucía resolves again');
SELECT is(ARRAY[pg_temp.q('irene', format('SELECT (public.diseno_is_collaborator(%L) AND public.diseno_can_read_promesa(%L)
                                                    AND public.diseno_promesa_view(%L) IS NOT NULL)::text',
                                          pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('P1'))),
                pg_temp.thread('irene', 'P1'), pg_temp.people('marta'),
                pg_temp.chk(2, 'collaborator', 'irene', pg_temp.k('d5')::text, 't201-irene-cp:')],
  ARRAY['true', 'reads', 'Marta Ríos|Lucía Mena|Bruno Lagos:docente,Irene Soto:docente|true|false',
        'collaborator=send'],
  '... and Irene is a collaborator again: she reads the draft and its thread and is listed among the collaborators');

-- ---------------------------------------------------------------------------
-- 5. S9; the hook; the contrapartes; the counts (16)
-- ---------------------------------------------------------------------------
INSERT INTO k SELECT 'rowBruno1', c.id FROM public.diseno_collaborator c WHERE c.person_id = pg_temp.uid('bruno');
INSERT INTO k SELECT 'rowIrene', c.id FROM public.diseno_collaborator c WHERE c.person_id = pg_temp.uid('irene');
SELECT is(pg_temp.rm('marta', 'bruno'), 'removal=removed', 'S9: Marta removes Bruno («Quitar»)');
SELECT ok(c.removed_at IS NOT NULL AND c.removal = 'removed' AND c.removed_by = pg_temp.uid('marta')
          AND c.removed_by_name = 'Marta Ríos' AND c.active_mark IS NULL
          AND (SELECT count(*) = 1 FROM public.diseno_collaborator x WHERE x.person_id = pg_temp.uid('bruno')),
  '... his row is ended, not removed')
FROM public.diseno_collaborator c WHERE c.id = pg_temp.k('rowBruno1');
SELECT ok(pg_temp.told('diseno_colaborador', 'collabend:' || pg_temp.k('rowBruno1')) = ARRAY['bruno']
          AND n.channel = 'notice_email' AND n.entitlement = 'former_collaborator'
          AND n.entitlement_ref = pg_temp.k('rowBruno1')::text
          AND n.payload ->> 'change' = 'removed' AND n.payload ->> 'path' = '/diseno'
          AND pg_temp.keys(n.payload) = ARRAY['actor_name', 'change', 'path', 'school_name', 'subject_kind', 'subject_label']
          AND public.diseno_notice_check(n.id) = 'send',
  '... event 4 (collabend:<row id>) to Bruno, notice and email, entitlement former_collaborator: entitled although his access ended')
FROM public.diseno_notice n
WHERE n.id = (pg_temp.nrow('diseno_colaborador', 'bruno', 'collabend:' || pg_temp.k('rowBruno1'))).id;
SELECT is(pg_temp.q('bruno', format('SELECT (public.diseno_can_read_legado(%L) OR public.diseno_can_read_promesa(%L)
                                             OR public.diseno_is_collaborator(%L) OR public.diseno_promesa_view(%L) IS NOT NULL
                                             OR EXISTS (SELECT 1 FROM public.diseno_promesa p WHERE p.diseno_id = %L))::text',
                                    pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('d5'))),
  'false', 'S9: Bruno no longer opens the legado or the drafts, by any address');
SELECT is(pg_temp.threads(ARRAY['bruno'], NULL) || pg_temp.threads(ARRAY['bruno'], 'P1')
          || pg_temp.q('bruno', format('SELECT COALESCE(public.diseno_comment_counts(%L)::text, ''none'')', pg_temp.k('d5'))),
  ARRAY['bruno:none', 'bruno:none', 'none'], '... and reads no comment');
SELECT pg_temp.snap('s9');
SELECT is(ARRAY[pg_temp.cw('bruno', 'x10', NULL, NULL, NULL, 'Hola'), pg_temp.cw('bruno', 'x11', 'P1', NULL, NULL, 'Hola'),
                pg_temp.cact('bruno', 'edit', 'b1', 'Otro texto'), pg_temp.cact('bruno', 'delete', 'b1'),
                pg_temp.rm('bruno', 'bruno')],
  ARRAY['P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found'],
  '... cannot write, edit or delete, or leave again');
SELECT ok(pg_temp.same('s9')
          AND (SELECT c.author_id = pg_temp.uid('bruno') AND c.author_name = 'Bruno Lagos'
                      AND c.body = 'Propongo revisar juntos el plan del curso'
                 FROM public.diseno_comment c WHERE c.id = pg_temp.k('b1'))
          AND pg_temp.q('marta', format('SELECT x ->> ''author_name'' FROM jsonb_array_elements(public.diseno_comments(%L, NULL) -> ''comments'') AS t(x)
                                          WHERE x ->> ''comment_id'' = %L', pg_temp.k('d5'), pg_temp.k('b1'))) = 'Bruno Lagos',
  '... nothing written; his comment stays, with his name');
SELECT is(pg_temp.act('marta', 'P1', 'proponer'), 'state=propuesta', 'Marta proposes P1 (event 6)');
SELECT is(ARRAY(SELECT i.p || ':' || n.channel || ':' || n.entitlement
                  FROM public.diseno_notice n JOIN ids i ON i.id = n.recipient_id
                 WHERE n.event_type = 'diseno_promesa_propuesta' AND n.occurrence = 'propose:' || pg_temp.k('P1') || ':1'
                 ORDER BY i.p),
  ARRAY['irene:notice:collaborator', 'lucia:notice_email:promesa_contraparte'],
  'the hook: the active collaborator Irene is told (notice, collaborator), as well as the contraparte; Bruno, removed, gets nothing');
SELECT ok(n.entitlement_ref = pg_temp.k('d5')::text AND n.payload ->> 'to' = 'collaborator'
          AND public.diseno_notice_check(n.id) = 'send',
  '... with the diseño as reference and the payload the promesa gives the hook')
FROM public.diseno_notice n
WHERE n.id = (pg_temp.nrow('diseno_promesa_propuesta', 'irene', 'propose:' || pg_temp.k('P1') || ':1')).id;
SELECT is(ARRAY[pg_temp.thread('lucia', 'P1'), pg_temp.cw('lucia', 'l2', 'P1', 'niveles', NULL, '¿Es alcanzable el nivel 3?')],
  ARRAY['reads', 'written'], 'from «Propuesta» on Lucía, contraparte of P1, reads the promesa''s thread and writes in it');
SELECT is(pg_temp.told('diseno_comentario', 'comment:' || pg_temp.k('l2')), ARRAY['irene', 'marta'],
  '... Marta (a cargo) and Irene (an earlier author) are told');
SELECT is(ARRAY[pg_temp.q('raul', format('SELECT public.diseno_can_read_promesa(%L)::text', pg_temp.k('P1'))),
                pg_temp.thread('raul', 'P1'), pg_temp.thread('raul', NULL),
                pg_temp.cw('raul', 'x12', 'P1', NULL, NULL, 'Hola')],
  ARRAY['true', 'none', 'none', 'P0002:not_found'],
  'Raúl, a provider, reads the promesa but no comment, and writes none');
-- P2 is put in «Propuesta» with Pablo as its stored contraparte (as the owner).
UPDATE public.diseno_promesa p
   SET state = 'propuesta', proposal_round = 1, proposed_at = now(),
       contraparte_id = pg_temp.uid('pablo'), contraparte_name = 'Pablo Rey'
 WHERE p.id = pg_temp.k('P2');
SELECT is(ARRAY[pg_temp.cw('marta', 'm2', 'P2', NULL, NULL, 'Pablo, ¿lo revisas?'),
                pg_temp.cw('pablo', 'pb', 'P2', 'fecha_evidencia', NULL, 'La fecha me parece bien'),
                pg_temp.cw('pablo', 'x13', 'P1', NULL, NULL, 'Hola'), pg_temp.cw('pablo', 'x14', NULL, NULL, NULL, 'Hola'),
                pg_temp.cw('lucia', 'x15', 'P2', NULL, NULL, 'Hola')],
  ARRAY['written', 'written', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found'],
  'Pablo, contraparte of P2 only, writes on P2 and on nothing else; Lucía cannot write on P2');
SELECT is(pg_temp.threads(ARRAY['pablo'], 'P2') || pg_temp.threads(ARRAY['pablo'], 'P1') || pg_temp.threads(ARRAY['pablo'], NULL)
          || pg_temp.threads(ARRAY['lucia'], 'P2'),
  ARRAY['pablo:reads', 'pablo:none', 'pablo:none', 'lucia:none'],
  'a contraparte of ONE promesa reads no comment of ANOTHER promesa of the same diseño, nor the course''s thread');
SELECT is(ARRAY[pg_temp.counts('marta'), pg_temp.counts('lucia'), pg_temp.counts('pablo'), pg_temp.counts('carla'),
                pg_temp.counts('ana')],
  ARRAY['2;P1=2,P2=2', '2;P1=2', '-;P2=2', '<null>', '<null>'],
  'the open comments per thread (resolved and deleted ones left out), for the readers of each thread only');

-- ---------------------------------------------------------------------------
-- 6. S10, S19b: nobody else reads or writes a comment (3)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.outsiders('P1', ARRAY['carla', 'ana', 'sofia', 'nora', 'raul']), '{}'::text[],
  'S10, S19b: Carla (audience), Ana (equipo directivo), Sofía (consultora), Nora (FNE admin) and Raúl (provider) read no comment and write none in any open state, although they read the promesa once «Prometida»; nothing written');
SELECT pg_temp.snap('s19');
SELECT is(ARRAY[pg_temp.add('sofia', ARRAY['carla']), pg_temp.add('ana', ARRAY['carla']), pg_temp.add('nora', ARRAY['carla']),
                pg_temp.rm('sofia', 'irene'), pg_temp.rm('ana', 'irene'), pg_temp.rm('nora', 'irene'),
                pg_temp.rm('lucia', 'irene'),
                pg_temp.cact('sofia', 'resolve', 'c2'), pg_temp.cact('ana', 'resolve', 'c2'),
                pg_temp.cact('nora', 'resolve', 'c2'), pg_temp.cact('nora', 'delete', 'c2'),
                pg_temp.cact('ana', 'edit', 'c2', 'x'), pg_temp.cact('lucia', 'resolve', 'l2')],
  ARRAY['P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found',
        'P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found',
        'P0002:not_found', 'P0002:not_found', 'P0002:not_found'],
  'S19b: Sofía, Ana and Nora change no collaborator and no comment; Lucía neither removes nor resolves');
SELECT ok(pg_temp.same('s19')
          AND pg_temp.q_all(ARRAY['carla', 'raul', 'hugo', 'ana', 'lucia'], 'SELECT count(*)::text FROM public.diseno_collaborator')
              = ARRAY['carla:0', 'raul:0', 'hugo:0', 'ana:2', 'lucia:2'],
  '... nothing written; the collaborator rows are read by the legado readers only');

-- ---------------------------------------------------------------------------
-- 7. Bruno added again; «Salir de este curso» (4)
-- ---------------------------------------------------------------------------
SELECT is(pg_temp.add('marta', ARRAY['bruno', 'irene']), 'added=bruno;skipped=irene', 'Marta adds Bruno again');
INSERT INTO k SELECT 'rowBruno2', c.id FROM public.diseno_collaborator c
 WHERE c.person_id = pg_temp.uid('bruno') AND c.removed_at IS NULL;
SELECT ok(pg_temp.k('rowBruno2') IS DISTINCT FROM pg_temp.k('rowBruno1')
          AND (SELECT count(*) = 2 FROM public.diseno_collaborator c WHERE c.person_id = pg_temp.uid('bruno'))
          AND (SELECT c.removal = 'removed' AND c.removed_at IS NOT NULL FROM public.diseno_collaborator c
                WHERE c.id = pg_temp.k('rowBruno1'))
          AND pg_temp.told('diseno_colaborador', 'collab:' || pg_temp.k('rowBruno2')) = ARRAY['bruno']
          AND pg_temp.thread('bruno', NULL) = 'reads',
  '... he gets a new row and a new event 4; the old row stays as it was; he reads again');
INSERT INTO snap SELECT 'leave_notices', count(*)::text FROM public.diseno_notice;
SELECT is(pg_temp.rm('irene', 'irene'), 'removal=left', '«Salir de este curso»: Irene leaves');
SELECT ok(c.removal = 'left' AND c.removed_by = pg_temp.uid('irene') AND c.removed_by_name = 'Irene Soto'
          AND c.removed_at IS NOT NULL AND c.active_mark IS NULL
          AND (SELECT count(*)::text FROM public.diseno_notice) = (SELECT v FROM snap WHERE name = 'leave_notices')
          AND pg_temp.q('irene', format('SELECT (public.diseno_can_read_legado(%L) OR public.diseno_can_read_promesa(%L)
                                                 OR public.diseno_is_collaborator(%L))::text',
                                        pg_temp.k('d5'), pg_temp.k('P1'), pg_temp.k('d5'))) = 'false'
          AND pg_temp.threads(ARRAY['irene'], NULL) || pg_temp.threads(ARRAY['irene'], 'P1') = ARRAY['irene:none', 'irene:none']
          AND (SELECT x.author_name = 'Irene Soto' AND x.body IS NOT NULL FROM public.diseno_comment x WHERE x.id = pg_temp.k('c1'))
          AND pg_temp.rm('irene', 'irene') = 'P0002:not_found' AND pg_temp.rm('marta', 'irene') = 'P0002:not_found'
          AND pg_temp.rm('marta', 'carla') = 'P0002:not_found',
  '... her row ends as «left»; nobody is told (no event 4); she reads nothing more; her comments stay; she cannot leave twice, nor be removed')
FROM public.diseno_collaborator c WHERE c.id = pg_temp.k('rowIrene');

-- ---------------------------------------------------------------------------
-- 7b. A collaborator row gives while its person keeps the school tie (7)
-- ---------------------------------------------------------------------------
-- Marta starts a third draft, P3, so a draft is there to be read. Bruno is
-- an active collaborator again (rowBruno2); Irene left.
INSERT INTO snap VALUES ('saveP3', pg_temp.save_x('marta', 'P3', NULL,
                                                  pg_temp.full_fields('evaluacion:autoevaluacion', '[]'::jsonb)));
-- One person's view of the 5° A: 'collaborator/legado/P3/P1/view P3/rows of
-- promesas/collaborator rows' (each true or false), read as that person.
CREATE OR REPLACE FUNCTION pg_temp.view5(who text) RETURNS text AS $$
  SELECT pg_temp.q(who, format(
    'SELECT concat_ws(''/'', public.diseno_is_collaborator(%1$L)::text, public.diseno_can_read_legado(%1$L)::text,
                      public.diseno_can_read_promesa(%2$L)::text, public.diseno_can_read_promesa(%3$L)::text,
                      (public.diseno_promesa_view(%2$L) IS NOT NULL)::text,
                      (EXISTS (SELECT 1 FROM public.diseno_promesa p WHERE p.diseno_id = %1$L))::text,
                      (EXISTS (SELECT 1 FROM public.diseno_collaborator c WHERE c.diseno_id = %1$L))::text)',
    pg_temp.k('d5'), pg_temp.k('P3'), pg_temp.k('P1')));
$$ LANGUAGE sql;
-- How many «Donde colaboro» cards a person's home has.
CREATE OR REPLACE FUNCTION pg_temp.donde(who text) RETURNS text AS $$
  SELECT pg_temp.q(who, 'SELECT jsonb_array_length(public.diseno_home_more() -> ''donde_colaboro'')::text');
$$ LANGUAGE sql;
-- Read as the owner: whether Bruno is among the readers told of a new
-- legado version, and how many collaborators the home card of the 5° A counts.
CREATE OR REPLACE FUNCTION pg_temp.bruno_listed() RETURNS text AS $$
  SELECT (SELECT count(*) FROM public.diseno_legado_readers(pg_temp.k('d5')) lr
           WHERE lr.person_id = pg_temp.uid('bruno'))::text
         || '/' || (public.diseno_home_card_extra(pg_temp.k('d5')) ->> 'colaboradores_count');
$$ LANGUAGE sql;
SELECT is(ARRAY[(SELECT v FROM snap WHERE name = 'saveP3'), pg_temp.view5('bruno'), pg_temp.thread('bruno', NULL),
                pg_temp.people('marta'), pg_temp.donde('bruno'), pg_temp.bruno_listed()],
  ARRAY['saved', 'true/true/true/true/true/true/true', 'reads',
        'Marta Ríos|Lucía Mena|Bruno Lagos:docente|true|false', '1', '1/1'],
  '7b: Bruno, an active collaborator with his role at school A, reads the legado, the draft P3 and P1, the course''s thread; he is listed, told of the legado and has his «Donde colaboro» card');
-- His role at school A ends (his only tie).
UPDATE public.user_roles SET is_active = false WHERE user_id = pg_temp.uid('bruno') AND school_id = 920101;
SELECT is(ARRAY[pg_temp.view5('bruno'), pg_temp.thread('bruno', NULL), pg_temp.thread('bruno', 'P1'),
                pg_temp.people('marta'), pg_temp.people('bruno'), pg_temp.donde('bruno'), pg_temp.bruno_listed(),
                pg_temp.cw('bruno', 'x20', NULL, NULL, NULL, 'Hola')],
  ARRAY['false/false/false/false/false/false/false', 'none', 'none', 'Marta Ríos|Lucía Mena|true|false', '<null>', '0',
        '0/0', 'P0002:not_found'],
  '... his role at the school ends: at once he reads no legado, no draft, no promesa, no comment, writes none, is not listed as a collaborator, is not told of the legado and has no «Donde colaboro»; his row is still active');
-- The tie returns: his role at school A is active again.
UPDATE public.user_roles SET is_active = true
 WHERE user_id = pg_temp.uid('bruno') AND school_id = 920101 AND role_type = 'docente';
SELECT is(ARRAY[pg_temp.view5('bruno'), pg_temp.thread('bruno', NULL), pg_temp.people('marta'), pg_temp.donde('bruno'),
                pg_temp.bruno_listed(), pg_temp.chk(1, 'collaborator', 'bruno', pg_temp.k('d5')::text, 't201-stale:'),
                pg_temp.q('irene', format('SELECT (public.diseno_is_collaborator(%L) OR public.diseno_can_read_promesa(%L))::text',
                                          pg_temp.k('d5'), pg_temp.k('P3')))],
  ARRAY['true/true/true/true/true/true/true', 'reads', 'Marta Ríos|Lucía Mena|Bruno Lagos:docente|true|false', '1',
        '1/1', 'collaborator=send', 'false'],
  '... once his tie to the school is back, his row (still active) gives everything again; Irene, whose row ended, gets nothing back although her role is active');
-- The community scope decides who may be ADDED, never what a row already
-- gives: Bruno moves to community C2, where Marta is not.
UPDATE public.diseno_setting SET value = '"community"'::jsonb WHERE key = 'collaborator_scope';
UPDATE public.user_roles SET community_id = '20100000-0000-4000-8000-0000000000c2'
 WHERE user_id = pg_temp.uid('bruno') AND school_id = 920101 AND role_type = 'docente';
SELECT pg_temp.snap('s7b');
SELECT is(ARRAY[pg_temp.view5('bruno'), pg_temp.thread('bruno', NULL), pg_temp.people('marta'), pg_temp.donde('bruno'),
                pg_temp.bruno_listed(), pg_temp.add('marta', ARRAY['bruno']), pg_temp.add('marta', ARRAY['diego']),
                pg_temp.same('s7b')::text],
  ARRAY['true/true/true/true/true/true/true', 'reads', 'Marta Ríos|Lucía Mena|Bruno Lagos:docente|true|false', '1',
        '1/1', '22023:person_not_eligible', '22023:person_not_eligible', 'true'],
  '... under the community scope, Bruno, now in a community Marta is not in, still reads the legado, the drafts and the comments and is still listed; but neither he nor Diego of that community may be added anew, and nothing is written');
-- Bruno back in C1; Marta is replaced as the person a cargo by Diego, of C2
-- (as the owner).
UPDATE public.user_roles SET community_id = '20100000-0000-4000-8000-0000000000c1'
 WHERE user_id = pg_temp.uid('bruno') AND school_id = 920101 AND role_type = 'docente';
UPDATE public.diseno_assignment SET is_active = false, ended_at = now(), end_reason = 'replaced'
 WHERE course_year_id = '20100000-0000-4000-8000-0000000275a0' AND is_active;
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
VALUES ('20100000-0000-4000-8000-0000000270a0', 920101, 2027, '20100000-0000-4000-8000-0000000275a0', NULL,
        pg_temp.uid('diego'), pg_temp.uid('diego'), 'Diego Lara');
SELECT is(ARRAY[pg_temp.view5('bruno'), pg_temp.thread('bruno', NULL), pg_temp.donde('bruno'), pg_temp.bruno_listed(),
                pg_temp.add('diego', ARRAY['carla'])],
  ARRAY['true/true/true/true/true/true/true', 'reads', '1', '1/1', '22023:person_not_eligible'],
  '... with Diego, of another community, now a cargo, Bruno''s row still gives everything and he is still listed; Diego may not add Carla, who shares no community with him');
-- Nobody a cargo (as the owner).
UPDATE public.diseno_assignment SET is_active = false, ended_at = now(), end_reason = 'replaced'
 WHERE course_year_id = '20100000-0000-4000-8000-0000000275a0' AND is_active;
SELECT is(ARRAY[pg_temp.view5('bruno'), pg_temp.thread('bruno', NULL), pg_temp.donde('bruno'), pg_temp.bruno_listed()],
  ARRAY['true/true/true/true/true/true/true', 'reads', '1', '1/1'],
  '... with nobody a cargo, Bruno''s row still gives the legado, the drafts and the comments, and he is still listed');
-- Marta is the person a cargo again; the scope is the school again.
INSERT INTO public.diseno_assignment
  (school_year_id, school_id, year, course_year_id, area, person_id, person_key, person_name)
VALUES ('20100000-0000-4000-8000-0000000270a0', 920101, 2027, '20100000-0000-4000-8000-0000000275a0', NULL,
        pg_temp.uid('marta'), pg_temp.uid('marta'), 'Marta Ríos');
UPDATE public.diseno_setting SET value = '"school"'::jsonb WHERE key = 'collaborator_scope';
-- School A switched off for a moment: the row gives nothing.
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 920101;
SELECT is(ARRAY[pg_temp.view5('bruno'), pg_temp.donde('bruno'), pg_temp.bruno_listed()],
  ARRAY['false/false/false/false/false/false/false', '0', '0/0'],
  '... with school A switched off his row gives nothing: no legado, no promesa, no row, no «Donde colaboro», not told, not counted');
UPDATE public.diseno_school_switch SET enabled = true WHERE school_id = 920101;

-- ---------------------------------------------------------------------------
-- 8. diseno_notice_check: the three new entitlements; the earlier ones (2)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY[pg_temp.ck_row('diseno_colaborador', 'bruno', 'collab:' || pg_temp.k('rowBruno2')),
                pg_temp.ck_row('diseno_colaborador', 'bruno', 'collab:' || pg_temp.k('rowBruno1')),
                pg_temp.ck_row('diseno_colaborador', 'irene', 'collab:' || pg_temp.k('rowIrene')),
                pg_temp.ck_row('diseno_colaborador', 'bruno', 'collabend:' || pg_temp.k('rowBruno1')),
                pg_temp.ck_row('diseno_comentario', 'bruno', 'comment:' || pg_temp.k('l1')),
                pg_temp.ck_row('diseno_comentario', 'irene', 'comment:' || pg_temp.k('c2')),
                pg_temp.ck_row('diseno_promesa_propuesta', 'irene', 'propose:' || pg_temp.k('P1') || ':1')],
  ARRAY['send', 'lost:collaborator', 'lost:collaborator', 'send', 'send', 'lost:comment_thread', 'lost:collaborator'],
  'collaborator: Bruno''s new row sends, his old one and Irene''s (left) are lost; former_collaborator: Bruno''s removal sends; comment_thread: Bruno (a reader again) sends, Irene (left) is lost');
SELECT is(ARRAY[pg_temp.chk(1, 'school_directivo', 'ana', '920101'),
                pg_temp.chk(2, 'informe_person', 'marta', gen_random_uuid()::text),
                pg_temp.chk(3, 'fne_loader', 'sofia', '920101'),
                pg_temp.chk(4, 'a_cargo', 'marta', pg_temp.k('d5')::text),
                pg_temp.chk(5, 'legado_reader', 'ana', pg_temp.k('d5')::text),
                pg_temp.chk(6, 'contraparte_assignment', 'marta', gen_random_uuid()::text, 'cp:'),
                pg_temp.chk(7, 'directivo_waiting', 'ana', pg_temp.k('d5')::text),
                pg_temp.chk(8, 'promesa_contraparte', 'lucia', pg_temp.k('P1')::text),
                pg_temp.chk(9, 'provider', 'raul', pg_temp.cid('P1', 'raul')::text),
                pg_temp.chk(10, 'realizador', 'marta', pg_temp.k('P1')::text),
                pg_temp.chk(11, 'audience', 'lucia', pg_temp.k('P1')::text),
                pg_temp.chk(12, 'reminder', 'raul', 'x'),
                pg_temp.chk(13, 'inventada', 'ana', 'x'),
                pg_temp.chk(14, 'legado_reader', 'bruno', pg_temp.k('d5')::text),
                pg_temp.chk(15, 'legado_reader', 'irene', pg_temp.k('d5')::text)],
  ARRAY['school_directivo=send', 'informe_person=lost:informe_person', 'fne_loader=send', 'a_cargo=send',
        'legado_reader=send', 'contraparte_assignment=lost:contraparte_assignment',
        'directivo_waiting=lost:directivo_waiting', 'promesa_contraparte=send', 'provider=send', 'realizador=send',
        'audience=send', 'reminder=lost:reminder', 'inventada=lost:unknown_kind', 'legado_reader=send',
        'legado_reader=lost:legado_reader'],
  'every earlier entitlement answers as before (one case each); a collaborator is a legado reader, a person who left is not');

-- ---------------------------------------------------------------------------
-- 8b. Fourth mend of the third reading: one reminder per person and Chile
--     day (5)
-- ---------------------------------------------------------------------------
-- A daily reminder row written as the sweep writes it (event 11, one item:
-- P1, still waiting for Raúl's condición and for Lucía's acceptance), leased
-- and with its text frozen as the dispatcher leaves it before the bell. Its
-- name goes into k.
CREATE OR REPLACE FUNCTION pg_temp.rem(nm text, who text, occ text, waits text) RETURNS text AS $$
DECLARE
  v uuid;
BEGIN
  v := public.diseno_notice_enqueue(
         920101, 11::smallint, 'diseno_recordatorios', occ, pg_temp.uid(who), 'notice_email', 'reminder', substr(occ, 5),
         jsonb_build_object('count', 1, 'path', '/diseno', 'items', jsonb_build_array(jsonb_build_object(
           'subject_label', '5 BASICO A', 'realizador_name', 'Marta Ríos', 'as', waits, 'days', 5,
           'path', '/diseno/promesas/' || pg_temp.k('P1')))),
         false);
  INSERT INTO public.diseno_reminder_item
    (item_key, recipient_id, notice_id, school_id, promesa_id, reminder_no, proposal_round, waits_as)
  SELECT 't201r:' || nm, pg_temp.uid(who), v, 920101, p.id, 11, p.proposal_round, waits
    FROM public.diseno_promesa p WHERE p.id = pg_temp.k('P1');
  UPDATE public.diseno_notice n
     SET lease_owner = 't201', lease_until = now() + interval '300 seconds',
         title = 'Recordatorio', idempotency_key = 't201-' || v::text
   WHERE n.id = v;
  INSERT INTO k VALUES (nm, v);
  RETURN nm;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.msg() RETURNS jsonb AS $$
  SELECT '{"from": "avisos@example.test", "to": "persona@example.test", "subject": "Recordatorio", "html": "<p>Hola</p>"}'::jsonb;
$$ LANGUAGE sql;
-- The name (in k) of the reminder row that owns a person's Chile day today.
CREATE OR REPLACE FUNCTION pg_temp.day_owner(who text) RETURNS text AS $$
  SELECT COALESCE((SELECT COALESCE(kk.name, '?')
                     FROM public.diseno_reminder_day rd LEFT JOIN k kk ON kk.id = rd.notice_id
                    WHERE rd.recipient_id = pg_temp.uid(who)
                      AND rd.chile_day = (now() AT TIME ZONE 'America/Santiago')::date), '<none>');
$$ LANGUAGE sql;
INSERT INTO snap VALUES ('remA', pg_temp.rem('rA', 'raul', 'day:2027-03-01', 'provider'));
INSERT INTO snap VALUES ('bellA', public.diseno_notice_bell_begin(pg_temp.k('rA'), 't201', 'ok'));
INSERT INTO snap VALUES ('remL', pg_temp.rem('rL', 'lucia', 'day:2027-03-01', 'contraparte'));
INSERT INTO snap VALUES ('chkL', public.diseno_notice_check(pg_temp.k('rL')));
SELECT is(ARRAY[(SELECT v FROM snap WHERE name = 'bellA'), (SELECT v FROM snap WHERE name = 'chkL'),
                pg_temp.day_owner('raul'), pg_temp.day_owner('lucia')],
  ARRAY['send', 'send', 'rA', 'rL'],
  'fourth mend: the first reminder row of a person let through on a Chile day takes the day (Raúl''s, at its bell; Lucía''s, at its check)');
-- Before Raúl's bell is recorded, a newer reminder row of his is written.
INSERT INTO snap VALUES ('remB', pg_temp.rem('rB', 'raul', 'day:2027-03-02', 'provider'));
SELECT is(ARRAY[public.diseno_notice_check(pg_temp.k('rB')), public.diseno_notice_check(pg_temp.k('rA'))],
  ARRAY['lost:reminder', 'send'],
  '... a second reminder row of Raúl on the same day, although newer, is refused; the row that took the day keeps it');
INSERT INTO snap VALUES ('bellB', public.diseno_notice_bell_begin(pg_temp.k('rB'), 't201', 'ok'));
INSERT INTO snap VALUES ('mailB', public.diseno_notice_email_begin(pg_temp.k('rB'), 't201', 'ok', pg_temp.msg()) ->> 'verdict');
SELECT is(ARRAY[(SELECT v FROM snap WHERE name = 'bellB'), (SELECT v FROM snap WHERE name = 'mailB'),
                (SELECT concat_ws('/', n.bell_status || ':' || n.bell_code, n.email_status || ':' || n.email_code,
                                  n.email_attempts::text)
                   FROM public.diseno_notice n WHERE n.id = pg_temp.k('rB'))],
  ARRAY['final', 'final', 'dropped:reminder/dropped:reminder/0'],
  '... at dispatch its bell and its email are both dropped (lost:reminder): no second reminder bell that day');
INSERT INTO snap VALUES ('mailA', public.diseno_notice_email_begin(pg_temp.k('rA'), 't201', 'ok', pg_temp.msg()) ->> 'verdict');
SELECT is(ARRAY[(SELECT v FROM snap WHERE name = 'mailA'),
                (SELECT n.email_status || '/' || n.email_attempts FROM public.diseno_notice n WHERE n.id = pg_temp.k('rA'))],
  ARRAY['send', 'sealed/1'],
  '... and the email of the row that owns the day still leaves: one reminder bell and one reminder email that day, of the same row');
-- The next Chile day comes: the day taken and the email that left move back
-- one day.
UPDATE public.diseno_reminder_day rd SET chile_day = rd.chile_day - 1 WHERE rd.recipient_id = pg_temp.uid('raul');
UPDATE public.diseno_notice n SET email_attempted_at = n.email_attempted_at - interval '1 day' WHERE n.id = pg_temp.k('rA');
INSERT INTO snap VALUES ('remC', pg_temp.rem('rC', 'raul', 'day:2027-03-03', 'provider'));
INSERT INTO snap VALUES ('chkC', public.diseno_notice_check(pg_temp.k('rC')));
SELECT is(ARRAY[(SELECT v FROM snap WHERE name = 'chkC'), pg_temp.day_owner('raul'),
                (SELECT count(*)::text FROM public.diseno_reminder_day rd WHERE rd.recipient_id = pg_temp.uid('raul'))],
  ARRAY['send', 'rC', '2'],
  '... the next Chile day a new reminder row of Raúl may be sent: it takes that day');

-- ---------------------------------------------------------------------------
-- 9. The readers of the legado; school A switched off (5)
-- ---------------------------------------------------------------------------
SELECT is(ARRAY(SELECT i.p || ':' || lr.entitlement
                  FROM public.diseno_legado_readers(pg_temp.k('d5')) lr JOIN ids i ON i.id = lr.person_id
                 ORDER BY i.p, lr.entitlement),
  ARRAY['ana:legado_reader', 'bruno:legado_reader', 'lucia:legado_reader', 'marta:a_cargo', 'nora:legado_reader',
        'pablo:legado_reader', 'sofia:legado_reader'],
  'diseno_legado_readers (event 3): the person a cargo, the overseers, the contraparte and now the active collaborator Bruno, each once; not Irene, who left');
-- Blocker 7: a contraparte stored on an open promesa who is not the one
-- resolved now (here Carla on P2, as the owner) reads the legado and is told
-- of a new version.
UPDATE public.diseno_promesa p SET contraparte_id = pg_temp.uid('carla'), contraparte_name = 'Carla Núñez'
 WHERE p.id = pg_temp.k('P2');
SELECT is(ARRAY[pg_temp.q('carla', format('SELECT public.diseno_can_read_legado(%L)::text', pg_temp.k('d5'))),
                array_to_string(ARRAY(SELECT i.p || ':' || lr.entitlement
                                        FROM public.diseno_legado_readers(pg_temp.k('d5')) lr JOIN ids i ON i.id = lr.person_id
                                       WHERE i.p IN ('carla', 'lucia') ORDER BY i.p), ',')],
  ARRAY['true', 'carla:legado_reader,lucia:legado_reader'],
  'blocker 7: Carla, contraparte stored on the open P2 though not the one resolved, reads the legado and diseno_legado_readers lists her once');
UPDATE public.diseno_promesa p SET contraparte_id = pg_temp.uid('pablo'), contraparte_name = 'Pablo Rey'
 WHERE p.id = pg_temp.k('P2');
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 920101;
SELECT pg_temp.snap('off');
SELECT is(ARRAY[pg_temp.add('marta', ARRAY['carla']), pg_temp.rm('marta', 'bruno'), pg_temp.rm('bruno', 'bruno'),
                pg_temp.cw('marta', 'x16', NULL, NULL, NULL, 'Hola'), pg_temp.cw('bruno', 'x17', 'P1', NULL, NULL, 'Hola'),
                pg_temp.cact('marta', 'edit', 'c2', 'Otro'), pg_temp.cact('marta', 'delete', 'c2'),
                pg_temp.cact('marta', 'resolve', 'l1')],
  ARRAY['P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found', 'P0002:not_found',
        'P0002:not_found', 'P0002:not_found', 'P0002:not_found'],
  'school A off: every act refuses as "not yours"');
SELECT is(pg_temp.q_all(ARRAY['marta', 'bruno', 'lucia', 'ana'], format(
            'SELECT concat_ws(''|'', public.diseno_people(%1$L)::text, public.diseno_comments(%1$L, NULL)::text,
                              public.diseno_comments(%1$L, %2$L)::text, public.diseno_comment_counts(%1$L)::text,
                              public.diseno_collaborator_candidates(%1$L, ''ar'')::text,
                              public.diseno_is_collaborator(%1$L)::text, public.diseno_can_read_comments(%1$L, NULL)::text,
                              (SELECT count(*) FROM public.diseno_comment)::text,
                              (SELECT count(*) FROM public.diseno_collaborator)::text)', pg_temp.k('d5'), pg_temp.k('P1'))),
  pg_temp.all_as(ARRAY['marta', 'bruno', 'lucia', 'ana'], 'false|false|0|0'),
  '... every reader answers nothing and no row is readable');
SELECT ok(pg_temp.same('off')
          AND pg_temp.ck_row('diseno_colaborador', 'bruno', 'collab:' || pg_temp.k('rowBruno2')) = 'defer:off'
          AND pg_temp.ck_row('diseno_comentario', 'bruno', 'comment:' || pg_temp.k('l1')) = 'defer:off',
  '... nothing written; an unsent notice waits');

-- ---------------------------------------------------------------------------
-- 10. Deletions that work today keep working (12)
-- ---------------------------------------------------------------------------
UPDATE public.diseno_school_switch SET enabled = true WHERE school_id = 920101;
SELECT is(pg_temp.add('marta', ARRAY['elena']), 'added=elena;skipped=', 'Marta adds Elena (school scope)');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('bruno')),
  'deleting Bruno''s profile (an author and a collaborator) succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_collaborator c WHERE c.person_name = 'Bruno Lagos')
          AND (SELECT c.author_id IS NULL AND c.author_name = 'Bruno Lagos' AND c.body IS NOT NULL
                 FROM public.diseno_comment c WHERE c.id = pg_temp.k('b1')),
  '... his access rows went with him; his comment stays with his name');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('irene')),
  'deleting Irene''s profile (an author who left) succeeds');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('marta')),
  'deleting Marta''s profile (the person a cargo, who added, removed, wrote and resolved) succeeds');
SELECT ok((SELECT c.author_id IS NULL AND c.author_name = 'Irene Soto' AND c.resolved_by IS NULL
                  AND c.resolved_by_name = 'Marta Ríos' AND c.resolved_at IS NOT NULL
             FROM public.diseno_comment c WHERE c.id = pg_temp.k('c1'))
          AND (SELECT c.author_id IS NULL AND c.author_name = 'Marta Ríos' AND c.reply_to = pg_temp.k('c1')
                 FROM public.diseno_comment c WHERE c.id = pg_temp.k('c2'))
          AND (SELECT c.added_by IS NULL AND c.added_by_name = 'Marta Ríos' AND c.removed_at IS NULL
                 FROM public.diseno_collaborator c WHERE c.person_id = pg_temp.uid('elena'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_collaborator c WHERE c.person_name = 'Irene Soto'),
  '... the comments, the resolution and Elena''s row keep the names');
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('raul')),
  'deleting Raúl''s profile (a person reminded, owner of two reminder days) succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_reminder_day rd
                       WHERE rd.notice_id IN (pg_temp.k('rA'), pg_temp.k('rB'), pg_temp.k('rC')))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n
                           WHERE n.id IN (pg_temp.k('rA'), pg_temp.k('rB'), pg_temp.k('rC')))
          AND (SELECT count(*) = 1 FROM public.diseno_reminder_day rd WHERE rd.recipient_id = pg_temp.uid('lucia')),
  '... his reminder rows and their days went with him; Lucía''s day stays');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920101', 'deleting school A succeeds');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_reminder_day rd WHERE rd.recipient_id = pg_temp.uid('lucia'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice n WHERE n.id = pg_temp.k('rL')),
  '... Lucía''s reminder row of school A and its day went with the school');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.diseno_collaborator WHERE school_id = 920101)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_comment WHERE school_id = 920101)
          AND NOT EXISTS (SELECT 1 FROM public.diseno_comment WHERE diseno_id = pg_temp.k('d5'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_promesa WHERE id IN (pg_temp.k('P1'), pg_temp.k('P2')))
          AND NOT EXISTS (SELECT 1 FROM public.diseno WHERE id = pg_temp.k('d5'))
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE school_id = 920101),
  '... its diseño, its promesas, their comments, the collaborators and the notices went with it');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 920102', 'deleting school B succeeds');

SELECT * FROM finish();
ROLLBACK;
