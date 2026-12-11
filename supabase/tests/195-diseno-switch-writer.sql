-- =============================================================================
-- 195-diseno-switch-writer.sql — Diseño 2027, release 1, part 4: migration
-- 20261211100300_diseno_switch_writer.sql.
--
--   0. catalog: who may execute diseno_switch_set and the trigger function;
--      the two triggers and when they fire; the release-0 table keeps its
--      columns, rules, grants and effective privileges exactly as they were
--   1. S0a: a school without a switch row is off: its equipo directivo is
--      told off, cannot prepare, and nothing of the component exists for it
--   2. only an FNE admin switches: anyone else gets not_found and nothing is
--      written; anon and the service role cannot call it; bad and unknown
--      schools are refused
--   3. switching on through the function: one log row; the switch-on notice
--      (event 23) exactly to the active equipo directivo of the school, not to
--      the acting admin (also a directivo there), not to a directivo whose
--      role ended, not to a docente, not to another school's directivo;
--      switching on what is on writes nothing
--   4. a direct admin write through the release-0 rules has the same effects
--      as the function; a write that does not change the bit has none
--   5. off then on: no second notice row, one row per person
--   6. the 14-day walk: notices expired and closed come back pending when the
--      school is switched on again; a sealed email whose answer was never
--      recorded stays unknown and only the bell comes back; a notice created
--      and accepted is not touched
--   7. S20b: switching off keeps everything prepared; switching on shows it
--      again
--   8. a school without a row switched off gets a row and nothing else; a
--      switched-on school with log and ledger rows can still be deleted by an
--      FNE admin, and its rows go with it
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(67);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE TEMP TABLE nid (k text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON nid TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.uid(name text) RETURNS uuid AS $$
  SELECT id FROM ids WHERE p = name;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.nid(name text) RETURNS uuid AS $$
  SELECT id FROM nid WHERE k = name;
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
  PERFORM tests.authenticate_as('d27d_' || p);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.set_anon() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.as_service() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  PERFORM set_config('role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.exec_count(q text) RETURNS int AS $$
DECLARE n int;
BEGIN
  EXECUTE q;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.effective_privileges(r name) RETURNS text[] AS $$
  SELECT coalesce(array_agg(op ORDER BY op), '{}'::text[])
    FROM unnest(ARRAY['DELETE', 'INSERT', 'SELECT', 'TRUNCATE', 'UPDATE']) op
   WHERE has_table_privilege(r, 'public.diseno_school_switch', op);
$$ LANGUAGE sql;
-- The switch-on notice rows (event 23) of a school, as the table owner.
CREATE OR REPLACE FUNCTION pg_temp.n23(s integer) RETURNS SETOF public.diseno_notice AS $$
  SELECT * FROM public.diseno_notice WHERE school_id = s AND event_type = 'diseno_activado';
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.acts(s integer) RETURNS text[] AS $$
  SELECT coalesce(array_agg(act ORDER BY id), '{}'::text[]) FROM public.diseno_ground_log WHERE school_id = s;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.msg(n text) RETURNS jsonb AS $$
  SELECT jsonb_build_object('from', 'Genera <avisos@example.test>', 'to', n || '@example.test',
                            'subject', 'Diseño 2027 activado', 'html', '<p>' || n || '</p>');
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.freeze(i uuid, o text) RETURNS text AS $$
  SELECT f.title FROM public.diseno_notice_freeze(i, o, 'Diseño 2027 está activo', 'Descripción',
                                                  '/school/transversal-context', 'd27d-key-' || i::text) f;
$$ LANGUAGE sql;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). No school has a switch row yet. Nora is an FNE
-- admin and also holds an equipo directivo role at school A.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27d_' || p, 'd27d-' || p || '@example.test')
FROM unnest(ARRAY['nora', 'ana', 'pablo', 'gina', 'elena', 'marta', 'rita', 'cdir']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('nora', 'Nora Vidal'), ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('gina', 'Gina Mora'),
  ('elena', 'Elena Paz'), ('marta', 'Marta Ríos'), ('rita', 'Rita Toro'), ('cdir', 'Celia Rojas')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (919501, 'D27D Colegio Los Aromos (pgTAP 195)'),
  (919502, 'D27D Escuela El Maitén (pgTAP 195)'),
  (919503, 'D27D Liceo Las Brisas (pgTAP 195)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, a FROM (VALUES
  ('nora',  'admin',            NULL::integer, true),
  ('nora',  'equipo_directivo', 919501, true),
  ('ana',   'equipo_directivo', 919501, true),
  ('pablo', 'equipo_directivo', 919501, true),
  ('gina',  'equipo_directivo', 919501, true),
  ('elena', 'equipo_directivo', 919501, false),
  ('marta', 'docente',          919501, true),
  ('rita',  'equipo_directivo', 919502, true),
  ('cdir',  'equipo_directivo', 919503, true)) v(p, r, s, a);
INSERT INTO public.ab_grades (id, name, sort_order) VALUES (919509, '5° Básico (pgTAP 195)', 9) ON CONFLICT DO NOTHING;
INSERT INTO public.school_transversal_context
  (id, school_id, total_students, grade_levels, courses_per_level, implementation_year_2026, period_system)
VALUES ('19500000-0000-4000-8000-0000000000a0', 919501, 30, ARRAY['5_basico'], '{"5_basico": 1}', 1, 'semestral');
INSERT INTO public.school_course_structure (id, school_id, context_id, grade_level, grade_id, course_name) VALUES
  ('19500000-0000-4000-8000-0000000005a0', 919501, '19500000-0000-4000-8000-0000000000a0', '5_basico',
   (SELECT id FROM public.ab_grades WHERE sort_order = 9), '5 BASICO A');

-- ---------------------------------------------------------------------------
-- 0. Catalog (13)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE fn (sig text PRIMARY KEY, auth_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_switch_set(integer, boolean)', true),
  ('public.diseno_on_switch_changed()',          false);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND NOT has_function_privilege('service_role', f.sig, 'EXECUTE')
  AND has_function_privilege('authenticated', f.sig, 'EXECUTE') = f.auth_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure)
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER, search path pinned, EXECUTE authenticated=%s and nobody else', f.sig, f.auth_x))
FROM fn f ORDER BY f.sig;
SELECT has_trigger('public', 'diseno_school_switch', 'diseno_school_switch_on_insert', 'the insert trigger is on the switch table');
SELECT has_trigger('public', 'diseno_school_switch', 'diseno_school_switch_on_update', 'the update trigger is on the switch table');
SELECT ok((SELECT pg_get_triggerdef(oid) LIKE '%AFTER INSERT ON %diseno_school_switch FOR EACH ROW WHEN (new.enabled) EXECUTE FUNCTION %diseno_on_switch_changed()%'
             FROM pg_trigger WHERE tgrelid = 'public.diseno_school_switch'::regclass AND tgname = 'diseno_school_switch_on_insert'),
  'the insert trigger fires after a row is added switched on');
SELECT ok((SELECT pg_get_triggerdef(oid) LIKE '%AFTER UPDATE OF enabled ON %diseno_school_switch FOR EACH ROW WHEN %old.enabled IS DISTINCT FROM new.enabled%EXECUTE FUNCTION %diseno_on_switch_changed()%'
             FROM pg_trigger WHERE tgrelid = 'public.diseno_school_switch'::regclass AND tgname = 'diseno_school_switch_on_update'),
  'the update trigger fires only when the bit really changes');
SELECT is(
  (SELECT array_agg(tgname::text ORDER BY tgname) FROM pg_trigger
    WHERE tgrelid = 'public.diseno_school_switch'::regclass AND NOT tgisinternal),
  ARRAY['diseno_school_switch_on_insert', 'diseno_school_switch_on_update', 'trg_diseno_school_switch_updated_at'],
  'the release-0 table carries its own trigger and only the two new ones');
SELECT is(
  (SELECT array_agg(format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text) ORDER BY polname)
     FROM pg_policy WHERE polrelid = 'public.diseno_school_switch'::regclass),
  ARRAY['diseno_school_switch_admin_insert:a:t:{authenticated}',
        'diseno_school_switch_admin_select:r:t:{authenticated}',
        'diseno_school_switch_admin_update:w:t:{authenticated}',
        'forced_password_change_guard:*:f:{authenticated}'],
  'release-0 rules unchanged: admin SELECT, INSERT, UPDATE and the guard');
SELECT is(
  (SELECT array_agg(x ORDER BY x) FROM (
     SELECT format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, a.privilege_type) AS x
       FROM pg_class c, aclexplode(c.relacl) a
      WHERE c.oid = 'public.diseno_school_switch'::regclass
        AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)) g),
  ARRAY['authenticated:INSERT', 'authenticated:SELECT', 'authenticated:UPDATE'],
  'release-0 grants unchanged: authenticated SELECT, INSERT, UPDATE only');
SELECT is(pg_temp.effective_privileges('anon'), '{}'::text[], 'release-0: anon still holds nothing');
SELECT is(pg_temp.effective_privileges('authenticated'), ARRAY['INSERT', 'SELECT', 'UPDATE'],
  'release-0: authenticated still holds SELECT, INSERT, UPDATE only');
SELECT is(pg_temp.effective_privileges('service_role'), '{}'::text[], 'release-0: service_role still holds nothing');
SELECT is(
  (SELECT array_agg(format('%s:%s', attname, format_type(atttypid, atttypmod)) ORDER BY attnum)
     FROM pg_attribute WHERE attrelid = 'public.diseno_school_switch'::regclass AND attnum > 0 AND NOT attisdropped),
  ARRAY['school_id:integer', 'enabled:boolean', 'enabled_at:timestamp with time zone', 'enabled_by:uuid',
        'disabled_at:timestamp with time zone', 'disabled_by:uuid', 'created_at:timestamp with time zone',
        'updated_at:timestamp with time zone'],
  'release-0 columns unchanged');

-- ---------------------------------------------------------------------------
-- 1. S0a: school A has no switch row (4)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT is(public.diseno_school_is_on(919501), false, 'S0a: for Ana the component is off at school A');
SELECT throws_ok('SELECT public.diseno_prepare_year(919501, 2027::smallint)', 'P0002', 'not_found',
  'S0a: Ana cannot prepare 2027');
SELECT is((SELECT count(*)::int FROM public.diseno_school_switch), 0, 'S0a: Ana reads no switch row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 0 FROM public.diseno_ground_log WHERE school_id = 919501)
          AND (SELECT count(*) = 0 FROM public.diseno_notice WHERE school_id = 919501)
          AND (SELECT count(*) = 0 FROM public.diseno_school_year WHERE school_id = 919501),
  'S0a: nothing of the component exists for school A');

-- ---------------------------------------------------------------------------
-- 2. Only an FNE admin switches (8)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT throws_ok('SELECT public.diseno_switch_set(919501, true)', 'P0002', 'not_found',
  'Ana (equipo directivo of A) cannot switch her school on');
SELECT pg_temp.as_user('marta');
SELECT throws_ok('SELECT public.diseno_switch_set(919501, true)', 'P0002', 'not_found', 'Marta (docente) cannot');
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT public.diseno_switch_set(919501, true)', '42501', NULL, 'anon cannot call it');
SELECT pg_temp.as_service();
SELECT throws_ok('SELECT public.diseno_switch_set(919501, true)', '42501', NULL, 'the service role cannot call it');
SELECT pg_temp.as_user('nora');
SELECT throws_ok('SELECT public.diseno_switch_set(NULL, true)', '22023', 'bad_switch', 'no school: refused');
SELECT throws_ok('SELECT public.diseno_switch_set(919501, NULL)', '22023', 'bad_switch', 'no value: refused');
SELECT throws_ok('SELECT public.diseno_switch_set(919599, true)', '22023', 'unknown_school', 'an unknown school: refused');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 0 FROM public.diseno_school_switch WHERE school_id IN (919501, 919599))
          AND (SELECT count(*) = 0 FROM public.diseno_ground_log WHERE school_id = 919501)
          AND (SELECT count(*) = 0 FROM public.diseno_notice WHERE school_id = 919501),
  'every refused call wrote nothing');

-- ---------------------------------------------------------------------------
-- 3. Nora switches school A on through the function (7)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT is(public.diseno_switch_set(919501, true), '{"enabled": true, "changed": true}'::jsonb, 'Nora switches school A on');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT enabled AND enabled_by = pg_temp.uid('nora') AND enabled_at = now() AND disabled_at IS NULL
             FROM public.diseno_school_switch WHERE school_id = 919501),
  'the release-0 row says on, by Nora, now');
SELECT ok((SELECT count(*) = 1 AND bool_and(act = 'switch_on' AND actor_id = pg_temp.uid('nora') AND actor_name = 'Nora Vidal'
                                            AND year IS NULL)
             FROM public.diseno_ground_log WHERE school_id = 919501),
  'one log row: switch_on by Nora');
SELECT is((SELECT array_agg(recipient_id ORDER BY recipient_id) FROM pg_temp.n23(919501)),
  (SELECT array_agg(id ORDER BY id) FROM ids WHERE p IN ('ana', 'pablo', 'gina')),
  'the switch-on notice goes exactly to Ana, Pablo and Gina: not Nora (the acting admin), not Elena (role ended), not Marta (docente), not Rita (another school)');
SELECT ok((SELECT bool_and(event_no = 23 AND occurrence = 'switch_on:919501:2027' AND channel = 'notice_email'
                           AND entitlement = 'school_directivo' AND entitlement_ref = '919501'
                           AND payload = jsonb_build_object('school_name', 'D27D Colegio Los Aromos (pgTAP 195)',
                                                            'path', '/school/transversal-context')
                           AND status = 'pending' AND bell_status = 'pending' AND email_status = 'pending'
                           AND reactivations = 0 AND active_since = now() AND title IS NULL)
             FROM pg_temp.n23(919501)),
  'each is event 23 for the design year, bell and email, pending, with the school name and the path');
SELECT pg_temp.as_user('nora');
SELECT is(public.diseno_switch_set(919501, true), '{"enabled": true, "changed": false}'::jsonb,
  'switching on what is on answers changed false');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 FROM public.diseno_ground_log WHERE school_id = 919501)
          AND (SELECT count(*) = 3 AND bool_and(reactivations = 0) FROM pg_temp.n23(919501)),
  '... and writes no log row and touches no notice');

-- ---------------------------------------------------------------------------
-- 4. A direct admin write through the release-0 rules (school B) (7)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT is(pg_temp.exec_count('INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919502, true)'), 1,
  'Nora adds school B''s row switched on directly, as the release-0 rules allow');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 AND bool_and(act = 'switch_on' AND actor_id = pg_temp.uid('nora') AND actor_name = 'Nora Vidal')
             FROM public.diseno_ground_log WHERE school_id = 919502),
  'the same log row as through the function');
SELECT ok((SELECT count(*) = 1 AND bool_and(recipient_id = pg_temp.uid('rita') AND event_no = 23
                                            AND occurrence = 'switch_on:919502:2027' AND channel = 'notice_email'
                                            AND entitlement_ref = '919502' AND status = 'pending'
                                            AND payload ->> 'school_name' = 'D27D Escuela El Maitén (pgTAP 195)')
             FROM pg_temp.n23(919502)),
  'the same switch-on notice, to Rita only');
SELECT pg_temp.as_user('nora');
SELECT is(pg_temp.exec_count('UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919502'), 1,
  'Nora switches school B off directly');
SELECT is(pg_temp.exec_count('UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919502'), 1,
  'and writes the same value again');
SELECT pg_temp.reset_auth();
SELECT is(pg_temp.acts(919502), ARRAY['switch_on', 'switch_off'],
  'the direct switching off is logged once; the write that did not change the bit is not');
SELECT ok((SELECT count(*) = 1 AND bool_and(status = 'pending' AND reactivations = 0) FROM pg_temp.n23(919502)),
  'switching off touches no notice');

-- ---------------------------------------------------------------------------
-- 5. Off, then on again (6)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT is(public.diseno_switch_set(919501, false), '{"enabled": false, "changed": true}'::jsonb, 'Nora switches school A off');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT NOT enabled AND disabled_by = pg_temp.uid('nora') AND disabled_at = now() AND enabled_by = pg_temp.uid('nora')
             FROM public.diseno_school_switch WHERE school_id = 919501),
  'the release-0 row says off, by Nora');
SELECT ok((SELECT count(*) = 3 AND bool_and(status = 'pending' AND reactivations = 0) FROM pg_temp.n23(919501)),
  'switching off leaves the pending notices as they are');
SELECT pg_temp.as_user('nora');
SELECT is(public.diseno_switch_set(919501, true), '{"enabled": true, "changed": true}'::jsonb, 'Nora switches school A on again');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 3 AND count(DISTINCT recipient_id) = 3
                  AND bool_and(status = 'pending' AND bell_status = 'pending' AND email_status = 'pending' AND reactivations = 1)
             FROM pg_temp.n23(919501)),
  'no second notice row: still one per person, pending, its 14 days restarted');
SELECT is(pg_temp.acts(919501), ARRAY['switch_on', 'switch_off', 'switch_on'], 'each real change is logged once');

-- ---------------------------------------------------------------------------
-- 6. The 14-day walk (12)
-- ---------------------------------------------------------------------------
INSERT INTO nid SELECT p, n.id FROM pg_temp.n23(919501) n JOIN ids ON ids.id = n.recipient_id;
SELECT pg_temp.as_service();
SELECT public.diseno_notice_claim('run:w', 10, ARRAY['diseno_activado']);
SELECT pg_temp.freeze(pg_temp.nid('ana'), 'run:w');
SELECT pg_temp.freeze(pg_temp.nid('pablo'), 'run:w');
SELECT pg_temp.freeze(pg_temp.nid('gina'), 'run:w');
-- Gina: bell created, email accepted.
SELECT public.diseno_notice_bell_begin(pg_temp.nid('gina'), 'run:w', 'ok');
SELECT public.diseno_notice_bell_done(pg_temp.nid('gina'), 'run:w', 'created', NULL, gen_random_uuid());
SELECT public.diseno_notice_email_begin(pg_temp.nid('gina'), 'run:w', 'ok', pg_temp.msg('gina'));
SELECT public.diseno_notice_email_done(pg_temp.nid('gina'), 'run:w', 'provider_accepted', NULL, 'msg-gina');
SELECT public.diseno_notice_release(pg_temp.nid('gina'), 'run:w');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'closed' AND bell_status = 'created' AND email_status = 'accepted' FROM public.diseno_notice
            WHERE id = pg_temp.nid('gina')),
  'Gina''s notice: bell created, email accepted, closed');
-- Pablo: the email is sealed, then the run stops before recording the answer.
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_begin(pg_temp.nid('pablo'), 'run:w', 'ok', pg_temp.msg('pablo')) ->> 'verdict', 'send',
  'Pablo''s email is sealed for its one call');
SELECT pg_temp.reset_auth();
-- Fifteen days pass for Ana's and Pablo's notices.
UPDATE public.diseno_notice SET active_since = now() - interval '15 days'
 WHERE id IN (pg_temp.nid('ana'), pg_temp.nid('pablo'));
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('ana'), 'run:w', 'ok'), 'final', 'Ana''s bell: expired');
SELECT is(public.diseno_notice_email_begin(pg_temp.nid('ana'), 'run:w', 'ok', pg_temp.msg('ana')) ->> 'verdict', 'final',
  'Ana''s email: expired');
SELECT is(public.diseno_notice_release(pg_temp.nid('ana'), 'run:w'), 'closed', 'Ana''s notice closes');
SELECT public.diseno_notice_bell_begin(pg_temp.nid('pablo'), 'run:w', 'ok');
SELECT public.diseno_notice_email_begin(pg_temp.nid('pablo'), 'run:w', 'ok', pg_temp.msg('pablo'));
SELECT is(public.diseno_notice_release(pg_temp.nid('pablo'), 'run:w'), 'closed', 'Pablo''s notice closes');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'closed' AND bell_status = 'expired' AND email_status = 'expired' AND email_attempts = 0
             FROM public.diseno_notice WHERE id = pg_temp.nid('ana')),
  'Ana''s notice: both channels expired, nothing sent');
SELECT ok((SELECT status = 'closed' AND bell_status = 'expired' AND email_status = 'unknown' AND email_attempts = 1
                  AND email_snapshot IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('pablo')),
  'Pablo''s notice: bell expired, email unknown (it may have left), closed');
-- School A switched off and on again.
SELECT pg_temp.as_user('nora');
SELECT public.diseno_switch_set(919501, false);
SELECT public.diseno_switch_set(919501, true);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'pending' AND closed_at IS NULL AND bell_status = 'pending' AND email_status = 'pending'
                  AND reactivations = 2 AND active_since = now() AND next_attempt_at = now() AND email_attempts = 0
                  AND idempotency_key = 'd27d-key-' || pg_temp.nid('ana')::text
             FROM public.diseno_notice WHERE id = pg_temp.nid('ana')),
  'switched on again: Ana''s same notice is pending in both channels, with 14 new days');
SELECT ok((SELECT status = 'pending' AND bell_status = 'pending' AND email_status = 'unknown' AND email_attempts = 1
                  AND reactivations = 2
             FROM public.diseno_notice WHERE id = pg_temp.nid('pablo')),
  'Pablo''s: only the bell comes back; the email that may have left is never sent again');
SELECT ok((SELECT status = 'closed' AND bell_status = 'created' AND email_status = 'accepted' AND reactivations = 1
             FROM public.diseno_notice WHERE id = pg_temp.nid('gina')),
  'Gina''s, created and accepted, is not touched');
SELECT is((SELECT count(*)::int FROM pg_temp.n23(919501)), 3, 'still one notice row per person');

-- ---------------------------------------------------------------------------
-- 7. S20b: switching off keeps everything prepared (5)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('ana');
SELECT ok(public.diseno_prepare_year(919501, 2027::smallint) IS NOT NULL, 'Ana prepares 2027 for school A');
SELECT is((SELECT count(*)::int FROM public.diseno_course_year WHERE school_id = 919501), 1, 'Ana reads its course');
SELECT pg_temp.as_user('nora');
SELECT public.diseno_switch_set(919501, false);
SELECT pg_temp.as_user('ana');
SELECT is((SELECT count(*)::int FROM public.diseno_course_year WHERE school_id = 919501), 0, 'school A off: Ana reads nothing');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 FROM public.diseno_school_year WHERE school_id = 919501)
          AND (SELECT count(*) = 1 FROM public.diseno_course_year WHERE school_id = 919501)
          AND (SELECT count(*) = 1 FROM public.diseno_ground_log WHERE school_id = 919501 AND act = 'prepare'),
  'S20b: the year, its course and its log are kept while off');
SELECT pg_temp.as_user('nora');
SELECT public.diseno_switch_set(919501, true);
SELECT pg_temp.as_user('ana');
SELECT is((SELECT count(*)::int FROM public.diseno_course_year WHERE school_id = 919501), 1, 'switched on again: Ana reads it again');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 8. A row added switched off; deleting a switched-on school (5)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('nora');
SELECT is(public.diseno_switch_set(919503, false), '{"enabled": false, "changed": false}'::jsonb,
  'switching off a school without a row adds the row, off');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT NOT enabled FROM public.diseno_school_switch WHERE school_id = 919503)
          AND (SELECT count(*) = 0 FROM public.diseno_ground_log WHERE school_id = 919503)
          AND (SELECT count(*) = 0 FROM public.diseno_notice WHERE school_id = 919503),
  '... and nothing follows from it');
SELECT pg_temp.as_user('nora');
SELECT public.diseno_switch_set(919503, true);
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 FROM public.diseno_ground_log WHERE school_id = 919503)
          AND (SELECT count(*) = 1 FROM pg_temp.n23(919503)),
  'school C switched on: one log row and one notice');
SELECT pg_temp.as_user('nora');
SELECT is(pg_temp.exec_count('DELETE FROM public.schools WHERE id = 919503'), 1,
  'Nora deletes school C, which has a switch row, a log row and a notice');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 0 FROM public.diseno_school_switch WHERE school_id = 919503)
          AND (SELECT count(*) = 0 FROM public.diseno_ground_log WHERE school_id = 919503)
          AND (SELECT count(*) = 0 FROM public.diseno_notice WHERE school_id = 919503),
  'its switch row, log rows and notices went with it');

SELECT * FROM finish();
ROLLBACK;
