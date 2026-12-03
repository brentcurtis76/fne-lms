-- Correos kit pgTAP test, adapted from the upstream test 179-email-campaign-structure-access.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3, part 1 — structure, rules and access of the sending
-- columns, the view email_mailable_members and the sending functions
-- (migrations 20261125200000 and 20261125200100). pgTAP, same style as 041.
--
-- Covers the database half of:
--   K3  rules as column::text = ANY (ARRAY[...]), none as IN (...); the old
--       status rules are untouched; the full release-3 state lists live in the
--       `state` columns, which a trigger keeps equal to their expression (a
--       writer cannot make them differ; supabase/tests/183)
--   W5  a visitor, a signed-in non-admin (docente) and a signed-in admin
--       execute none of the new functions and read none of the new view;
--       the non-admin reads zero rows of the campaign tables (rows present);
--       every function is SECURITY DEFINER with search_path = public, pg_temp,
--       EXECUTE for service_role only (internal helpers: for nobody), no
--       parameter default
--   R2  one Resend email id belongs to one send row (unique, partial)
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(198);

\set admin_uid   '''00000000-0000-0000-0000-0000000179aa'''
\set docente_uid '''00000000-0000-0000-0000-0000000179dd'''

CREATE OR REPLACE FUNCTION pg_temp.r3_functions() RETURNS text[] AS $$
  SELECT ARRAY[
    'public.email_campaign_audience_count(uuid[], timestamp with time zone)',
    'public.email_campaign_schedule(uuid, timestamp with time zone, timestamp with time zone)',
    'public.email_campaign_cancel(uuid, timestamp with time zone)',
    'public.email_campaign_start(uuid, timestamp with time zone)',
    'public.email_campaign_claim(timestamp with time zone, integer, interval)',
    'public.email_campaign_note(text, text, jsonb, text, timestamp with time zone)',
    'public.email_campaign_stop(uuid, timestamp with time zone)',
    'public.email_campaign_complete_if_done(uuid, timestamp with time zone)',
    'public.email_campaign_webhook_event(text, text, text, timestamp with time zone, jsonb, boolean, timestamp with time zone)',
    'public.email_campaign_note_unsubscribe(uuid, uuid, timestamp with time zone)',
    'public.email_campaign_report(uuid, timestamp with time zone)',
    'public.email_settings_set_daily_limit(integer, timestamp with time zone)'
  ];
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.r3_internal() RETURNS text[] AS $$
  SELECT ARRAY[
    'public.email_campaign_day_count(timestamp with time zone)',
    'public.email_campaign_group_rows(text)',
    'public.email_campaign_finish(uuid, timestamp with time zone, boolean)',
    'public.email_campaign_apply_event(text, uuid, timestamp with time zone)',
    'public.email_campaign_block_contact(uuid, text, timestamp with time zone)'
  ];
$$ LANGUAGE sql IMMUTABLE;

-- =============================================================================
-- Columns
-- =============================================================================
SELECT has_column('public', 'email_campaigns', c, 'email_campaigns.' || c || ' exists')
  FROM unnest(ARRAY['target_list_ids', 'scheduled_at', 'stopped_at', 'cancelled_at', 'state']) AS c;
SELECT has_column('public', 'email_campaign_sends', c, 'email_campaign_sends.' || c || ' exists')
  FROM unnest(ARRAY['first_try_at', 'skip_reason', 'skipped_at', 'unknown_at', 'cancelled_at', 'bounce_permanent', 'state']) AS c;
SELECT has_column('public', 'email_webhook_events', c, 'email_webhook_events.' || c || ' exists')
  FROM unnest(ARRAY['applied_at', 'send_id', 'bounce_permanent']) AS c;

SELECT col_not_null('public', 'email_campaigns', 'target_list_ids', 'target_list_ids is NOT NULL');
SELECT is(
  (SELECT pg_get_expr(d.adbin, d.adrelid) FROM pg_attrdef d
     JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
    WHERE d.adrelid = 'public.email_campaigns'::regclass AND a.attname = 'target_list_ids'),
  '''{}''::uuid[]', 'target_list_ids defaults to no list');

SELECT is(
  (SELECT string_agg(c.relname || '.' || a.attname || '=' || coalesce(nullif(a.attgenerated::text, ''), '-')
                     || ':' || a.attnotnull::text || ':' || t.tgname, ',' ORDER BY c.relname)
     FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_trigger t ON t.tgrelid = c.oid AND t.tgname LIKE '%zz\_state'
    WHERE c.relname IN ('email_campaigns', 'email_campaign_sends') AND c.relnamespace = 'public'::regnamespace
      AND a.attname = 'state'),
  'email_campaign_sends.state=-:true:trg_email_campaign_sends_zz_state,email_campaigns.state=-:true:trg_email_campaigns_zz_state',
  'both state columns are plain NOT NULL columns kept by their zz_state trigger (not generated: no table rewrite)'
);

-- No A/B column (release 4).
SELECT is(
  (SELECT count(*)::int FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name IN ('email_campaigns', 'email_campaign_sends')
      AND (column_name ILIKE '%variant%' OR column_name ILIKE '%ab\_%' OR column_name ILIKE '%split%')),
  0, 'no A/B column on campaigns or sends');

-- Nothing personal is copied: no token column on send rows.
SELECT hasnt_column('public', 'email_campaign_sends', 'unsubscribe_token', 'send rows hold no unsubscribe token');

-- =============================================================================
-- Rules
-- =============================================================================
SELECT is(
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'email_campaigns_status_check'),
  'CHECK ((status = ANY (ARRAY[''draft''::text, ''sending''::text, ''sent''::text, ''sent_with_errors''::text])))',
  'the live campaign status rule is untouched');
SELECT is(
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'email_campaign_sends_status_check'),
  'CHECK ((status = ANY (ARRAY[''pending''::text, ''sending''::text, ''sent''::text, ''failed''::text, ''skipped''::text])))',
  'the live send status rule is untouched');
SELECT is(
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'email_campaigns_state_check'),
  'CHECK ((state = ANY (ARRAY[''draft''::text, ''scheduled''::text, ''sending''::text, ''sent''::text, ''sent_with_errors''::text, ''stopped''::text, ''cancelled''::text])))',
  'campaign state: exactly draft, scheduled, sending, sent, sent_with_errors, stopped, cancelled');
SELECT is(
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'email_campaign_sends_state_check'),
  'CHECK ((state = ANY (ARRAY[''pending''::text, ''sending''::text, ''sent''::text, ''failed''::text, ''skipped''::text, ''unknown''::text, ''cancelled''::text])))',
  'send state: exactly pending, sending, sent, failed, skipped, unknown, cancelled');
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conrelid IN ('public.email_campaigns'::regclass, 'public.email_campaign_sends'::regclass, 'public.email_webhook_events'::regclass)
      AND contype = 'c' AND pg_get_constraintdef(oid) ~* '\mIN\s*\('),
  0, 'no CHECK on the campaign tables written as IN (...)');
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conname IN ('email_campaigns_state_check', 'email_campaigns_cancelled_shape_check',
                      'email_campaigns_stopped_shape_check', 'email_campaign_sends_state_check',
                      'email_campaign_sends_skip_reason_check', 'email_campaign_sends_skip_shape_check',
                      'email_campaign_sends_cancelled_shape_check', 'email_campaign_sends_unknown_shape_check')),
  8, 'the eight new rules exist');

SELECT ok(
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'email_campaign_sends_resend_email_id_key'
            AND indexdef ILIKE 'CREATE UNIQUE INDEX%(resend_email_id) WHERE (resend_email_id IS NOT NULL)'),
  'UNIQUE partial index on email_campaign_sends.resend_email_id');
SELECT is(
  (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public'
      AND indexname IN ('email_campaigns_state_started_idx', 'email_campaign_sends_batch_key_idx',
                        'email_campaign_sends_pending_idx', 'email_campaign_sends_in_flight_idx',
                        'email_campaign_sends_first_try_idx', 'email_webhook_events_kept_idx')),
  6, 'the six working indexes exist');

-- =============================================================================
-- Fixtures (as postgres)
-- =============================================================================
INSERT INTO auth.users (id, email, instance_id, aud, role) VALUES
  (:admin_uid::uuid,   'admin179@correos-prueba.invalid',   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (:docente_uid::uuid, 'docente179@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;
-- KIT: the host's admin rule, defined for this test only (rolled back with it):
-- the admin fixture is an admin, nobody else.
CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $f$ SELECT uid IS NOT NULL AND (uid = '00000000-0000-0000-0000-0000000179aa'::uuid) $f$;

-- The one settings row, with an invented limit. Written whether or not a row exists, so the
-- test does not rely on the row a migration seeds (the release rehearsal runs the tests on a
-- database without seeded rows); W5 below compares with exactly this row.
INSERT INTO public.email_settings (id, daily_limit) VALUES (true, 179)
ON CONFLICT (id) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;

INSERT INTO public.email_lists (id, name) VALUES ('17900000-0000-4000-8000-0000000000a1', 'Lista Prueba 179');
INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
VALUES ('17900000-0000-4000-8000-0000000000c1', 'ana179@example.test', 'ana179@example.test',
        'manual', 'manual_verified', 'nota', now(), now()),
       ('17900000-0000-4000-8000-0000000000c2', 'beto179@example.test', 'beto179@example.test',
        'manual', 'manual_verified', 'nota', now(), now());
INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note, basis_recorded_at, subscribed_at)
VALUES ('17900000-0000-4000-8000-0000000000a1', '17900000-0000-4000-8000-0000000000c1',
        'subscribed', 'manual', 'manual_verified', 'nota', now(), now());

-- Campaigns in every stored shape, and what `state` says of each.
INSERT INTO public.email_campaigns (id, subject, status, scheduled_at, stopped_at, cancelled_at, send_started_at, target_list_ids) VALUES
  ('17900000-0000-4000-8000-0000000000e1', 'Borrador', 'draft', NULL, NULL, NULL, NULL, '{}'),
  ('17900000-0000-4000-8000-0000000000e2', 'Programada', 'draft', '2026-12-01 10:00+00', NULL, NULL, NULL, '{}'),
  ('17900000-0000-4000-8000-0000000000e3', 'Cancelada', 'draft', '2026-12-01 10:00+00', NULL, '2026-11-30 10:00+00', NULL, '{}'),
  ('17900000-0000-4000-8000-0000000000e4', 'Enviando', 'sending', NULL, NULL, NULL, '2026-11-30 10:00+00', '{17900000-0000-4000-8000-0000000000a1}'),
  ('17900000-0000-4000-8000-0000000000e5', 'Detenida', 'sending', NULL, '2026-11-30 11:00+00', NULL, '2026-11-30 10:00+00', '{}'),
  ('17900000-0000-4000-8000-0000000000e6', 'Enviada', 'sent', NULL, NULL, NULL, '2026-11-30 10:00+00', '{}');

SELECT is(
  (SELECT string_agg(subject || '=' || state, ',' ORDER BY id) FROM public.email_campaigns
    WHERE id::text LIKE '17900000-%'),
  'Borrador=draft,Programada=scheduled,Cancelada=cancelled,Enviando=sending,Detenida=stopped,Enviada=sent',
  'campaign state follows status and the stamps');

INSERT INTO public.email_campaign_sends (id, campaign_id, contact_id, status, unknown_at, cancelled_at, skip_reason) VALUES
  ('17900000-0000-4000-8000-0000000000f1', '17900000-0000-4000-8000-0000000000e4', '17900000-0000-4000-8000-0000000000c1', 'pending', NULL, NULL, NULL),
  ('17900000-0000-4000-8000-0000000000f2', '17900000-0000-4000-8000-0000000000e5', '17900000-0000-4000-8000-0000000000c1', 'failed', '2026-11-30 12:00+00', NULL, NULL),
  ('17900000-0000-4000-8000-0000000000f3', '17900000-0000-4000-8000-0000000000e6', '17900000-0000-4000-8000-0000000000c1', 'skipped', NULL, '2026-11-30 12:00+00', NULL),
  ('17900000-0000-4000-8000-0000000000f4', '17900000-0000-4000-8000-0000000000e6', '17900000-0000-4000-8000-0000000000c2', 'skipped', NULL, NULL, 'blocked');

SELECT is(
  (SELECT string_agg(state, ',' ORDER BY id) FROM public.email_campaign_sends WHERE id::text LIKE '17900000-%'),
  'pending,unknown,cancelled,skipped',
  'send state follows status and the stamps');

-- A writer cannot set state: the zz_state trigger replaces the value it gives.
UPDATE public.email_campaigns SET state = 'sending' WHERE id = '17900000-0000-4000-8000-0000000000e1';
UPDATE public.email_campaign_sends SET state = 'sent' WHERE id = '17900000-0000-4000-8000-0000000000f1';
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '17900000-0000-4000-8000-0000000000e1'), 'draft',
  'campaign state cannot be written (a draft given state sending stays draft)');
SELECT is((SELECT state FROM public.email_campaign_sends WHERE id = '17900000-0000-4000-8000-0000000000f1'), 'pending',
  'send state cannot be written (a pending row given state sent stays pending)');
SELECT throws_ok($$ UPDATE public.email_campaigns SET status = 'scheduled' WHERE id = '17900000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'stored status still refuses the new words (read state instead)');
SELECT throws_ok($$ UPDATE public.email_campaigns SET cancelled_at = now() WHERE id = '17900000-0000-4000-8000-0000000000e4' $$,
  '23514', NULL, 'a started campaign cannot be cancelled');
SELECT throws_ok($$ UPDATE public.email_campaigns SET stopped_at = now() WHERE id = '17900000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'a campaign that never started cannot be stopped');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET skip_reason = 'porque_si', status = 'skipped' WHERE id = '17900000-0000-4000-8000-0000000000f1' $$,
  '23514', NULL, 'skip reason outside the list is refused');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET skip_reason = 'policy' WHERE id = '17900000-0000-4000-8000-0000000000f1' $$,
  '23514', NULL, 'a skip reason on a row that is not skipped is refused');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET unknown_at = now() WHERE id = '17900000-0000-4000-8000-0000000000f1' $$,
  '23514', NULL, 'unknown only on a closed (stored failed) row');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET cancelled_at = now() WHERE id = '17900000-0000-4000-8000-0000000000f1' $$,
  '23514', NULL, 'cancelled only on a closed (stored skipped) row');

UPDATE public.email_campaign_sends SET resend_email_id = 're_179_one' WHERE id = '17900000-0000-4000-8000-0000000000f2';
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET resend_email_id = 're_179_one' WHERE id = '17900000-0000-4000-8000-0000000000f3' $$,
  '23505', NULL, 'R2: one Resend email id belongs to one send row');

-- =============================================================================
-- The view: who would be mailed
-- =============================================================================
SELECT ok(
  (SELECT 'security_invoker=true' = ANY (c.reloptions) FROM pg_class c WHERE c.oid = 'public.email_mailable_members'::regclass),
  'email_mailable_members: security_invoker = true');

CREATE OR REPLACE FUNCTION pg_temp.acl_entries(obj text, grantee_oid oid) RETURNS text AS $$
  SELECT coalesce(string_agg(e, ', ' ORDER BY e), '(none)')
    FROM (
      SELECT DISTINCT a.privilege_type || CASE WHEN a.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END AS e
        FROM pg_class c
        CROSS JOIN LATERAL aclexplode(c.relacl) a
       WHERE c.oid = obj::regclass AND a.grantee = grantee_oid
    ) s;
$$ LANGUAGE sql STABLE;

SELECT is(pg_temp.acl_entries('public.email_mailable_members', 'anon'::regrole::oid), '(none)', 'view / anon: nothing');
SELECT is(pg_temp.acl_entries('public.email_mailable_members', 'authenticated'::regrole::oid), '(none)', 'view / authenticated: nothing (admins included)');
SELECT is(pg_temp.acl_entries('public.email_mailable_members', 0::oid), '(none)', 'view / PUBLIC: nothing');
SELECT is(pg_temp.acl_entries('public.email_mailable_members', 'service_role'::regrole::oid), 'SELECT', 'view / service_role: SELECT only');

-- The five live tables keep their posture (RLS on, admin SELECT only).
SELECT tests.rls_enabled('public', tbl)
  FROM unnest(ARRAY['email_contacts', 'email_campaigns', 'email_campaign_sends', 'email_suppression', 'email_webhook_events']) AS tbl;
SELECT is(pg_temp.acl_entries('public.' || tbl, 'authenticated'::regrole::oid), 'SELECT', tbl || ' / authenticated: exactly SELECT')
  FROM unnest(ARRAY['email_campaigns', 'email_campaign_sends', 'email_webhook_events', 'email_settings']) AS tbl;
SELECT is(pg_temp.acl_entries('public.' || tbl, 'anon'::regrole::oid), '(none)', tbl || ' / anon: nothing')
  FROM unnest(ARRAY['email_campaigns', 'email_campaign_sends', 'email_webhook_events', 'email_settings']) AS tbl;
SELECT is(
  (SELECT coalesce(string_agg(p.policyname || '|' || p.cmd, '; ' ORDER BY p.policyname), '(none)')
     FROM pg_policies p
    WHERE p.permissive = 'PERMISSIVE' AND p.schemaname = 'public' AND p.tablename = tbl),
  tbl || '_admin_select|SELECT',
  tbl || ': still exactly one permissive policy, admin SELECT')
  FROM unnest(ARRAY['email_campaigns', 'email_campaign_sends', 'email_webhook_events', 'email_settings']) AS tbl;

-- =============================================================================
-- Functions
-- =============================================================================
SELECT ok(
  (SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p WHERE p.oid = f::regprocedure),
  f || ': SECURITY DEFINER, search_path = public, pg_temp'
) FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f;

SELECT ok(
  NOT has_function_privilege('anon', f, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    AND has_function_privilege('service_role', f, 'EXECUTE'),
  f || ': EXECUTE for service_role only'
) FROM unnest(pg_temp.r3_functions()) AS f;

SELECT ok(
  NOT has_function_privilege('anon', f, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    AND NOT has_function_privilege('service_role', f, 'EXECUTE'),
  f || ': internal, EXECUTE for nobody'
) FROM unnest(pg_temp.r3_internal()) AS f;

SELECT is(
  (SELECT count(*)::int FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.oid = f::regprocedure AND a.grantee = 0),
  0, f || ': no PUBLIC EXECUTE entry'
) FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f;

SELECT is((SELECT p.pronargdefaults::int FROM pg_proc p WHERE p.oid = f::regprocedure), 0,
  f || ': no parameter has a default') FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f;

-- None reads the clock for a rule: no now(), current_timestamp, clock_timestamp
-- or statement_timestamp in any body.
SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.oid = ANY (ARRAY(SELECT f::regprocedure::oid FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f))
      AND p.prosrc ~* '(\mnow\s*\(|current_timestamp|clock_timestamp|statement_timestamp|transaction_timestamp|localtimestamp)'),
  0, 'no sending function reads the clock: the time is always p_now');

-- None deletes a row.
SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.oid = ANY (ARRAY(SELECT f::regprocedure::oid FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f))
      AND p.prosrc ~* '\mDELETE\M'),
  0, 'no sending function deletes a row');

-- =============================================================================
-- Callers who are not the server
-- =============================================================================
CREATE OR REPLACE FUNCTION pg_temp.fn_call(f text) RETURNS text AS $$
  SELECT CASE
    WHEN f LIKE 'public.email_campaign_audience_count%' THEN
      $q$SELECT public.email_campaign_audience_count(ARRAY['17900000-0000-4000-8000-0000000000a1'::uuid], now())$q$
    WHEN f LIKE 'public.email_campaign_schedule%' THEN
      $q$SELECT public.email_campaign_schedule('17900000-0000-4000-8000-0000000000e1'::uuid, now() + interval '1 day', now())$q$
    WHEN f LIKE 'public.email_campaign_cancel%' THEN
      $q$SELECT public.email_campaign_cancel('17900000-0000-4000-8000-0000000000e2'::uuid, now())$q$
    WHEN f LIKE 'public.email_campaign_start%' THEN
      $q$SELECT public.email_campaign_start('17900000-0000-4000-8000-0000000000e1'::uuid, now())$q$
    WHEN f LIKE 'public.email_campaign_claim%' THEN
      $q$SELECT public.email_campaign_claim(now(), 100, interval '5 minutes')$q$
    WHEN f LIKE 'public.email_campaign_note_unsubscribe%' THEN
      $q$SELECT public.email_campaign_note_unsubscribe('17900000-0000-4000-8000-0000000000f1'::uuid, gen_random_uuid(), now())$q$
    WHEN f LIKE 'public.email_campaign_note%' THEN
      $q$SELECT public.email_campaign_note('correos-x', 'refused', NULL, 'x', now())$q$
    WHEN f LIKE 'public.email_campaign_stop%' THEN
      $q$SELECT public.email_campaign_stop('17900000-0000-4000-8000-0000000000e4'::uuid, now())$q$
    WHEN f LIKE 'public.email_campaign_complete_if_done%' THEN
      $q$SELECT public.email_campaign_complete_if_done('17900000-0000-4000-8000-0000000000e4'::uuid, now())$q$
    WHEN f LIKE 'public.email_campaign_webhook_event%' THEN
      $q$SELECT public.email_campaign_webhook_event('msg_179_intruso', 'complained', 're_179_one', now(), '{}'::jsonb, NULL, now())$q$
    WHEN f LIKE 'public.email_campaign_report%' THEN
      $q$SELECT public.email_campaign_report('17900000-0000-4000-8000-0000000000e4'::uuid, now())$q$
    WHEN f LIKE 'public.email_settings_set_daily_limit%' THEN
      $q$SELECT public.email_settings_set_daily_limit(999999, now())$q$
    WHEN f LIKE 'public.email_campaign_day_count%' THEN
      $q$SELECT public.email_campaign_day_count(now())$q$
    WHEN f LIKE 'public.email_campaign_group_rows%' THEN
      $q$SELECT public.email_campaign_group_rows('correos-x')$q$
    WHEN f LIKE 'public.email_campaign_finish%' THEN
      $q$SELECT public.email_campaign_finish('17900000-0000-4000-8000-0000000000e4'::uuid, now(), true)$q$
    WHEN f LIKE 'public.email_campaign_apply_event%' THEN
      $q$SELECT public.email_campaign_apply_event('msg_179_intruso', '17900000-0000-4000-8000-0000000000f1'::uuid, now())$q$
    ELSE
      $q$SELECT public.email_campaign_block_contact('17900000-0000-4000-8000-0000000000c1'::uuid, 'complaint', now())$q$
  END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.as_user(uid uuid) RETURNS void AS $$
BEGIN
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION pg_temp.as_anon() RETURNS void AS $$
BEGIN
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION pg_temp.as_user(uuid), pg_temp.as_anon(), pg_temp.fn_call(text) TO anon, authenticated;

-- Signed-in admin: reads the tables, runs nothing, reads not the view.
SELECT pg_temp.as_user(:admin_uid::uuid);
SELECT isnt_empty($$ SELECT 1 FROM public.email_campaign_sends $$, 'admin: reads send rows');
SELECT throws_ok($$ SELECT 1 FROM public.email_mailable_members $$, '42501', NULL, 'admin: cannot read the view');
SELECT throws_ok(pg_temp.fn_call(f), '42501', NULL, 'admin (signed in) cannot execute ' || f)
  FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f;
RESET ROLE;

-- Signed-in non-admin.
SELECT pg_temp.as_user(:docente_uid::uuid);
SELECT is_empty(format('SELECT 1 FROM public.%I', tbl), 'docente / ' || tbl || ': reads 0 rows (rows present)')
  FROM unnest(ARRAY['email_campaigns', 'email_campaign_sends', 'email_settings']) AS tbl;
SELECT throws_ok($$ SELECT 1 FROM public.email_mailable_members $$, '42501', NULL, 'docente: cannot read the view');
SELECT throws_ok(pg_temp.fn_call(f), '42501', NULL, 'docente cannot execute ' || f)
  FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f;
RESET ROLE;

-- Visitor.
SELECT pg_temp.as_anon();
SELECT throws_ok(format('SELECT 1 FROM public.%I', tbl), '42501', NULL, 'anon / ' || tbl || ': SELECT denied')
  FROM unnest(ARRAY['email_campaigns', 'email_campaign_sends', 'email_webhook_events', 'email_settings', 'email_mailable_members']) AS tbl;
SELECT throws_ok(pg_temp.fn_call(f), '42501', NULL, 'anon cannot execute ' || f)
  FROM unnest(pg_temp.r3_functions() || pg_temp.r3_internal()) AS f;
RESET ROLE;

-- Nothing the refused calls could have done happened.
SELECT is((SELECT string_agg(id::text || '=' || daily_limit, ',' ORDER BY id) FROM public.email_settings), 'true=179',
  'W5: the refused calls changed no setting (still the one row, limit 179)');
SELECT is((SELECT count(*)::int FROM public.email_webhook_events WHERE svix_id = 'msg_179_intruso'), 0, 'W5: the refused calls stored no event');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '17900000-0000-4000-8000-0000000000e4'), 'sending', 'W5: the refused calls stopped nothing');
SELECT is((SELECT count(*)::int FROM public.email_suppression
            WHERE email_hash = public.email_address_fingerprint('ana179@example.test')), 0, 'W5: the refused calls blocked nobody');

SELECT * FROM finish();
ROLLBACK;
