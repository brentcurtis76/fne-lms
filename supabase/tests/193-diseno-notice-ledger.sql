-- =============================================================================
-- 193-diseno-notice-ledger.sql — Diseño 2027, release 1, part 2: migration
-- 20261211100100_diseno_notice_ledger.sql.
--
-- Every step goes through the functions as the service role (the
-- dispatcher); time is moved by the table owner rewriting active_since,
-- lease_until and next_attempt_at. Proves:
--   0. catalog: no API role reads or writes a row; enqueue and check are
--      executable by nobody, the seven others by service_role only; fixed
--      search paths; the due index, the once key, the cascades
--   1. keys: one row per event type, occurrence and recipient; a second
--      enqueue without reactivation writes nothing; nobody is told of their
--      own act; a person without a profile is not told
--   2. API roles: anon and authenticated cannot call the dispatcher
--      functions, the service role cannot call enqueue or check nor read the
--      table
--   3. lease: the claim sets only the lease; a leased row is not claimed
--      again until the lease runs out; another owner's freeze, begin, done
--      and release write nothing; a _begin with less than 120 s left answers
--      stop; only the release clears the lease and closes the row
--   4. recheck before each effect: entitlement lost → dropped; preference or
--      refusal → skipped_pref / refused; school off → defer, nothing changes,
--      release → deferred, every rescheduling capped at the 14-day deadline;
--      a sealed email whose answer was never recorded becomes unknown on the
--      next run, with no second call, whatever the recheck would say; the
--      release right after sealing (bell final) leaves a time, never empty
--   5. expiry: 15 days after active_since both pending channels expire and
--      the row closes
--   6. seal: an incomplete or extra-keyed message is refused; the returned
--      message is the stored one; a later run never sends again, ignores the
--      message it is given and ends unknown; the table refuses a second
--      attempt, a sealed email without its message and any retry state
--   7. outcomes: every provider answer is final (conflict and transport
--      error → unknown; rejected; not configured → cancelled)
--   8. bell recovery: a platform row with the frozen key is recorded as
--      created without a send; a bell error stays pending
--   9. reactivation: closed with both expired → both pending again,
--      reactivations 1; created and accepted → untouched; bell expired and
--      email unknown → only the bell comes back
--  10. the closing CHECK refuses a closed row with an open channel
--  11. deleting the recipient or the school deletes the rows
--
-- Invented people and data only (scenario names). Synthetic/local state only.
-- Rolls back. DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(126);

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
  PERFORM tests.authenticate_as('d27b_' || p);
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
CREATE OR REPLACE FUNCTION pg_temp.effective_privileges(r name) RETURNS text[] AS $$
  SELECT coalesce(array_agg(op ORDER BY op), '{}'::text[])
    FROM unnest(ARRAY['DELETE', 'INSERT', 'SELECT', 'TRUNCATE', 'UPDATE']) op
   WHERE has_table_privilege(r, 'public.diseno_notice', op);
$$ LANGUAGE sql;
-- A row of school L (919301) for a person, entitlement school_directivo.
-- Called as the table owner (enqueue is executable by nobody else).
CREATE OR REPLACE FUNCTION pg_temp.enq(t text, occ text, who text, ch text) RETURNS uuid AS $$
  SELECT public.diseno_notice_enqueue(919301, 1::smallint, t, occ, pg_temp.uid(who), ch,
                                      'school_directivo', '919301', '{"course": "5° A"}'::jsonb, false);
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.claim(o text, t text) RETURNS uuid[] AS $$
  SELECT coalesce(array_agg(c.id ORDER BY c.id), '{}'::uuid[]) FROM public.diseno_notice_claim(o, 10, ARRAY[t]) c;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.freeze(i uuid, o text, t text DEFAULT 'Título primero') RETURNS text AS $$
  SELECT f.title FROM public.diseno_notice_freeze(i, o, t, 'Descripción', '/school/transversal-context',
                                                  'd27b-key-' || i::text) f;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.msg(n text) RETURNS jsonb AS $$
  SELECT jsonb_build_object('from', 'Genera <avisos@example.test>', 'to', n || '@example.test',
                            'subject', 'Asunto ' || n, 'html', '<p>' || n || '</p>');
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.verdict(j jsonb) RETURNS text AS $$ SELECT j ->> 'verdict' $$ LANGUAGE sql;
-- The table owner moves time: the lease has run out and the row is due.
CREATE OR REPLACE FUNCTION pg_temp.lapse(i uuid) RETURNS void AS $$
  UPDATE public.diseno_notice
     SET lease_until = CASE WHEN lease_owner IS NULL THEN NULL ELSE now() - interval '1 second' END,
         next_attempt_at = now() - interval '1 second'
   WHERE id = i;
$$ LANGUAGE sql;
-- A row taken to 'sealed' by run o (enqueue as owner, the rest as the
-- service role). Leaves the session as the service role.
CREATE OR REPLACE FUNCTION pg_temp.sealed(t text, occ text, who text, o text) RETURNS uuid AS $$
DECLARE
  v uuid;
  r jsonb;
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  v := pg_temp.enq(t, occ, who, 'notice_email');
  PERFORM set_config('role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  PERFORM pg_temp.claim(o, t);
  PERFORM pg_temp.freeze(v, o);
  r := public.diseno_notice_email_begin(v, o, 'ok', pg_temp.msg(occ));
  IF r ->> 'verdict' IS DISTINCT FROM 'send' THEN
    RAISE EXCEPTION 'fixture: expected send, got %', r;
  END IF;
  RETURN v;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School L (919301) and school M (919302) are
-- switched on before any role exists, so no switch-on notice is written now.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27b_' || p, 'd27b-' || p || '@example.test')
FROM unnest(ARRAY['ana', 'pablo', 'elena', 'gina', 'zoe', 'rita', 'nora']) p;
INSERT INTO public.profiles (id, name)
SELECT pg_temp.uid(p), n FROM (VALUES
  ('ana', 'Ana Fuentes'), ('pablo', 'Pablo Rey'), ('elena', 'Elena Paz'), ('gina', 'Gina Mora'),
  ('zoe', 'Zoe Lagos'), ('rita', 'Rita Toro'), ('nora', 'Nora Vidal')) v(p, n)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
INSERT INTO public.schools (id, name) VALUES
  (919301, 'D27B Colegio Los Aromos (pgTAP 193)'),
  (919302, 'D27B Escuela El Maitén (pgTAP 193)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.diseno_school_switch (school_id, enabled) VALUES (919301, true), (919302, true);
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::public.user_role_type, s, true FROM (VALUES
  ('ana',   'equipo_directivo', 919301),
  ('pablo', 'equipo_directivo', 919301),
  ('elena', 'equipo_directivo', 919301),
  ('elena', 'docente',          919301),
  ('gina',  'equipo_directivo', 919301),
  ('zoe',   'equipo_directivo', 919301),
  ('rita',  'equipo_directivo', 919302),
  ('nora',  'admin',            NULL::integer)) v(p, r, s);

-- ---------------------------------------------------------------------------
-- 0. Catalog (17)
-- ---------------------------------------------------------------------------
SELECT has_table('public', 'diseno_notice', 'the table diseno_notice exists');
SELECT tests.rls_enabled('public', 'diseno_notice');
SELECT is(
  (SELECT array_agg(format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text) ORDER BY polname)
     FROM pg_policy WHERE polrelid = 'public.diseno_notice'::regclass),
  ARRAY['forced_password_change_guard:*:f:{authenticated}'],
  'no rule on diseno_notice but the forced-password-change guard');
SELECT is(
  (SELECT coalesce(array_agg(a.privilege_type), '{}'::text[])
     FROM pg_class c, aclexplode(c.relacl) a
    WHERE c.oid = 'public.diseno_notice'::regclass
      AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
  '{}'::text[], 'grants: nothing to PUBLIC, anon, authenticated or service_role');
SELECT is(pg_temp.effective_privileges('anon') || pg_temp.effective_privileges('authenticated')
          || pg_temp.effective_privileges('service_role'), '{}'::text[],
  'no API role, the service role included, reads or writes a row directly');

CREATE TEMP TABLE fn (sig text PRIMARY KEY, svc_x boolean) ON COMMIT DROP;
INSERT INTO fn VALUES
  ('public.diseno_notice_enqueue(integer, smallint, text, text, uuid, text, text, text, jsonb, boolean)', false),
  ('public.diseno_notice_check(uuid)',                                    false),
  ('public.diseno_notice_claim(text, integer, text[])',                   true),
  ('public.diseno_notice_freeze(uuid, text, text, text, text, text)',     true),
  ('public.diseno_notice_bell_begin(uuid, text, text)',                   true),
  ('public.diseno_notice_bell_done(uuid, text, text, text, uuid)',        true),
  ('public.diseno_notice_email_begin(uuid, text, text, jsonb)',           true),
  ('public.diseno_notice_email_done(uuid, text, text, text, text)',       true),
  ('public.diseno_notice_release(uuid, text)',                            true);
SELECT ok(
  NOT has_function_privilege('anon', f.sig, 'EXECUTE')
  AND NOT has_function_privilege('authenticated', f.sig, 'EXECUTE')
  AND has_function_privilege('service_role', f.sig, 'EXECUTE') = f.svc_x
  AND (SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid = f.sig::regprocedure)) a
                   WHERE a.grantee = 0)
  AND (SELECT prosecdef FROM pg_proc WHERE oid = f.sig::regprocedure)
  AND 'search_path=public, pg_temp' = ANY ((SELECT proconfig FROM pg_proc WHERE oid = f.sig::regprocedure)::text[]),
  format('%s: SECURITY DEFINER, search path pinned, no anon/authenticated/PUBLIC EXECUTE, service_role=%s',
         f.sig, f.svc_x))
FROM fn f ORDER BY f.sig;

SELECT ok(EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'diseno_notice_due_idx'
                   AND indexdef LIKE '%(next_attempt_at, id)%' AND indexdef LIKE '%WHERE%closed%'),
  'the due index on (next_attempt_at, id) covers open rows only');
SELECT ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'diseno_notice_once' AND contype = 'u'
                   AND conrelid = 'public.diseno_notice'::regclass),
  'one row per event type, occurrence and recipient (unique)');
SELECT is(
  (SELECT array_agg(format('%s:%s', confrelid::regclass, confdeltype) ORDER BY confrelid::regclass::text)
     FROM pg_constraint WHERE conrelid = 'public.diseno_notice'::regclass AND contype = 'f'),
  ARRAY['profiles:c', 'schools:c'],
  'the recipient and the school are referenced ON DELETE CASCADE, nothing else is referenced');

-- ---------------------------------------------------------------------------
-- 1. Keys (6)
-- ---------------------------------------------------------------------------
INSERT INTO nid VALUES ('k1', pg_temp.enq('diseno_t_keys', 'k1', 'ana', 'notice_email'));
INSERT INTO nid VALUES ('k2', pg_temp.enq('diseno_t_keys', 'k2', 'ana', 'notice'));
SELECT ok((SELECT status = 'pending' AND bell_status = 'pending' AND email_status = 'pending' AND email_attempts = 0
                  AND active_since = now() AND next_attempt_at = now() AND lease_owner IS NULL AND reactivations = 0
                  AND title IS NULL AND closed_at IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('k1')),
  'a bell-and-email row starts pending in both channels, due now, unleased');
SELECT is((SELECT email_status FROM public.diseno_notice WHERE id = pg_temp.nid('k2')), 'not_applicable',
  'a bell-only row has no email');
SELECT is(pg_temp.enq('diseno_t_keys', 'k1', 'ana', 'notice_email'), NULL::uuid,
  'a second enqueue of the same key without reactivation returns nothing');
SELECT is((SELECT count(*)::int FROM public.diseno_notice WHERE event_type = 'diseno_t_keys' AND occurrence = 'k1'), 1,
  '... and writes nothing');
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('ana'), 'role', 'authenticated')::text, true);
SELECT ok(pg_temp.enq('diseno_t_keys', 'self', 'ana', 'notice_email') IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE occurrence = 'self'),
  'nobody is told of their own act: the actor as recipient writes nothing');
SELECT pg_temp.reset_auth();
SELECT ok(public.diseno_notice_enqueue(919301, 1::smallint, 'diseno_t_keys', 'ghost', gen_random_uuid(), 'notice_email',
                                       'school_directivo', '919301', '{}'::jsonb, false) IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.diseno_notice WHERE occurrence = 'ghost'),
  'a recipient without a profile is not told');

-- ---------------------------------------------------------------------------
-- 2. API roles (6)
-- ---------------------------------------------------------------------------
SELECT pg_temp.set_anon();
SELECT throws_ok($$SELECT * FROM public.diseno_notice_claim('x', 1, ARRAY['diseno_t_keys'])$$, '42501', NULL,
  'anon: cannot claim');
SELECT pg_temp.as_user('nora');
SELECT throws_ok($$SELECT * FROM public.diseno_notice_claim('x', 1, ARRAY['diseno_t_keys'])$$, '42501', NULL,
  'authenticated (even an admin): cannot claim');
SELECT throws_ok(format('SELECT public.diseno_notice_release(%L, %L)', pg_temp.nid('k1'), 'x'), '42501', NULL,
  'authenticated: cannot release');
SELECT pg_temp.as_service();
SELECT throws_ok(format($q$SELECT public.diseno_notice_enqueue(919301, 1::smallint, 'diseno_t_keys', 'svc', %L, 'notice', 'school_directivo', '919301', '{}'::jsonb, false)$q$,
                        pg_temp.uid('gina')), '42501', NULL,
  'service_role: cannot call enqueue (only the acts write rows)');
SELECT throws_ok(format('SELECT public.diseno_notice_check(%L)', pg_temp.nid('k1')), '42501', NULL,
  'service_role: cannot call check (only the two _begin functions do)');
SELECT throws_ok('SELECT count(*) FROM public.diseno_notice', '42501', NULL,
  'service_role: cannot read the table directly');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 3. Lease (26)
-- ---------------------------------------------------------------------------
INSERT INTO nid VALUES ('A', pg_temp.enq('diseno_t_lease', 'a', 'ana', 'notice_email'));
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:1', 'diseno_t_lease'), ARRAY[pg_temp.nid('A')], 'run 1 claims the due row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT lease_owner = 'run:1' AND lease_until = now() + interval '300 seconds' AND status = 'pending'
                  AND bell_status = 'pending' AND email_status = 'pending' AND title IS NULL AND last_verdict IS NULL
                  AND next_attempt_at = now() AND email_attempts = 0
             FROM public.diseno_notice WHERE id = pg_temp.nid('A')),
  'the claim sets the 300-second lease and changes nothing else');
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:2', 'diseno_t_lease'), '{}'::uuid[], 'run 2 cannot claim the leased row');
SELECT is(pg_temp.freeze(pg_temp.nid('A'), 'run:2'), NULL, 'run 2 cannot freeze text on it');
SELECT is(pg_temp.freeze(pg_temp.nid('A'), 'run:1'), 'Título primero', 'run 1 freezes the text');
SELECT is(pg_temp.freeze(pg_temp.nid('A'), 'run:1', 'Título segundo'), 'Título primero',
  'a later rendering is ignored: the first one is returned');
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('A'), 'run:2', 'ok'), 'stop', 'run 2: bell_begin answers stop');
SELECT is(public.diseno_notice_bell_done(pg_temp.nid('A'), 'run:2', 'created', NULL, gen_random_uuid()), false,
  'run 2: bell_done writes nothing');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('A'), 'run:2', 'ok', pg_temp.msg('a'))), 'stop',
  'run 2: email_begin answers stop');
SELECT is(public.diseno_notice_email_done(pg_temp.nid('A'), 'run:2', 'provider_accepted', NULL, 'm-x'), false,
  'run 2: email_done writes nothing');
SELECT is(public.diseno_notice_release(pg_temp.nid('A'), 'run:2'), 'not_owner', 'run 2: release answers not_owner');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT lease_owner = 'run:1' AND bell_status = 'pending' AND email_status = 'pending' AND last_verdict IS NULL
                  AND email_snapshot IS NULL AND title = 'Título primero' AND status = 'pending'
             FROM public.diseno_notice WHERE id = pg_temp.nid('A')),
  'after every call of another owner the row is exactly as run 1 left it');

UPDATE public.diseno_notice SET lease_until = now() + interval '60 seconds' WHERE id = pg_temp.nid('A');
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('A'), 'run:1', 'ok'), 'stop',
  'with 60 seconds of lease left, bell_begin answers stop');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('A'), 'run:1', 'ok', pg_temp.msg('a'))), 'stop',
  'with 60 seconds of lease left, email_begin answers stop');
SELECT pg_temp.reset_auth();
SELECT pg_temp.lapse(pg_temp.nid('A'));
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_done(pg_temp.nid('A'), 'run:1', 'error', 'late', NULL), false,
  'with the lease run out, run 1 writes nothing');
SELECT is(pg_temp.claim('run:2', 'diseno_t_lease'), ARRAY[pg_temp.nid('A')], 'once the lease ran out, run 2 claims the row');
SELECT is(public.diseno_notice_release(pg_temp.nid('A'), 'run:1'), 'not_owner',
  'run 1 cannot release a row another run has claimed');

-- Run 2 takes the row through both channels; only the release closes it.
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('A'), 'run:2', 'ok'), 'send', 'run 2: bell_begin answers send');
SELECT is(public.diseno_notice_bell_done(pg_temp.nid('A'), 'run:2', 'created', NULL, gen_random_uuid()), true,
  'run 2: bell_done records created');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bell_status = 'created' AND bell_at IS NOT NULL AND lease_owner = 'run:2' AND status = 'pending'
             FROM public.diseno_notice WHERE id = pg_temp.nid('A')),
  'after bell_done the bell is created and the row is still leased and open');
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_begin(pg_temp.nid('A'), 'run:2', 'ok', pg_temp.msg('a')),
  jsonb_build_object('verdict', 'send', 'message', pg_temp.msg('a')),
  'run 2: email_begin answers send with the complete message');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'sealed' AND email_snapshot = pg_temp.msg('a') AND email_attempts = 1
                  AND email_attempted_at = now() AND last_verdict = 'send'
             FROM public.diseno_notice WHERE id = pg_temp.nid('A')),
  'the email is sealed before the call: message stored as returned, one attempt');
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_done(pg_temp.nid('A'), 'run:2', 'provider_accepted', NULL, 'msg-a'), true,
  'run 2: email_done records the acceptance');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'accepted' AND lease_owner = 'run:2' AND status = 'pending' AND closed_at IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('A')),
  'with both channels final the row is still leased and open until the release');
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_release(pg_temp.nid('A'), 'run:2'), 'closed', 'run 2: release closes the row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT status = 'closed' AND closed_at = now() AND lease_owner IS NULL AND lease_until IS NULL
                  AND email_snapshot IS NULL AND email_provider_message_id = 'msg-a' AND bell_status = 'created'
             FROM public.diseno_notice WHERE id = pg_temp.nid('A')),
  'closed: lease cleared, stored message cleared, provider id kept');

-- ---------------------------------------------------------------------------
-- 4. Recheck immediately before each effect (29)
-- ---------------------------------------------------------------------------
-- 4a. Elena loses her equipo directivo role after the claim; her docente
--     role keeps her tie to the school, so the entitlement is lost.
INSERT INTO nid VALUES ('R1', pg_temp.enq('diseno_t_lost', 'r1', 'elena', 'notice_email'));
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:3', 'diseno_t_lost'), ARRAY[pg_temp.nid('R1')], 'run 3 claims Elena''s row');
SELECT pg_temp.freeze(pg_temp.nid('R1'), 'run:3');
SELECT pg_temp.reset_auth();
UPDATE public.user_roles SET is_active = false
 WHERE user_id = pg_temp.uid('elena') AND role_type = 'equipo_directivo' AND school_id = 919301;
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('R1'), 'run:3', 'ok'), 'final',
  'entitlement lost after the claim: bell_begin answers final');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('R1'), 'run:3', 'ok', pg_temp.msg('r1'))), 'final',
  'entitlement lost after the claim: email_begin answers final');
SELECT is(public.diseno_notice_release(pg_temp.nid('R1'), 'run:3'), 'closed', 'the release closes the row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bell_status = 'dropped' AND bell_code = 'school_directivo' AND email_status = 'dropped'
                  AND email_code = 'school_directivo' AND email_attempts = 0 AND email_snapshot IS NULL
                  AND last_verdict = 'lost:school_directivo'
             FROM public.diseno_notice WHERE id = pg_temp.nid('R1')),
  'both channels dropped, no email attempted');

-- 4b. Preference off for the bell and the email; a refusal for another email.
INSERT INTO nid VALUES ('R2', pg_temp.enq('diseno_t_pref', 'r2', 'gina', 'notice_email'));
INSERT INTO nid VALUES ('R3', pg_temp.enq('diseno_t_pref', 'r3', 'gina', 'notice_email'));
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:4', 'diseno_t_pref'), (SELECT array_agg(x ORDER BY x) FROM unnest(ARRAY[pg_temp.nid('R2'), pg_temp.nid('R3')]) x),
  'run 4 claims both rows');
SELECT pg_temp.freeze(pg_temp.nid('R2'), 'run:4');
SELECT pg_temp.freeze(pg_temp.nid('R3'), 'run:4');
SELECT throws_ok(format('SELECT public.diseno_notice_bell_begin(%L, %L, %L)', pg_temp.nid('R2'), 'run:4', 'maybe'),
  '22023', 'bad_gate', 'an unknown bell gate is refused');
SELECT throws_ok(format('SELECT public.diseno_notice_email_begin(%L, %L, %L, NULL)', pg_temp.nid('R2'), 'run:4', 'skipped_pref'),
  '22023', 'bad_gate', 'an email gate without its code is refused');
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('R2'), 'run:4', 'skipped_pref'), 'final',
  'in-app preference off: bell_begin answers final');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('R2'), 'run:4', 'skipped_pref:category_off', NULL)), 'final',
  'email preference off: email_begin answers final');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('R3'), 'run:4', 'refused:missing_recipient', NULL)), 'final',
  'no address: email_begin answers final');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bell_status = 'skipped_pref' AND email_status = 'skipped_pref' AND email_code = 'category_off'
                  AND email_attempts = 0 FROM public.diseno_notice WHERE id = pg_temp.nid('R2')),
  'preference off: bell and email skipped_pref, nothing attempted');
SELECT ok((SELECT email_status = 'refused' AND email_code = 'missing_recipient' AND email_attempts = 0
             FROM public.diseno_notice WHERE id = pg_temp.nid('R3')),
  'a refusal before sending: email refused, nothing attempted');

-- 4c. School switched off after the claim: wait, change nothing.
INSERT INTO nid VALUES ('R4', pg_temp.enq('diseno_t_off', 'r4', 'gina', 'notice_email'));
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:5', 'diseno_t_off'), ARRAY[pg_temp.nid('R4')], 'run 5 claims the row');
SELECT pg_temp.freeze(pg_temp.nid('R4'), 'run:5');
SELECT pg_temp.reset_auth();
UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919301;
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('R4'), 'run:5', 'ok'), 'defer', 'school off: bell_begin answers defer');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('R4'), 'run:5', 'ok', pg_temp.msg('r4'))), 'defer',
  'school off: email_begin answers defer');
SELECT is(public.diseno_notice_release(pg_temp.nid('R4'), 'run:5'), 'deferred', 'school off: the release defers the row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bell_status = 'pending' AND email_status = 'pending' AND email_attempts = 0 AND status = 'deferred'
                  AND last_verdict = 'defer:off' AND next_attempt_at = now() + interval '1 hour' AND lease_owner IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('R4')),
  'deferred: no channel changed, due again in one hour');
-- Near its deadline the rescheduling is capped: due at the deadline itself.
UPDATE public.diseno_notice SET active_since = now() - interval '14 days' + interval '10 minutes',
                                next_attempt_at = now() - interval '1 second'
 WHERE id = pg_temp.nid('R4');
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:6', 'diseno_t_off'), ARRAY[pg_temp.nid('R4')], 'run 6 claims the deferred row');
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('R4'), 'run:6', 'ok'), 'defer', 'still off: defer');
SELECT is(public.diseno_notice_release(pg_temp.nid('R4'), 'run:6'), 'deferred', 'still off: deferred again');
SELECT pg_temp.reset_auth();
SELECT is((SELECT next_attempt_at FROM public.diseno_notice WHERE id = pg_temp.nid('R4')),
  now() + interval '10 minutes', 'the next time is capped at the 14-day deadline (10 minutes away), not one hour');
UPDATE public.diseno_school_switch SET enabled = true WHERE school_id = 919301;

-- 4d. Sealed, then the run stops before recording the answer; the release
--     right after sealing (bell final) leaves a time. On the next run the
--     email ends unknown with no second call, whatever the recheck says.
SELECT pg_temp.sealed('diseno_t_seal2', 'r5', 'pablo', 'run:7') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'R5', id FROM public.diseno_notice WHERE event_type = 'diseno_t_seal2' AND occurrence = 'r5';
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('R5'), 'run:7', 'ok'), 'send', 'run 7: the bell is sent');
SELECT is(public.diseno_notice_bell_done(pg_temp.nid('R5'), 'run:7', 'created', NULL, gen_random_uuid()), true,
  'run 7: the bell is final');
SELECT is(public.diseno_notice_release(pg_temp.nid('R5'), 'run:7'), 'pending',
  'released right after sealing, with the bell final: the row stays pending');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT next_attempt_at = now() + interval '5 minutes' AND status = 'pending' AND email_status = 'sealed'
             FROM public.diseno_notice WHERE id = pg_temp.nid('R5')),
  'its next time is set (five minutes), never empty');
SELECT pg_temp.lapse(pg_temp.nid('R5'));
UPDATE public.user_roles SET is_active = false
 WHERE user_id = pg_temp.uid('pablo') AND role_type = 'equipo_directivo' AND school_id = 919301;
SELECT pg_temp.as_service();
SELECT is(pg_temp.claim('run:8', 'diseno_t_seal2'), ARRAY[pg_temp.nid('R5')], 'run 8 claims the row');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('R5'), 'run:8', 'skipped_pref:category_off', NULL)), 'final',
  'run 8: the sealed email is final, no send');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'unknown' AND email_code = 'outcome_not_recorded' AND email_snapshot IS NULL
                  AND email_attempts = 1
             FROM public.diseno_notice WHERE id = pg_temp.nid('R5')),
  'a sealed email whose answer was never recorded ends unknown, message cleared, still one attempt');

-- ---------------------------------------------------------------------------
-- 5. Expiry (4)
-- ---------------------------------------------------------------------------
INSERT INTO nid VALUES ('X', pg_temp.enq('diseno_t_exp', 'x', 'gina', 'notice_email'));
UPDATE public.diseno_notice SET active_since = now() - interval '15 days' WHERE id = pg_temp.nid('X');
SELECT pg_temp.as_service();
SELECT pg_temp.claim('run:9', 'diseno_t_exp');
SELECT pg_temp.freeze(pg_temp.nid('X'), 'run:9');
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('X'), 'run:9', 'ok'), 'final', '15 days on: bell_begin answers final');
SELECT is(pg_temp.verdict(public.diseno_notice_email_begin(pg_temp.nid('X'), 'run:9', 'ok', pg_temp.msg('x'))), 'final',
  '15 days on: email_begin answers final');
SELECT is(public.diseno_notice_release(pg_temp.nid('X'), 'run:9'), 'closed', '15 days on: the release closes the row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bell_status = 'expired' AND email_status = 'expired' AND email_attempts = 0 AND status = 'closed'
             FROM public.diseno_notice WHERE id = pg_temp.nid('X')),
  'both channels expired, nothing attempted, row closed');

-- ---------------------------------------------------------------------------
-- 6. Seal (11)
-- ---------------------------------------------------------------------------
INSERT INTO nid VALUES ('S', pg_temp.enq('diseno_t_seal', 's', 'gina', 'notice_email'));
SELECT pg_temp.as_service();
SELECT pg_temp.claim('run:10', 'diseno_t_seal');
SELECT pg_temp.freeze(pg_temp.nid('S'), 'run:10');
SELECT throws_ok(format('SELECT public.diseno_notice_email_begin(%L, %L, %L, %L)', pg_temp.nid('S'), 'run:10', 'ok',
                        pg_temp.msg('s') - 'from'),
  '22023', 'bad_message', 'a message without its sender is refused');
SELECT throws_ok(format('SELECT public.diseno_notice_email_begin(%L, %L, %L, %L)', pg_temp.nid('S'), 'run:10', 'ok',
                        pg_temp.msg('s') || '{"bcc": "x@example.test"}'::jsonb),
  '22023', 'bad_message', 'a message with an extra key is refused');
SELECT throws_ok(format('SELECT public.diseno_notice_email_begin(%L, %L, %L, %L)', pg_temp.nid('S'), 'run:10', 'ok',
                        jsonb_set(pg_temp.msg('s'), '{html}', '42')),
  '22023', 'bad_message', 'a message whose body is not text is refused');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'pending' AND email_attempts = 0 AND email_snapshot IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('S')),
  'after the refused messages nothing is sealed');
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_begin(pg_temp.nid('S'), 'run:10', 'ok', pg_temp.msg('s')) -> 'message', pg_temp.msg('s'),
  'a complete message is sealed and returned');
SELECT pg_temp.reset_auth();
SELECT is((SELECT email_snapshot FROM public.diseno_notice WHERE id = pg_temp.nid('S')), pg_temp.msg('s'),
  'the returned message equals the stored one');
SELECT pg_temp.lapse(pg_temp.nid('S'));
SELECT pg_temp.as_service();
SELECT pg_temp.claim('run:11', 'diseno_t_seal');
SELECT is(public.diseno_notice_email_begin(pg_temp.nid('S'), 'run:11', 'ok', pg_temp.msg('other')),
  jsonb_build_object('verdict', 'final', 'message', NULL),
  'a later run is never told to send again, whatever message it brings');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'unknown' AND email_snapshot IS NULL AND email_attempts = 1
             FROM public.diseno_notice WHERE id = pg_temp.nid('S')),
  '... the email ends unknown and the other message is not stored');
SELECT throws_ok(format('UPDATE public.diseno_notice SET email_attempts = 2 WHERE id = %L', pg_temp.nid('S')),
  '23514', NULL, 'owner: a second attempt is refused by the table');
SELECT throws_ok(format($q$UPDATE public.diseno_notice SET email_status = 'sealed' WHERE id = %L$q$, pg_temp.nid('S')),
  '23514', NULL, 'owner: a sealed email without its message is refused by the table');
SELECT throws_ok(format($q$UPDATE public.diseno_notice SET email_status = 'conflict' WHERE id = %L$q$, pg_temp.nid('S')),
  '23514', NULL, 'owner: there is no retry state to put an email in');

-- ---------------------------------------------------------------------------
-- 7. Every provider answer is final (10)
-- ---------------------------------------------------------------------------
SELECT pg_temp.sealed('diseno_t_out1', 'o1', 'gina', 'run:12') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'O1', id FROM public.diseno_notice WHERE event_type = 'diseno_t_out1';
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_done(pg_temp.nid('O1'), 'run:12', 'provider_conflict', 'http_409', NULL), true,
  'a conflict (409) is recorded');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'unknown' AND email_code = 'http_409' AND email_snapshot IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('O1')),
  'a conflict ends unknown at once (no retry), message cleared');

SELECT pg_temp.sealed('diseno_t_out2', 'o2', 'gina', 'run:13') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'O2', id FROM public.diseno_notice WHERE event_type = 'diseno_t_out2';
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_done(pg_temp.nid('O2'), 'run:13', 'transport_error', 'http_503', NULL), true,
  'a transport error is recorded');
SELECT pg_temp.reset_auth();
SELECT is((SELECT email_status FROM public.diseno_notice WHERE id = pg_temp.nid('O2')), 'unknown',
  'a transport error ends unknown at once (no retry)');

SELECT pg_temp.sealed('diseno_t_out3', 'o3', 'gina', 'run:14') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'O3', id FROM public.diseno_notice WHERE event_type = 'diseno_t_out3';
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_done(pg_temp.nid('O3'), 'run:14', 'provider_rejected', 'http_422', NULL), true,
  'a definite refusal is recorded');
SELECT pg_temp.reset_auth();
SELECT is((SELECT email_status FROM public.diseno_notice WHERE id = pg_temp.nid('O3')), 'rejected',
  'a definite refusal ends rejected');

SELECT pg_temp.sealed('diseno_t_out4', 'o4', 'gina', 'run:15') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'O4', id FROM public.diseno_notice WHERE event_type = 'diseno_t_out4';
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_done(pg_temp.nid('O4'), 'run:15', 'not_configured', NULL, NULL), true,
  'a missing provider key is recorded');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT email_status = 'cancelled_after_ambiguous' AND email_code = 'not_configured' AND email_snapshot IS NULL
             FROM public.diseno_notice WHERE id = pg_temp.nid('O4')),
  'a missing provider key ends cancelled, never retried');
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_email_done(pg_temp.nid('O4'), 'run:15', 'provider_accepted', NULL, 'late'), false,
  'a second answer for a final email writes nothing');
SELECT throws_ok(format('SELECT public.diseno_notice_email_done(%L, %L, %L, NULL, NULL)', pg_temp.nid('O4'), 'run:15', 'maybe'),
  '22023', 'bad_outcome', 'an unknown outcome is refused');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 8. Bell recovery and bell error (4)
-- ---------------------------------------------------------------------------
INSERT INTO nid VALUES ('B1', pg_temp.enq('diseno_t_bell', 'b1', 'gina', 'notice'));
INSERT INTO nid VALUES ('B2', pg_temp.enq('diseno_t_bell', 'b2', 'gina', 'notice'));
SELECT pg_temp.as_service();
SELECT pg_temp.claim('run:16', 'diseno_t_bell');
SELECT pg_temp.freeze(pg_temp.nid('B1'), 'run:16');
SELECT pg_temp.freeze(pg_temp.nid('B2'), 'run:16');
SELECT pg_temp.reset_auth();
INSERT INTO public.user_notifications (id, user_id, title, idempotency_key)
VALUES ('19300000-0000-4000-8000-0000000000b1', pg_temp.uid('gina'), 'Título primero', 'd27b-key-' || pg_temp.nid('B1')::text);
SELECT pg_temp.as_service();
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('B1'), 'run:16', 'ok'), 'final',
  'the platform row with the frozen key exists: bell_begin answers final, not send');
SELECT is(public.diseno_notice_bell_begin(pg_temp.nid('B2'), 'run:16', 'ok') || ':'
          || public.diseno_notice_bell_done(pg_temp.nid('B2'), 'run:16', 'error', 'timeout', NULL)::text,
  'send:true', 'a bell error is recorded');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT bell_status = 'created' AND bell_notification_id = '19300000-0000-4000-8000-0000000000b1'::uuid
             FROM public.diseno_notice WHERE id = pg_temp.nid('B1')),
  '... and the bell is recorded as created with the platform row''s id');
SELECT ok((SELECT bell_status = 'pending' AND bell_code = 'timeout' FROM public.diseno_notice WHERE id = pg_temp.nid('B2')),
  'after an error the bell stays pending (tried again later; the platform key prevents a second row)');

-- ---------------------------------------------------------------------------
-- 9. Reactivation (7)
-- ---------------------------------------------------------------------------
-- V1: closed with bell and email expired.
INSERT INTO nid VALUES ('V1', pg_temp.enq('diseno_t_react', 'v1', 'gina', 'notice_email'));
UPDATE public.diseno_notice SET active_since = now() - interval '15 days' WHERE id = pg_temp.nid('V1');
SELECT pg_temp.as_service();
SELECT pg_temp.claim('run:17', 'diseno_t_react');
SELECT pg_temp.freeze(pg_temp.nid('V1'), 'run:17');
SELECT public.diseno_notice_bell_begin(pg_temp.nid('V1'), 'run:17', 'ok');
SELECT public.diseno_notice_email_begin(pg_temp.nid('V1'), 'run:17', 'ok', pg_temp.msg('v1'));
SELECT public.diseno_notice_release(pg_temp.nid('V1'), 'run:17');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_enqueue(919301, 1::smallint, 'diseno_t_react', 'v1', pg_temp.uid('gina'), 'notice_email',
                                       'school_directivo', '919301', '{}'::jsonb, false), NULL::uuid,
  'without reactivation a closed row is not touched');
SELECT is(public.diseno_notice_enqueue(919301, 1::smallint, 'diseno_t_react', 'v1', pg_temp.uid('gina'), 'notice_email',
                                       'school_directivo', '919301', '{}'::jsonb, true), pg_temp.nid('V1'),
  'reactivating a closed row whose channels expired returns the same row');
SELECT ok((SELECT status = 'pending' AND closed_at IS NULL AND bell_status = 'pending' AND email_status = 'pending'
                  AND reactivations = 1 AND active_since = now() AND next_attempt_at = now() AND email_attempts = 0
                  AND idempotency_key = 'd27b-key-' || pg_temp.nid('V1')::text
             FROM public.diseno_notice WHERE id = pg_temp.nid('V1')),
  'both channels pending again, 14 days restarted, reactivations 1, same frozen key');

-- V2: bell created and email accepted: never touched.
SELECT pg_temp.sealed('diseno_t_react2', 'v2', 'gina', 'run:18') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'V2', id FROM public.diseno_notice WHERE event_type = 'diseno_t_react2';
SELECT pg_temp.as_service();
SELECT public.diseno_notice_bell_begin(pg_temp.nid('V2'), 'run:18', 'ok');
SELECT public.diseno_notice_bell_done(pg_temp.nid('V2'), 'run:18', 'created', NULL, gen_random_uuid());
SELECT public.diseno_notice_email_done(pg_temp.nid('V2'), 'run:18', 'provider_accepted', NULL, 'msg-v2');
SELECT public.diseno_notice_release(pg_temp.nid('V2'), 'run:18');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_enqueue(919301, 1::smallint, 'diseno_t_react2', 'v2', pg_temp.uid('gina'), 'notice_email',
                                       'school_directivo', '919301', '{}'::jsonb, true), NULL::uuid,
  'reactivating a row whose bell was created and email accepted writes nothing');
SELECT ok((SELECT status = 'closed' AND bell_status = 'created' AND email_status = 'accepted' AND reactivations = 0
             FROM public.diseno_notice WHERE id = pg_temp.nid('V2')),
  '... it stays closed, created and accepted');

-- V3: email unknown (sealed, transport error), then bell expired.
SELECT pg_temp.sealed('diseno_t_react3', 'v3', 'gina', 'run:19') IS NOT NULL;
SELECT pg_temp.reset_auth();
INSERT INTO nid SELECT 'V3', id FROM public.diseno_notice WHERE event_type = 'diseno_t_react3';
SELECT pg_temp.as_service();
SELECT public.diseno_notice_email_done(pg_temp.nid('V3'), 'run:19', 'transport_error', NULL, NULL);
SELECT pg_temp.reset_auth();
UPDATE public.diseno_notice SET active_since = now() - interval '15 days' WHERE id = pg_temp.nid('V3');
SELECT pg_temp.as_service();
SELECT public.diseno_notice_bell_begin(pg_temp.nid('V3'), 'run:19', 'ok');
SELECT public.diseno_notice_release(pg_temp.nid('V3'), 'run:19');
SELECT pg_temp.reset_auth();
SELECT is(public.diseno_notice_enqueue(919301, 1::smallint, 'diseno_t_react3', 'v3', pg_temp.uid('gina'), 'notice_email',
                                       'school_directivo', '919301', '{}'::jsonb, true), pg_temp.nid('V3'),
  'reactivating a row with bell expired and email unknown returns it');
SELECT ok((SELECT bell_status = 'pending' AND email_status = 'unknown' AND email_attempts = 1 AND status = 'pending'
                  AND reactivations = 1
             FROM public.diseno_notice WHERE id = pg_temp.nid('V3')),
  '... only the bell comes back; the email stays unknown and is never repeated');

-- ---------------------------------------------------------------------------
-- 10. The closing CHECK (2)
-- ---------------------------------------------------------------------------
SELECT throws_ok(format($q$UPDATE public.diseno_notice SET status = 'closed', closed_at = now() WHERE id = %L$q$, pg_temp.nid('V1')),
  '23514', NULL, 'owner: a row cannot be closed while a channel is pending');
SELECT throws_ok(format($q$UPDATE public.diseno_notice SET lease_owner = 'run:x' WHERE id = %L$q$, pg_temp.nid('V1')),
  '23514', NULL, 'owner: a lease owner without a lease end is refused');

-- ---------------------------------------------------------------------------
-- 11. Deletions (4)
-- ---------------------------------------------------------------------------
INSERT INTO nid VALUES ('D1', pg_temp.enq('diseno_t_del', 'd1', 'zoe', 'notice_email'));
INSERT INTO nid VALUES ('D2', public.diseno_notice_enqueue(919302, 1::smallint, 'diseno_t_del', 'd2', pg_temp.uid('rita'),
                                                           'notice_email', 'school_directivo', '919302', '{}'::jsonb, false));
SELECT lives_ok(format('DELETE FROM public.profiles WHERE id = %L', pg_temp.uid('zoe')),
  'deleting a recipient''s profile succeeds');
SELECT is((SELECT count(*)::int FROM public.diseno_notice WHERE recipient_id = pg_temp.uid('zoe') OR id = pg_temp.nid('D1')), 0,
  '... and every ledger row of that person goes with it');
SELECT pg_temp.as_user('nora');
SELECT lives_ok('DELETE FROM public.schools WHERE id = 919302', 'an FNE admin deletes a school that has ledger rows');
SELECT pg_temp.reset_auth();
SELECT is((SELECT count(*)::int FROM public.diseno_notice WHERE school_id = 919302 OR id = pg_temp.nid('D2')), 0,
  '... and every ledger row of that school goes with it');

SELECT * FROM finish();
ROLLBACK;
