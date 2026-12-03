-- Correos kit pgTAP test, adapted from the upstream test 186-email-campaign-start-due.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3 — the timer's start: email_campaign_start_due starts a
-- campaign only while it is still scheduled and due (pgTAP). The clock is
-- passed in; nothing waits.
--
-- Covers migration 20261125200400 (function email_campaign_start_due):
--   * SECURITY DEFINER, fixed search_path; EXECUTE exactly as
--     email_campaign_start (service_role; not PUBLIC, anon or authenticated)
--   * the timer's order kept: the due ids are read FIRST, then the admin saves
--     other lists on one of them (it becomes a draft), then the start is
--     called for each id read: the changed one is NOT started (no send row,
--     still a draft), the control left alone and one saved with the same set
--     ARE started
--   * a draft is refused (not_scheduled), a cancelled one too
--   * a scheduled campaign not yet due is refused (not_due); at its time it
--     starts
--   * a due scheduled campaign with no list or with nobody is cancelled, with
--     the same answer as email_campaign_start
--   * already started, and not found: the same answers as email_campaign_start
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(46);

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18600000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_contact(n integer) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  VALUES (pg_temp.cid(n), 'p186-' || n || '@example.test', 'p186-' || n || '@example.test',
          'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_member(l uuid, n integer) RETURNS void AS $$
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note,
                                         basis_recorded_at, subscribed_at)
  VALUES (l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba',
          '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

-- State | scheduled time | started | cancel reason, of one campaign.
CREATE OR REPLACE FUNCTION pg_temp.snap(c uuid) RETURNS text AS $$
  SELECT row(state, scheduled_at, send_started_at, cancel_reason)::text FROM public.email_campaigns WHERE id = c;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.sends(c uuid) RETURNS integer AS $$
  SELECT count(*)::integer FROM public.email_campaign_sends WHERE campaign_id = c;
$$ LANGUAGE sql;

-- A campaign made as a draft and scheduled for 2026-12-01 12:00 through the real function.
CREATE OR REPLACE FUNCTION pg_temp.mk_scheduled(c uuid, ls uuid[]) RETURNS jsonb AS $$
  INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES (c, 'Campaña 186', ls);
  SELECT public.email_campaign_schedule(c, '2026-12-01 12:00+00', '2026-11-25 12:00+00');
$$ LANGUAGE sql;

\set LA '''18600000-0000-4000-8000-0000000001a1'''
\set LB '''18600000-0000-4000-8000-0000000001a2'''
\set LC '''18600000-0000-4000-8000-0000000001a3'''
\set LD '''18600000-0000-4000-8000-0000000001a4'''
\set T  '''2026-12-01 12:00:00+00'''
\set NOW '''2026-12-01 12:05:00+00'''

INSERT INTO public.email_lists (id, name) VALUES
  (:LA::uuid, 'Lista 186 A'),
  (:LB::uuid, 'Lista 186 B'),
  (:LC::uuid, 'Lista 186 C'),
  (:LD::uuid, 'Lista 186 D');
SELECT pg_temp.mk_contact(n) FROM generate_series(1, 4) AS n;
SELECT pg_temp.mk_member(:LA::uuid, 1);
SELECT pg_temp.mk_member(:LB::uuid, 2);
SELECT pg_temp.mk_member(:LC::uuid, 3);
SELECT pg_temp.mk_member(:LD::uuid, 4);

-- =============================================================================
-- The function and who may execute it
-- =============================================================================
SELECT has_function('public', 'email_campaign_start_due', ARRAY['uuid', 'timestamp with time zone'],
  'email_campaign_start_due(uuid, timestamptz) exists');
SELECT ok(
  (SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
     FROM pg_proc p WHERE p.oid = 'public.email_campaign_start_due(uuid, timestamp with time zone)'::regprocedure),
  'email_campaign_start_due: SECURITY DEFINER with fixed search_path = public, pg_temp');
SELECT ok(
  NOT has_function_privilege('anon', 'public.email_campaign_start_due(uuid, timestamp with time zone)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.email_campaign_start_due(uuid, timestamp with time zone)', 'EXECUTE')
    AND has_function_privilege('service_role', 'public.email_campaign_start_due(uuid, timestamp with time zone)', 'EXECUTE')
    AND (SELECT count(*) = 0 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
          WHERE p.oid = 'public.email_campaign_start_due(uuid, timestamp with time zone)'::regprocedure AND a.grantee = 0),
  'email_campaign_start_due: EXECUTE for service_role; not for PUBLIC, anon or authenticated');
SELECT is(
  (SELECT array_agg(a.grantee::regrole::text ORDER BY a.grantee::regrole::text)
     FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.oid = 'public.email_campaign_start_due(uuid, timestamp with time zone)'::regprocedure AND a.privilege_type = 'EXECUTE'),
  (SELECT array_agg(a.grantee::regrole::text ORDER BY a.grantee::regrole::text)
     FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.oid = 'public.email_campaign_start(uuid, timestamp with time zone)'::regprocedure AND a.privilege_type = 'EXECUTE'),
  'email_campaign_start_due: exactly the EXECUTE grantees of email_campaign_start');

SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000009e1', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture r1: scheduled with list A');

SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.email_campaign_start_due('18600000-0000-4000-8000-0000000009e1', '2026-12-01 12:05+00') $$,
  '42501', NULL, 'anon cannot execute email_campaign_start_due');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.email_campaign_start_due('18600000-0000-4000-8000-0000000009e1', '2026-12-01 12:05+00') $$,
  '42501', NULL, 'a signed-in user (authenticated) cannot execute email_campaign_start_due');
RESET ROLE;
SELECT is(pg_temp.snap('18600000-0000-4000-8000-0000000009e1'),
  row('scheduled'::text, :T::timestamptz, NULL::timestamptz, NULL::text)::text,
  'r1: after the refused calls it is still scheduled, not started');

SET LOCAL ROLE service_role;
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000009e1', :NOW::timestamptz),
  '{"ok": true, "started": true, "people": 1}'::jsonb,
  'service_role (the role that may execute email_campaign_start) can execute it: r1 is started');
RESET ROLE;

SELECT throws_ok($$ SELECT public.email_campaign_start_due(NULL, '2026-12-01 12:05+00') $$,
  '22023', NULL, 'no campaign id: refused as an argument error');
SELECT throws_ok($$ SELECT public.email_campaign_start_due('18600000-0000-4000-8000-0000000009e1', NULL) $$,
  '22023', NULL, 'no time: refused as an argument error');

SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-00000000ffff', :NOW::timestamptz),
  public.email_campaign_start('18600000-0000-4000-8000-00000000ffff', :NOW::timestamptz),
  'not found: the same answer as email_campaign_start');
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-00000000ffff', :NOW::timestamptz),
  '{"ok": false, "code": "campaign_not_found"}'::jsonb, 'not found: campaign_not_found');

-- =============================================================================
-- The timer's order: due ids read FIRST, then a save, then the start
-- =============================================================================
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000007e1', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture u1: scheduled with lists A and B');
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000007e2', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture u2 (control, left alone): scheduled with lists A and B');
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000007e3', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture u3: scheduled with lists A and B');

-- At 12:05 the timer reads the due campaigns (lib/correos/engine.ts, step 2).
CREATE TEMP TABLE due_186 AS
  SELECT id FROM public.email_campaigns
   WHERE id = ANY (ARRAY['18600000-0000-4000-8000-0000000007e1'::uuid, '18600000-0000-4000-8000-0000000007e2'::uuid,
                         '18600000-0000-4000-8000-0000000007e3'::uuid])
     AND state = 'scheduled' AND scheduled_at <= :NOW::timestamptz;
GRANT SELECT ON due_186 TO service_role;
SELECT is((SELECT count(*)::int FROM due_186), 3, 'the timer read all three as due');

-- Then, before its start calls, the admin saves (as the route, service_role): other lists on u1, the same set on u3.
SET LOCAL ROLE service_role;
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LC::uuid]
 WHERE id = '18600000-0000-4000-8000-0000000007e1' AND state = ANY (ARRAY['draft'::text, 'scheduled'::text]);
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LB::uuid, :LA::uuid]
 WHERE id = '18600000-0000-4000-8000-0000000007e3' AND state = ANY (ARRAY['draft'::text, 'scheduled'::text]);
RESET ROLE;
SELECT is(pg_temp.snap('18600000-0000-4000-8000-0000000007e1'),
  row('draft'::text, NULL::timestamptz, NULL::timestamptz, NULL::text)::text,
  'u1: the save with other lists took it off the schedule');

-- Then the timer's start, for each id it read, as service_role.
SET LOCAL ROLE service_role;
SELECT is((SELECT public.email_campaign_start_due(id, :NOW::timestamptz) FROM due_186 WHERE id = '18600000-0000-4000-8000-0000000007e1'),
  '{"ok": false, "code": "not_scheduled", "state": "draft"}'::jsonb,
  'u1: read as due before the save, it is refused now: not_scheduled, state draft');
SELECT is((SELECT public.email_campaign_start_due(id, :NOW::timestamptz) FROM due_186 WHERE id = '18600000-0000-4000-8000-0000000007e2'),
  '{"ok": true, "started": true, "people": 2}'::jsonb,
  'u2 (control): started, two people');
SELECT is((SELECT public.email_campaign_start_due(id, :NOW::timestamptz) FROM due_186 WHERE id = '18600000-0000-4000-8000-0000000007e3'),
  '{"ok": true, "started": true, "people": 2}'::jsonb,
  'u3: saved with the same set (other order) it is still scheduled and is started');
RESET ROLE;

SELECT is(pg_temp.sends('18600000-0000-4000-8000-0000000007e1'), 0, 'u1: no send row, nobody is mailed');
SELECT is(
  (SELECT row(state, scheduled_at, send_started_at, cancelled_at, target_list_ids)::text
     FROM public.email_campaigns WHERE id = '18600000-0000-4000-8000-0000000007e1'),
  row('draft'::text, NULL::timestamptz, NULL::timestamptz, NULL::timestamptz, ARRAY[:LC::uuid])::text,
  'u1: still a draft, never started, not cancelled, its new lists kept');
SELECT is(pg_temp.snap('18600000-0000-4000-8000-0000000007e2'),
  row('sending'::text, :T::timestamptz, :NOW::timestamptz, NULL::text)::text,
  'u2: sending, started at the time passed in');
SELECT is((SELECT array_agg(contact_id ORDER BY contact_id) FROM public.email_campaign_sends WHERE campaign_id = '18600000-0000-4000-8000-0000000007e2'),
  ARRAY[pg_temp.cid(1), pg_temp.cid(2)], 'u2: the people of lists A and B, each once');

-- =============================================================================
-- A draft and a cancelled campaign are refused
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES ('18600000-0000-4000-8000-0000000005e1', 'Borrador 186', ARRAY[:LA::uuid]);
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000005e1', :NOW::timestamptz),
  '{"ok": false, "code": "not_scheduled", "state": "draft"}'::jsonb, 'd1: a draft is refused: not_scheduled, state draft');
SELECT is(pg_temp.snap('18600000-0000-4000-8000-0000000005e1'),
  row('draft'::text, NULL::timestamptz, NULL::timestamptz, NULL::text)::text, 'd1: still a draft, not started');
SELECT is(pg_temp.sends('18600000-0000-4000-8000-0000000005e1'), 0, 'd1: no send row');

SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000005e2', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture c1: scheduled with list A');
SELECT is(public.email_campaign_cancel('18600000-0000-4000-8000-0000000005e2', '2026-11-26 12:00+00')->>'ok', 'true',
  'fixture c1: cancelled by the admin');
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000005e2', :NOW::timestamptz),
  '{"ok": false, "code": "not_scheduled", "state": "cancelled"}'::jsonb, 'c1: a cancelled campaign is refused: not_scheduled, state cancelled');
SELECT is(pg_temp.sends('18600000-0000-4000-8000-0000000005e2'), 0, 'c1: no send row');

-- =============================================================================
-- Scheduled, not yet due: refused; at its time: started
-- =============================================================================
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000006e1', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture n1: scheduled with list A');
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000006e1', '2026-12-01 11:59:59+00'),
  jsonb_build_object('ok', false, 'code', 'not_due', 'scheduled_at', :T::timestamptz),
  'n1: one second before its time: not_due');
SELECT is(row(pg_temp.snap('18600000-0000-4000-8000-0000000006e1'), pg_temp.sends('18600000-0000-4000-8000-0000000006e1'))::text,
  row(row('scheduled'::text, :T::timestamptz, NULL::timestamptz, NULL::text)::text, 0)::text,
  'n1: still scheduled, not started, no send row');
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000006e1', :T::timestamptz),
  '{"ok": true, "started": true, "people": 1}'::jsonb, 'n1: at exactly its time it is started');

-- =============================================================================
-- Due with no list or with nobody: cancelled, as email_campaign_start does
-- =============================================================================
-- No list: emptying the lists takes it off the schedule (20261125200300), so
-- the stored row is brought to "scheduled, no list" in two writes (as test 183).
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000008e1', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture z1: scheduled with list A');
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000008e2', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture z2 (twin, for email_campaign_start): scheduled with list A');
UPDATE public.email_campaigns SET target_list_ids = '{}'
 WHERE id = ANY (ARRAY['18600000-0000-4000-8000-0000000008e1'::uuid, '18600000-0000-4000-8000-0000000008e2'::uuid]);
UPDATE public.email_campaigns SET scheduled_at = :T::timestamptz
 WHERE id = ANY (ARRAY['18600000-0000-4000-8000-0000000008e1'::uuid, '18600000-0000-4000-8000-0000000008e2'::uuid]);
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000008e1', :NOW::timestamptz),
  public.email_campaign_start('18600000-0000-4000-8000-0000000008e2', :NOW::timestamptz),
  'z1: due with no list: the same answer as email_campaign_start on its twin');
SELECT is(row(pg_temp.snap('18600000-0000-4000-8000-0000000008e1'), pg_temp.sends('18600000-0000-4000-8000-0000000008e1'))::text,
  row(row('cancelled'::text, :T::timestamptz, NULL::timestamptz, 'nobody'::text)::text, 0)::text,
  'z1: cancelled (reason nobody), never started, no send row');

-- Nobody: the only person of list D leaves it before the time.
SELECT is(pg_temp.mk_scheduled('18600000-0000-4000-8000-0000000008e3', ARRAY[:LD::uuid])->>'ok', 'true',
  'fixture y1: scheduled with list D (one person)');
UPDATE public.email_list_members SET state = 'unsubscribed', unsubscribed_at = '2026-11-30 08:00+00', unsubscribed_by = 'person'
 WHERE list_id = :LD::uuid AND contact_id = pg_temp.cid(4);
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000008e3', :NOW::timestamptz),
  '{"ok": false, "code": "nobody", "cancelled": true}'::jsonb, 'y1: due with nobody: nobody, cancelled true');
SELECT is(row(pg_temp.snap('18600000-0000-4000-8000-0000000008e3'), pg_temp.sends('18600000-0000-4000-8000-0000000008e3'))::text,
  row(row('cancelled'::text, :T::timestamptz, NULL::timestamptz, 'nobody'::text)::text, 0)::text,
  'y1: cancelled (reason nobody), never started, no send row');

-- =============================================================================
-- Already started: the answer of email_campaign_start, nothing changes
-- =============================================================================
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000007e2', '2026-12-01 12:06+00'),
  public.email_campaign_start('18600000-0000-4000-8000-0000000007e2', '2026-12-01 12:06+00'),
  'u2 started: the same answer as email_campaign_start');
SELECT is(public.email_campaign_start_due('18600000-0000-4000-8000-0000000007e2', '2026-12-01 12:06+00'),
  '{"ok": true, "started": false, "already_started": true, "state": "sending", "people": 2}'::jsonb,
  'u2 started: already_started, state sending, two people');
SELECT is(row(pg_temp.snap('18600000-0000-4000-8000-0000000007e2'), pg_temp.sends('18600000-0000-4000-8000-0000000007e2'))::text,
  row(row('sending'::text, :T::timestamptz, :NOW::timestamptz, NULL::text)::text, 2)::text,
  'u2: unchanged, still two send rows');

SELECT * FROM finish();
ROLLBACK;
