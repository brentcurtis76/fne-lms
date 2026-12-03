-- Correos kit pgTAP test, adapted from the upstream test 187-email-campaign-abtest-structure-access.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 4, part 1 — the A/B test: columns, rules, guards, grants and
-- "a campaign without A/B: nothing differs" (pgTAP). The clock is passed in.
--
-- Covers the database half of:
--   A3  the database refuses A/B on with an empty subject B, a share outside
--       1..50, a wait outside 1..72, and any A/B change once the campaign has
--       started (trigger, 22023 'email_campaigns: abtest_locked')
--   C7  a decision is whole or absent, and is never changed once taken
--       (22023 'email_campaigns: abtest_decision_final')
--   B2/D1 a send row's slice never changes; its version is set once, and a
--       rest row only to its campaign's winner
--   A7  grants and RLS: anon, a signed-in non-admin and a signed-in admin can
--       run none of the new functions; the internal ones run for nobody
--   and: a campaign without A/B starts, is claimed and is reported exactly as
--   in release 3 (no new key in any answer).
--
-- Invented people only. Writes every row it needs (also the settings row).
-- Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(150);  -- KIT: +1

\set admin_uid   '''00000000-0000-0000-0000-0000000187aa'''
\set docente_uid '''00000000-0000-0000-0000-0000000187dd'''

CREATE OR REPLACE FUNCTION pg_temp.r4_functions() RETURNS text[] AS $$
  SELECT ARRAY[
    'public.email_campaign_abtest_decide(timestamp with time zone)',
    'public.email_campaign_abtest_pick(uuid, text, uuid, timestamp with time zone)',
    'public.email_campaign_start(uuid, timestamp with time zone)',
    'public.email_campaign_claim(timestamp with time zone, integer, interval)',
    'public.email_campaign_report(uuid, timestamp with time zone)'
  ];
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.r4_internal() RETURNS text[] AS $$
  SELECT ARRAY[
    'public.email_campaign_abtest_numbers(uuid)',
    'public.email_campaign_abtest_due(uuid)',
    'public.email_campaign_abtest_settle(uuid, text, text, uuid, jsonb, timestamp with time zone)',
    'public.email_campaign_abtest_counts(uuid, text, timestamp with time zone)',
    'public.email_campaign_finish(uuid, timestamp with time zone, boolean)',
    'public.email_campaign_apply_event(text, uuid, timestamp with time zone)'
  ];
$$ LANGUAGE sql IMMUTABLE;

-- =============================================================================
-- Columns
-- =============================================================================
SELECT has_column('public', 'email_campaigns', c, 'email_campaigns.' || c || ' exists')
  FROM unnest(ARRAY['abtest_on', 'subject_b', 'preheader_b', 'content_b', 'abtest_share', 'abtest_wait_hours',
                    'abtest_winner', 'abtest_decided_how', 'abtest_decided_by', 'abtest_numbers', 'abtest_decided_at']) AS c;
SELECT has_column('public', 'email_campaign_sends', c, 'email_campaign_sends.' || c || ' exists')
  FROM unnest(ARRAY['abtest_slice', 'abtest_version']) AS c;

SELECT is(
  (SELECT string_agg(a.attname || '=' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-') || ':' || a.attnotnull::text
                     || ':' || coalesce(nullif(a.attgenerated::text, ''), '-'), ',' ORDER BY a.attname)
     FROM pg_attribute a
     LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = 'public.email_campaigns'::regclass AND a.attname IN ('abtest_on', 'abtest_share', 'abtest_wait_hours')),
  'abtest_on=false:true:-,abtest_share=10:true:-,abtest_wait_hours=4:true:-',
  'A/B off, share 10 and wait 4 by default: constant defaults, nothing generated (no table rewrite)');
SELECT is(
  (SELECT count(*)::int FROM pg_attribute a
    WHERE a.attrelid IN ('public.email_campaigns'::regclass, 'public.email_campaign_sends'::regclass)
      AND (a.attname LIKE 'abtest\_%' OR a.attname LIKE '%\_b') AND a.attnum > 0 AND NOT a.attisdropped
      AND (a.attnotnull AND NOT a.atthasdef OR a.attgenerated <> '')),
  0, 'every new column is nullable or has a constant default; none is generated');

-- =============================================================================
-- Rules: present, and none written as IN (...)
-- =============================================================================
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conname IN ('email_campaigns_content_b_check', 'email_campaigns_abtest_share_check',
                      'email_campaigns_abtest_wait_hours_check', 'email_campaigns_abtest_subject_b_check',
                      'email_campaigns_abtest_winner_check', 'email_campaigns_abtest_decided_how_check',
                      'email_campaigns_abtest_decision_shape_check', 'email_campaign_sends_abtest_slice_check',
                      'email_campaign_sends_abtest_version_check', 'email_campaign_sends_abtest_shape_check')),
  10, 'the ten A/B rules exist');
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conrelid IN ('public.email_campaigns'::regclass, 'public.email_campaign_sends'::regclass)
      AND contype = 'c' AND pg_get_constraintdef(oid) ~* '\mIN\s*\('),
  0, 'no CHECK on the campaign tables written as IN (...)');
SELECT ok(
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'email_campaign_sends_abtest_pending_idx'
            AND indexdef NOT ILIKE 'CREATE UNIQUE%'),
  'the claim''s A/B index exists (not unique)');
SELECT is(
  (SELECT string_agg(t.tgname, ',' ORDER BY t.tgname) FROM pg_trigger t
    WHERE t.tgname LIKE '%abtest\_guard' AND NOT t.tgisinternal),
  'trg_email_campaign_sends_abtest_guard,trg_email_campaigns_abtest_guard', 'the two guard triggers exist');

-- =============================================================================
-- Fixtures (as postgres)
-- =============================================================================
INSERT INTO auth.users (id, email, instance_id, aud, role) VALUES
  (:admin_uid::uuid,   'admin187@correos-prueba.invalid',   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  (:docente_uid::uuid, 'docente187@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;
-- KIT: the host's admin rule, defined for this test only (rolled back with it):
-- the admin fixture is an admin, nobody else.
CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $f$ SELECT uid IS NOT NULL AND (uid = '00000000-0000-0000-0000-0000000187aa'::uuid) $f$;

-- The one settings row, written whether or not a row exists.
INSERT INTO public.email_settings (id, daily_limit) VALUES (true, 18700)
ON CONFLICT (id) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;

CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;
CREATE OR REPLACE FUNCTION pg_temp.addr(n integer) RETURNS text AS $$
  SELECT 'p187-' || n || '@example.test';
$$ LANGUAGE sql IMMUTABLE;

INSERT INTO public.email_lists (id, name) VALUES ('18700000-0000-4000-8000-0000000000a1', 'Lista Prueba 187');
INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
SELECT pg_temp.cid(n), pg_temp.addr(n), pg_temp.addr(n), 'manual', 'manual_verified', 'nota de prueba',
       '2026-11-01 10:00+00', '2026-11-01 10:00+00'
  FROM generate_series(1, 6) AS n;
INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note, basis_recorded_at, subscribed_at)
SELECT '18700000-0000-4000-8000-0000000000a1', pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba',
       '2026-11-01 10:00+00', '2026-11-01 10:00+00'
  FROM generate_series(1, 6) AS n;

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE status IN ('pending', 'sending')), 0,
  'premise: no other campaign has rows waiting or in flight');

-- =============================================================================
-- A3: the rules refuse a bad A/B setting (nothing stored)
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES
  ('18700000-0000-4000-8000-0000000000e1', 'Asunto 187', '{18700000-0000-4000-8000-0000000000a1}');

SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_on = true WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'A3: A/B on without subject B is refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_on = true, subject_b = '   ' WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'A3: A/B on with a blank subject B is refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_share = 0 WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'A3: share 0 refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_share = 51 WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'A3: share 51 refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_wait_hours = 0 WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'A3: wait 0 hours refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_wait_hours = 73 WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'A3: wait 73 hours refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET content_b = '[1]'::jsonb WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'content B is an object or nothing');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_on = true, subject_b = 'B', abtest_winner = 'A',
                    abtest_decided_how = 'tie', abtest_decided_at = now(), abtest_numbers = '{}'
                    WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '23514', NULL, 'C7: a decision on a campaign that has not started is refused');
SELECT is((SELECT abtest_on::text || '|' || coalesce(subject_b, '-') || '|' || abtest_share || '|' || abtest_wait_hours
             FROM public.email_campaigns WHERE id = '18700000-0000-4000-8000-0000000000e1'),
  'false|-|10|4', 'A3: nothing of the refused settings was stored');

-- Before the start every A/B field may change (draft, then scheduled).
UPDATE public.email_campaigns
   SET abtest_on = true, subject_b = 'Asunto B 187', preheader_b = 'Línea B', content_b = '{"blocks": []}',
       abtest_share = 50, abtest_wait_hours = 1
 WHERE id = '18700000-0000-4000-8000-0000000000e1';
SELECT is((SELECT abtest_on::text || '|' || subject_b || '|' || abtest_share || '|' || abtest_wait_hours
             FROM public.email_campaigns WHERE id = '18700000-0000-4000-8000-0000000000e1'),
  'true|Asunto B 187|50|1', 'A2: a draft takes A/B on, subject B, share 50, wait 1');
SELECT is(public.email_campaign_schedule('18700000-0000-4000-8000-0000000000e1', '2026-12-10 12:00+00', '2026-12-10 11:00+00')->>'state',
  'scheduled', 'the A/B draft is scheduled');
UPDATE public.email_campaigns SET abtest_share = 10, abtest_wait_hours = 4 WHERE id = '18700000-0000-4000-8000-0000000000e1';
SELECT is((SELECT state || '|' || abtest_share || '|' || abtest_wait_hours FROM public.email_campaigns
            WHERE id = '18700000-0000-4000-8000-0000000000e1'),
  'scheduled|10|4', 'A2: a scheduled campaign may still change its A/B settings');

-- =============================================================================
-- A3: once started, no A/B field changes
-- =============================================================================
SELECT is((public.email_campaign_start_due('18700000-0000-4000-8000-0000000000e1', '2026-12-10 12:00+00'))->'abtest',
  '{"rest": 4, "test_a": 1, "test_b": 1}'::jsonb, 'the scheduled A/B campaign of 6 starts: 1 / 1 / 4');

SELECT throws_ok(format($q$ UPDATE public.email_campaigns SET %s WHERE id = '18700000-0000-4000-8000-0000000000e1' $q$, s),
  '22023', 'email_campaigns: abtest_locked', 'A3: after the start refused: ' || s)
  FROM unnest(ARRAY['abtest_on = false', 'subject_b = ''Otro asunto''', 'preheader_b = ''Otra línea''',
                    'content_b = NULL', 'abtest_share = 20', 'abtest_wait_hours = 8']) AS s;
SELECT is((SELECT abtest_on::text || '|' || subject_b || '|' || preheader_b || '|' || content_b::text || '|' || abtest_share || '|' || abtest_wait_hours
             FROM public.email_campaigns WHERE id = '18700000-0000-4000-8000-0000000000e1'),
  'true|Asunto B 187|Línea B|{"blocks": []}|10|4', 'A3: the started campaign kept every A/B field');

-- Other columns still change as in release 3 (the guard is only about A/B).
UPDATE public.email_campaigns SET subject = 'Asunto 187 bis' WHERE id = '18700000-0000-4000-8000-0000000000e1';
SELECT is((SELECT subject FROM public.email_campaigns WHERE id = '18700000-0000-4000-8000-0000000000e1'), 'Asunto 187 bis',
  'a write that leaves the A/B fields alone is not refused by the guard');

-- =============================================================================
-- Send rows: slice and version
-- =============================================================================
SELECT is((SELECT string_agg(DISTINCT abtest_slice || '=' || coalesce(abtest_version, '-'), ',')
             FROM public.email_campaign_sends WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1'),
  'rest=-,test_a=A,test_b=B', 'test rows carry their version; rest rows none yet');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET abtest_slice = 'rest'
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1' AND abtest_slice = 'test_a' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'a row''s slice never changes');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET abtest_version = 'B'
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1' AND abtest_slice = 'test_a' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'a test row''s version never changes');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET abtest_version = 'A'
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1' AND abtest_slice = 'rest' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'D1: a rest row cannot get a version before a winner exists');
SELECT throws_ok($$ INSERT INTO public.email_campaign_sends (campaign_id, contact_id, abtest_slice, abtest_version)
                     VALUES ('18700000-0000-4000-8000-0000000000e1', '18700000-0000-4000-8000-000000000999', 'test_a', 'B') $$,
  '23514', NULL, 'a test_a row cannot carry version B');
SELECT throws_ok($$ INSERT INTO public.email_campaign_sends (campaign_id, contact_id, abtest_slice, abtest_version)
                     VALUES ('18700000-0000-4000-8000-0000000000e1', '18700000-0000-4000-8000-000000000999', 'test_a', NULL) $$,
  '23514', NULL, 'the shape rule refuses a test_a row without a version');
SELECT throws_ok($$ INSERT INTO public.email_campaign_sends (campaign_id, contact_id, abtest_slice, abtest_version)
                     VALUES ('18700000-0000-4000-8000-0000000000e1', '18700000-0000-4000-8000-000000000999', 'test_b', NULL) $$,
  '23514', NULL, 'the shape rule refuses a test_b row without a version');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET abtest_version = NULL
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1' AND abtest_slice = 'test_a' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'the guard refuses taking a test row''s version away');
SELECT throws_ok($$ INSERT INTO public.email_campaign_sends (campaign_id, contact_id, abtest_slice, abtest_version)
                     VALUES ('18700000-0000-4000-8000-0000000000e1', '18700000-0000-4000-8000-000000000999', 'rest', 'B') $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'the guard refuses a rest row inserted with a version before any decision');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET campaign_id = '18700000-0000-4000-8000-0000000000e9'
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1' AND abtest_slice = 'rest' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'the guard refuses moving a send row of an A/B campaign to another campaign');

-- =============================================================================
-- C7: a decision is never changed
-- =============================================================================
SELECT is(public.email_campaign_abtest_pick('18700000-0000-4000-8000-0000000000e1', 'B', :admin_uid::uuid, '2026-12-10 12:01+00')->>'winner',
  'B', 'C8: the admin picks B by hand');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET abtest_version = 'A'
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e1' AND abtest_slice = 'rest' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'D1: a rest row cannot get the loser''s version (nor change its own)');
SELECT throws_ok(format($q$ UPDATE public.email_campaigns SET %s WHERE id = '18700000-0000-4000-8000-0000000000e1' $q$, s),
  '22023', 'email_campaigns: abtest_decision_final', 'C7: a decision never changes: ' || s)
  FROM unnest(ARRAY['abtest_winner = ''A''', 'abtest_decided_at = abtest_decided_at + interval ''1 hour''',
                    'abtest_decided_how = ''clicks'', abtest_decided_by = NULL', 'abtest_numbers = ''{}''']) AS s;
SELECT is((SELECT abtest_winner || '|' || abtest_decided_how || '|' || abtest_decided_by::text || '|' || abtest_decided_at::text
             FROM public.email_campaigns WHERE id = '18700000-0000-4000-8000-0000000000e1'),
  'B|hand|00000000-0000-0000-0000-0000000187aa|2026-12-10 12:01:00+00', 'C7: the stored decision is the hand pick');
SELECT throws_ok($$ UPDATE public.email_campaigns SET abtest_decided_by = NULL WHERE id = '18700000-0000-4000-8000-0000000000e1' $$,
  '22023', NULL, 'a hand pick keeps who picked');

-- =============================================================================
-- A campaign without A/B: nothing differs
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES
  ('18700000-0000-4000-8000-0000000000e2', 'Sin A/B 187', '{18700000-0000-4000-8000-0000000000a1}');
-- The A/B campaign is stopped so the claims below see only this one.
SELECT is(public.email_campaign_stop('18700000-0000-4000-8000-0000000000e1', '2026-12-10 12:02+00')->>'state', 'stopped',
  'the A/B campaign is stopped (its rows cancelled)');
SELECT is(public.email_campaign_start('18700000-0000-4000-8000-0000000000e2', '2026-12-10 13:00+00'),
  '{"ok": true, "people": 6, "started": true}'::jsonb, 'no A/B: start answers exactly as release 3');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends
            WHERE campaign_id = '18700000-0000-4000-8000-0000000000e2' AND (abtest_slice IS NOT NULL OR abtest_version IS NOT NULL)),
  0, 'no A/B: no row carries a slice or a version');
SELECT throws_ok($$ UPDATE public.email_campaign_sends SET campaign_id = '18700000-0000-4000-8000-0000000000e1'
                     WHERE campaign_id = '18700000-0000-4000-8000-0000000000e2' $$,
  '22023', 'email_campaign_sends: abtest_slice_final', 'no A/B: the guard refuses moving a send row to another campaign');

CREATE TEMP TABLE c187 (step text, c jsonb);
INSERT INTO c187 SELECT 'first', public.email_campaign_claim('2026-12-10 13:01+00', 4, interval '5 minutes');
SELECT is((SELECT string_agg(k, ',' ORDER BY k) FROM c187, jsonb_object_keys(c) AS k WHERE step = 'first'),
  'batch_key,campaign_id,closed_unknown,daily_limit,outcome,retry,rows,skipped,went_today',
  'no A/B: the claim answers with release 3''s keys only (no "version")');
SELECT is((SELECT c->>'campaign_id' || '|' || jsonb_array_length(c->'rows') FROM c187 WHERE step = 'first'),
  '18700000-0000-4000-8000-0000000000e2|4', 'no A/B: a group of 4 as asked');
INSERT INTO c187 SELECT 'retry', public.email_campaign_claim('2026-12-10 13:07+00', 4, interval '5 minutes');
SELECT is((SELECT string_agg(k, ',' ORDER BY k) FROM c187, jsonb_object_keys(c) AS k WHERE step = 'retry'),
  'batch_key,campaign_id,closed_unknown,daily_limit,outcome,retry,rows,skipped,went_today',
  'no A/B: a retry answers with release 3''s keys only');
SELECT is((SELECT (c->>'retry') || '|' || (c->>'batch_key' = (SELECT c->>'batch_key' FROM c187 WHERE step = 'first'))::text
             FROM c187 WHERE step = 'retry'), 'true|true', 'no A/B: the stale group is handed back with its key');
SELECT is((public.email_campaign_note((SELECT c->>'batch_key' FROM c187 WHERE step = 'retry'), 'accepted',
             (SELECT jsonb_agg(jsonb_build_object('send_id', r->>'send_id', 'resend_email_id', 're_187_' || (r->>'send_id')))
                FROM c187, jsonb_array_elements(c->'rows') r WHERE step = 'retry'), NULL, '2026-12-10 13:08+00'))->>'changed',
  '4', 'no A/B: the group is noted');
INSERT INTO c187 SELECT 'second', public.email_campaign_claim('2026-12-10 13:09+00', 100, interval '5 minutes');
SELECT is((SELECT jsonb_array_length(c->'rows') || '|' || (c ? 'version')::text FROM c187 WHERE step = 'second'), '2|false',
  'no A/B: the last two rows, no version key');
SELECT is((public.email_campaign_note((SELECT c->>'batch_key' FROM c187 WHERE step = 'second'), 'accepted',
             (SELECT jsonb_agg(jsonb_build_object('send_id', r->>'send_id', 'resend_email_id', 're_187_' || (r->>'send_id')))
                FROM c187, jsonb_array_elements(c->'rows') r WHERE step = 'second'), NULL, '2026-12-10 13:10+00'))->>'campaign_state',
  'sent', 'no A/B: the campaign closes as sent when nothing is left (no decision needed)');
SELECT is((SELECT string_agg(k, ',' ORDER BY k COLLATE "C") FROM jsonb_object_keys(public.email_campaign_report('18700000-0000-4000-8000-0000000000e2', '2026-12-10 14:00+00')) AS k),
  'campaign_id,cancel_reason,cancelled_at,completed_at,counts,daily_limit,ok,scheduled_at,send_started_at,state,stopped_at,target_list_ids,went_today',
  'E5: no A/B: the report has release 3''s keys only (no "abtest")');
SELECT is((public.email_campaign_report('18700000-0000-4000-8000-0000000000e2', '2026-12-10 14:00+00'))->'counts'->>'sent', '6',
  'no A/B: the report counts the rows');
SELECT is(public.email_campaign_abtest_pick('18700000-0000-4000-8000-0000000000e2', 'A', :admin_uid::uuid, '2026-12-10 14:00+00'),
  '{"ok": false, "code": "not_abtest"}'::jsonb, 'no A/B: a hand pick is refused (not_abtest)');
SELECT is(public.email_campaign_abtest_decide('2026-12-11 14:00+00'), '{"ok": true, "decided": []}'::jsonb,
  'no A/B: decide finds nothing to decide');

-- The report of the A/B campaign has every release 3 key, plus "abtest".
SELECT is((SELECT string_agg(k, ',' ORDER BY k COLLATE "C") FROM jsonb_object_keys(public.email_campaign_report('18700000-0000-4000-8000-0000000000e1', '2026-12-10 14:00+00')) AS k),
  'abtest,campaign_id,cancel_reason,cancelled_at,completed_at,counts,daily_limit,ok,scheduled_at,send_started_at,state,stopped_at,target_list_ids,went_today',
  'E1: an A/B report keeps every release 3 key and adds "abtest"');

-- =============================================================================
-- Functions: definer, search_path, grants, no default, no clock, no delete
-- =============================================================================
SELECT ok(
  (SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp'] FROM pg_proc p WHERE p.oid = f::regprocedure),
  f || ': SECURITY DEFINER, search_path = public, pg_temp'
) FROM unnest(pg_temp.r4_functions() || pg_temp.r4_internal()) AS f;

SELECT ok(
  NOT has_function_privilege('anon', f, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    AND has_function_privilege('service_role', f, 'EXECUTE'),
  f || ': EXECUTE for service_role only'
) FROM unnest(pg_temp.r4_functions()) AS f;

SELECT ok(
  NOT has_function_privilege('anon', f, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    AND NOT has_function_privilege('service_role', f, 'EXECUTE'),
  f || ': internal, EXECUTE for nobody'
) FROM unnest(pg_temp.r4_internal()) AS f;

SELECT is((SELECT p.pronargdefaults::int FROM pg_proc p WHERE p.oid = f::regprocedure), 0,
  f || ': no parameter has a default') FROM unnest(pg_temp.r4_functions() || pg_temp.r4_internal()) AS f;

SELECT is(
  (SELECT count(*)::int FROM pg_proc p
    WHERE p.oid = ANY (ARRAY(SELECT f::regprocedure::oid FROM unnest(pg_temp.r4_functions() || pg_temp.r4_internal()) AS f))
      AND p.prosrc ~* '(\mnow\s*\(|current_timestamp|clock_timestamp|statement_timestamp|transaction_timestamp|localtimestamp|\mDELETE\M)'),
  0, 'no A/B function reads the clock or deletes a row');

SELECT ok(
  NOT has_function_privilege(r, 'public.email_campaigns_abtest_guard()', 'EXECUTE')
    AND NOT has_function_privilege(r, 'public.email_campaign_sends_abtest_guard()', 'EXECUTE'),
  r || ' cannot call the guard trigger functions')
  -- KIT: service_role too (upstream keeps its EXECUTE; a trigger function is never called directly).
  FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r;

-- =============================================================================
-- Callers who are not the server
-- =============================================================================
CREATE OR REPLACE FUNCTION pg_temp.fn_call(f text) RETURNS text AS $$
  SELECT CASE
    WHEN f LIKE 'public.email_campaign_abtest_decide%' THEN
      $q$SELECT public.email_campaign_abtest_decide(now())$q$
    WHEN f LIKE 'public.email_campaign_abtest_pick%' THEN
      $q$SELECT public.email_campaign_abtest_pick('18700000-0000-4000-8000-0000000000e1'::uuid, 'A', gen_random_uuid(), now())$q$
    WHEN f LIKE 'public.email_campaign_start%' THEN
      $q$SELECT public.email_campaign_start('18700000-0000-4000-8000-0000000000e1'::uuid, now())$q$
    WHEN f LIKE 'public.email_campaign_claim%' THEN
      $q$SELECT public.email_campaign_claim(now(), 100, interval '5 minutes')$q$
    WHEN f LIKE 'public.email_campaign_report%' THEN
      $q$SELECT public.email_campaign_report('18700000-0000-4000-8000-0000000000e1'::uuid, now())$q$
    WHEN f LIKE 'public.email_campaign_abtest_numbers%' THEN
      $q$SELECT public.email_campaign_abtest_numbers('18700000-0000-4000-8000-0000000000e1'::uuid)$q$
    WHEN f LIKE 'public.email_campaign_abtest_due%' THEN
      $q$SELECT public.email_campaign_abtest_due('18700000-0000-4000-8000-0000000000e1'::uuid)$q$
    WHEN f LIKE 'public.email_campaign_abtest_settle%' THEN
      $q$SELECT public.email_campaign_abtest_settle('18700000-0000-4000-8000-0000000000e1'::uuid, 'A', 'hand', gen_random_uuid(), '{}'::jsonb, now())$q$
    WHEN f LIKE 'public.email_campaign_abtest_counts%' THEN
      $q$SELECT public.email_campaign_abtest_counts('18700000-0000-4000-8000-0000000000e1'::uuid, 'rest', now())$q$
    WHEN f LIKE 'public.email_campaign_finish%' THEN
      $q$SELECT public.email_campaign_finish('18700000-0000-4000-8000-0000000000e1'::uuid, now(), true)$q$
    ELSE
      $q$SELECT public.email_campaign_apply_event('msg_187_intruso', gen_random_uuid(), now())$q$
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

-- Signed-in admin: reads the rows (with the new columns), runs nothing.
SELECT pg_temp.as_user(:admin_uid::uuid);
SELECT isnt_empty($$ SELECT abtest_slice, abtest_version FROM public.email_campaign_sends $$, 'admin: reads send rows with slice and version');
SELECT throws_ok(pg_temp.fn_call(f), '42501', NULL, 'admin (signed in) cannot execute ' || f)
  FROM unnest(pg_temp.r4_functions() || pg_temp.r4_internal()) AS f;
RESET ROLE;

-- Signed-in non-admin.
SELECT pg_temp.as_user(:docente_uid::uuid);
SELECT is_empty($$ SELECT subject_b, abtest_winner, abtest_numbers FROM public.email_campaigns $$,
  'docente: reads no campaign (nor its A/B fields)');
SELECT is_empty($$ SELECT abtest_slice FROM public.email_campaign_sends $$, 'docente: reads no send row');
SELECT throws_ok(pg_temp.fn_call(f), '42501', NULL, 'docente cannot execute ' || f)
  FROM unnest(pg_temp.r4_functions() || pg_temp.r4_internal()) AS f;
RESET ROLE;

-- Visitor.
SELECT pg_temp.as_anon();
SELECT throws_ok($$ SELECT subject_b FROM public.email_campaigns $$, '42501', NULL, 'anon: cannot read campaigns');
SELECT throws_ok(pg_temp.fn_call(f), '42501', NULL, 'anon cannot execute ' || f)
  FROM unnest(pg_temp.r4_functions() || pg_temp.r4_internal()) AS f;
RESET ROLE;

SELECT is((SELECT abtest_winner || '|' || state FROM public.email_campaigns WHERE id = '18700000-0000-4000-8000-0000000000e1'),
  'B|stopped', 'the refused calls changed no decision and no state');

SELECT * FROM finish();
ROLLBACK;
