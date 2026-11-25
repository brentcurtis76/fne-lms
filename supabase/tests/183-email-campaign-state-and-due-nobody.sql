-- =============================================================================
-- Correos release 3, part 1, first send-back — (a) the generated `state`
-- columns read exactly as before their re-spelling, and (b) a scheduled
-- campaign that comes due with nobody to mail (or no list left) is cancelled
-- with the reason `nobody` instead of waiting for ever (pgTAP).
--
-- (a) The two `state` expressions in 20261125200000 were re-spelled (nested
--     CASE WHEN x IS NULL ...) so the publisher's static reading does not take
--     them for required columns without a default. Below, every combination of
--     stored status and stamps that the rules allow is written into the real
--     tables, and the stored `state` is compared with the EARLIER expression,
--     written out here by hand (the text of the first build, 3b032b268):
--       campaigns: CASE WHEN cancelled_at IS NOT NULL THEN 'cancelled'
--                       WHEN stopped_at IS NOT NULL THEN 'stopped'
--                       WHEN status = 'draft' AND scheduled_at IS NOT NULL
--                         THEN 'scheduled'
--                       ELSE status END
--       sends:     CASE WHEN cancelled_at IS NOT NULL THEN 'cancelled'
--                       WHEN unknown_at IS NOT NULL THEN 'unknown'
--                       ELSE status END
--     The combinations include every one tests 179-182 use.
-- (b) email_campaign_start on a scheduled campaign whose time has come and
--     with nobody mailable or no list: cancelled (final), cancel_reason
--     nobody, answer {ok:false, code, cancelled:true}, no send row; people who
--     join later and a later start change nothing. email_campaign_cancel sets
--     by_admin. email_campaign_report returns cancel_reason. A draft with
--     nobody is only refused and stays a draft.
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(51);

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_contact(n integer) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  VALUES (pg_temp.cid(n), 'p183-' || n || '@example.test', 'p183-' || n || '@example.test',
          'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_member(l uuid, n integer) RETURNS void AS $$
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note,
                                         basis_recorded_at, subscribed_at)
  VALUES (l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba',
          '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

-- The earlier expressions, word for word (see the header).
CREATE OR REPLACE FUNCTION pg_temp.old_campaign_state(status text, scheduled_at timestamptz,
                                                      stopped_at timestamptz, cancelled_at timestamptz)
RETURNS text AS $$
  SELECT CASE
           WHEN cancelled_at IS NOT NULL THEN 'cancelled'::text
           WHEN stopped_at IS NOT NULL THEN 'stopped'::text
           WHEN status = 'draft'::text AND scheduled_at IS NOT NULL THEN 'scheduled'::text
           ELSE status
         END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.old_send_state(status text, unknown_at timestamptz, cancelled_at timestamptz)
RETURNS text AS $$
  SELECT CASE
           WHEN cancelled_at IS NOT NULL THEN 'cancelled'::text
           WHEN unknown_at IS NOT NULL THEN 'unknown'::text
           ELSE status
         END;
$$ LANGUAGE sql IMMUTABLE;

-- =============================================================================
-- (a) Campaign state: every combination the rules allow
-- status x scheduled_at x stopped_at x cancelled_at x send_started_at, each
-- stamp NULL or set; the rules allow 26 of the 64 (stopped needs started;
-- cancelled needs draft and not started).
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, status, scheduled_at, stopped_at, cancelled_at, send_started_at)
SELECT ('18300000-0000-4000-8000-0000000a' || lpad(row_number() OVER ()::text, 4, '0'))::uuid,
       'Combinación ' || st || ' ' || sc::int || sp::int || ca::int || ss::int,
       st,
       CASE WHEN sc THEN '2026-12-01 10:00+00'::timestamptz END,
       CASE WHEN sp THEN '2026-12-01 11:00+00'::timestamptz END,
       CASE WHEN ca THEN '2026-11-30 10:00+00'::timestamptz END,
       CASE WHEN ss THEN '2026-12-01 10:30+00'::timestamptz END
  FROM unnest(ARRAY['draft', 'sending', 'sent', 'sent_with_errors']) AS st
 CROSS JOIN unnest(ARRAY[false, true]) AS sc
 CROSS JOIN unnest(ARRAY[false, true]) AS sp
 CROSS JOIN unnest(ARRAY[false, true]) AS ca
 CROSS JOIN unnest(ARRAY[false, true]) AS ss
 WHERE (NOT sp OR ss)
   AND (NOT ca OR (st = 'draft' AND NOT ss));

SELECT is((SELECT count(*)::int FROM public.email_campaigns WHERE id::text LIKE '18300000-0000-4000-8000-0000000a%'), 26,
  'state (campaigns): the 26 combinations the rules allow are stored');
SELECT is(
  (SELECT count(*)::int FROM public.email_campaigns
    WHERE id::text LIKE '18300000-0000-4000-8000-0000000a%'
      AND state IS DISTINCT FROM pg_temp.old_campaign_state(status, scheduled_at, stopped_at, cancelled_at)),
  0, 'state (campaigns): every combination reads as the earlier expression');
SELECT is(
  (SELECT string_agg(DISTINCT state, ',' ORDER BY state) FROM public.email_campaigns
    WHERE id::text LIKE '18300000-0000-4000-8000-0000000a%'),
  'cancelled,draft,scheduled,sending,sent,sent_with_errors,stopped',
  'state (campaigns): all seven values occur');
-- The six shapes test 179 uses, one by one.
SELECT is(
  (SELECT string_agg(state, ',' ORDER BY k) FROM (
     SELECT 1 AS k, state FROM public.email_campaigns WHERE subject = 'Combinación draft 0000'
     UNION ALL SELECT 2, state FROM public.email_campaigns WHERE subject = 'Combinación draft 1000'
     UNION ALL SELECT 3, state FROM public.email_campaigns WHERE subject = 'Combinación draft 1010'
     UNION ALL SELECT 4, state FROM public.email_campaigns WHERE subject = 'Combinación sending 0001'
     UNION ALL SELECT 5, state FROM public.email_campaigns WHERE subject = 'Combinación sending 0101'
     UNION ALL SELECT 6, state FROM public.email_campaigns WHERE subject = 'Combinación sent 0001') x),
  'draft,scheduled,cancelled,sending,stopped,sent',
  'state (campaigns): the shapes of test 179 read draft, scheduled, cancelled, sending, stopped, sent');
-- A status the stored rule allows, scheduled_at set but not a draft: not "scheduled".
SELECT is((SELECT state FROM public.email_campaigns WHERE subject = 'Combinación sent 1001'), 'sent',
  'state (campaigns): scheduled_at on a sent campaign still reads sent');
-- Changing the stamps later is followed the same way.
UPDATE public.email_campaigns SET stopped_at = '2026-12-02 10:00+00' WHERE subject = 'Combinación sent_with_errors 0001';
SELECT is((SELECT state || '|' || pg_temp.old_campaign_state(status, scheduled_at, stopped_at, cancelled_at)
             FROM public.email_campaigns WHERE subject = 'Combinación sent_with_errors 0001'),
  'stopped|stopped', 'state (campaigns): an update is followed as before');

-- =============================================================================
-- (a) Send state: every combination the rules allow
-- status x unknown_at x cancelled_at; unknown needs failed, cancelled needs
-- skipped: 7 of the 20.
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, status, send_started_at) VALUES
  ('18300000-0000-4000-8000-0000000b0001', 'Filas 183', 'sending', '2026-12-01 10:00+00');
SELECT pg_temp.mk_contact(n) FROM generate_series(101, 110) AS n;

INSERT INTO public.email_campaign_sends (campaign_id, contact_id, status, unknown_at, cancelled_at, skip_reason)
SELECT '18300000-0000-4000-8000-0000000b0001'::uuid,
       pg_temp.cid(100 + (row_number() OVER ())::int),
       st,
       CASE WHEN un THEN '2026-12-01 12:00+00'::timestamptz END,
       CASE WHEN ca THEN '2026-12-01 12:00+00'::timestamptz END,
       CASE WHEN st = 'skipped' AND NOT ca THEN 'blocked' END
  FROM unnest(ARRAY['pending', 'sending', 'sent', 'failed', 'skipped']) AS st
 CROSS JOIN unnest(ARRAY[false, true]) AS un
 CROSS JOIN unnest(ARRAY[false, true]) AS ca
 WHERE (NOT un OR st = 'failed')
   AND (NOT ca OR st = 'skipped');

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18300000-0000-4000-8000-0000000b0001'), 7,
  'state (sends): the 7 combinations the rules allow are stored');
SELECT is(
  (SELECT count(*)::int FROM public.email_campaign_sends
    WHERE campaign_id = '18300000-0000-4000-8000-0000000b0001'
      AND state IS DISTINCT FROM pg_temp.old_send_state(status, unknown_at, cancelled_at)),
  0, 'state (sends): every combination reads as the earlier expression');
SELECT is(
  (SELECT string_agg(state, ',' ORDER BY state) FROM public.email_campaign_sends
    WHERE campaign_id = '18300000-0000-4000-8000-0000000b0001'),
  'cancelled,failed,pending,sending,sent,skipped,unknown',
  'state (sends): pending, sending, sent, failed, unknown, skipped, cancelled each once');
UPDATE public.email_campaign_sends SET status = 'failed', unknown_at = '2026-12-01 13:00+00'
 WHERE campaign_id = '18300000-0000-4000-8000-0000000b0001' AND state = 'sending';
SELECT is(
  (SELECT count(*)::int FROM public.email_campaign_sends
    WHERE campaign_id = '18300000-0000-4000-8000-0000000b0001'
      AND state IS DISTINCT FROM pg_temp.old_send_state(status, unknown_at, cancelled_at)),
  0, 'state (sends): an update is followed as before');

-- The eight rules keep their names; the generated expressions hold no "IS NOT NULL".
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conname IN ('email_campaigns_state_check', 'email_campaigns_cancelled_shape_check',
                      'email_campaigns_stopped_shape_check', 'email_campaign_sends_state_check',
                      'email_campaign_sends_skip_reason_check', 'email_campaign_sends_skip_shape_check',
                      'email_campaign_sends_cancelled_shape_check', 'email_campaign_sends_unknown_shape_check')
      AND contype = 'c' AND convalidated),
  8, 'the eight rules exist under their names, validated');
SELECT is(
  (SELECT count(*)::int FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
    WHERE d.adrelid IN ('public.email_campaigns'::regclass, 'public.email_campaign_sends'::regclass)
      AND a.attname = 'state' AND pg_get_expr(d.adbin, d.adrelid) !~* 'NOT\s+NULL'),
  2, 'both generated state expressions are written without NOT NULL');

-- =============================================================================
-- (b) cancel_reason: the column and its rules
-- =============================================================================
SELECT has_column('public', 'email_campaigns', 'cancel_reason', 'email_campaigns.cancel_reason exists');
SELECT col_is_null('public', 'email_campaigns', 'cancel_reason', 'cancel_reason is nullable');
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conname IN ('email_campaigns_cancel_reason_check', 'email_campaigns_cancel_reason_shape_check')
      AND contype = 'c' AND convalidated),
  2, 'cancel_reason has its two rules');
SELECT ok(
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'email_campaigns_cancel_reason_check')
    ~ '= ANY \(ARRAY\[''by_admin''::text, ''nobody''::text\]\)',
  'cancel_reason rule written as = ANY (ARRAY[by_admin, nobody]), not IN (...)');
SELECT is((SELECT count(*)::int FROM public.email_campaigns WHERE id::text LIKE '18300000-%' AND cancel_reason IS NULL),
  (SELECT count(*)::int FROM public.email_campaigns WHERE id::text LIKE '18300000-%'),
  'rows written without a reason (as before this release) hold NULL and pass the rules');
SELECT throws_ok($$ UPDATE public.email_campaigns SET cancel_reason = 'porque_si' WHERE subject = 'Combinación draft 1010' $$,
  '23514', NULL, 'a reason outside by_admin, nobody is refused');
SELECT throws_ok($$ UPDATE public.email_campaigns SET cancel_reason = 'nobody' WHERE subject = 'Combinación draft 1000' $$,
  '23514', NULL, 'a reason on a campaign that is not cancelled is refused');

-- =============================================================================
-- (b) Due and nobody: cancelled, never started later
-- =============================================================================
\set L1 '''18300000-0000-4000-8000-0000000001a1'''
\set L2 '''18300000-0000-4000-8000-0000000001a2'''
\set T0 '''2026-11-10 15:00:00+00'''

INSERT INTO public.email_lists (id, name) VALUES
  (:L1::uuid, 'Lista 183 uno'),
  (:L2::uuid, 'Lista 183 vacía');
SELECT pg_temp.mk_contact(n) FROM generate_series(1, 3) AS n;
SELECT pg_temp.mk_member(:L1::uuid, 1);

INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES
  ('18300000-0000-4000-8000-0000000003e1', 'Programada, se va todo el mundo', ARRAY[:L1::uuid]),
  ('18300000-0000-4000-8000-0000000003e2', 'Programada, sin listas al llegar la hora', ARRAY[:L1::uuid]),
  ('18300000-0000-4000-8000-0000000003e3', 'Borrador sin nadie', ARRAY[:L2::uuid]),
  ('18300000-0000-4000-8000-0000000003e4', 'Cancelada por la administración', ARRAY[:L1::uuid]),
  ('18300000-0000-4000-8000-0000000003e5', 'Programada con gente', ARRAY[:L1::uuid]);

SELECT is(public.email_campaign_schedule('18300000-0000-4000-8000-0000000003e1', '2026-11-11 12:00+00', :T0::timestamptz)->>'people',
  '1', 'fixture: scheduled for T with one person');

-- Person 1 leaves the only list before T.
UPDATE public.email_list_members SET state = 'unsubscribed', unsubscribed_at = '2026-11-11 08:00+00', unsubscribed_by = 'person'
 WHERE list_id = :L1::uuid AND contact_id = pg_temp.cid(1);

SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e1', '2026-11-11 11:59:59+00'),
  '{"ok": false, "code": "not_due", "scheduled_at": "2026-11-11T12:00:00+00:00"}'::jsonb,
  'before T with nobody: not due, nothing changes');
SELECT is((SELECT state || '|' || coalesce(cancel_reason, '-') FROM public.email_campaigns WHERE id = '18300000-0000-4000-8000-0000000003e1'),
  'scheduled|-', 'before T: still scheduled, no reason');

SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e1', '2026-11-11 12:00:00+00'),
  '{"ok": false, "code": "nobody", "cancelled": true}'::jsonb,
  'due with nobody: answer nobody, cancelled true');
SELECT is((SELECT state || '|' || cancel_reason || '|' || cancelled_at::text FROM public.email_campaigns
            WHERE id = '18300000-0000-4000-8000-0000000003e1'),
  'cancelled|nobody|2026-11-11 12:00:00+00', 'due with nobody: cancelled, reason nobody, cancelled_at = the time passed in');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18300000-0000-4000-8000-0000000003e1'), 0,
  'due with nobody: no send row');
SELECT is((SELECT send_started_at IS NULL FROM public.email_campaigns WHERE id = '18300000-0000-4000-8000-0000000003e1'), true,
  'due with nobody: never started');

-- People join afterwards; the timer calls start again a day later.
SELECT pg_temp.mk_member(:L1::uuid, 2);
SELECT pg_temp.mk_member(:L1::uuid, 3);
SELECT is(public.email_campaign_audience_count(ARRAY[:L1::uuid], '2026-11-12 12:00+00'), 2, 'fixture: two people on the list now');
SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e1', '2026-11-12 12:00:00+00'),
  '{"ok": false, "code": "not_startable", "state": "cancelled"}'::jsonb,
  'people joined later: a later start answers as for any cancelled campaign');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18300000-0000-4000-8000-0000000003e1'), 0,
  'people joined later: still no send row, nobody mailed');
SELECT is((SELECT state || '|' || cancel_reason || '|' || cancelled_at::text FROM public.email_campaigns
            WHERE id = '18300000-0000-4000-8000-0000000003e1'),
  'cancelled|nobody|2026-11-11 12:00:00+00', 'people joined later: still cancelled, reason and time kept');
SELECT is(public.email_campaign_schedule('18300000-0000-4000-8000-0000000003e1', '2026-11-13 12:00+00', '2026-11-12 12:00+00')->>'code',
  'not_draft', 'a campaign cancelled for nobody cannot be scheduled again');
SELECT is(public.email_campaign_cancel('18300000-0000-4000-8000-0000000003e1', '2026-11-12 12:05+00'),
  '{"ok": true, "state": "cancelled", "already": true}'::jsonb, 'the admin cancelling it afterwards: already');
SELECT is((SELECT cancel_reason FROM public.email_campaigns WHERE id = '18300000-0000-4000-8000-0000000003e1'),
  'nobody', '... and the reason stays nobody');
SELECT is(public.email_campaign_report('18300000-0000-4000-8000-0000000003e1', '2026-11-12 12:10+00')->>'cancel_reason',
  'nobody', 'report: cancel_reason nobody');
SELECT is(public.email_campaign_report('18300000-0000-4000-8000-0000000003e1', '2026-11-12 12:10+00')->>'state',
  'cancelled', 'report: state cancelled');

-- No list left when the time comes.
SELECT is(public.email_campaign_schedule('18300000-0000-4000-8000-0000000003e2', '2026-11-13 12:00+00', '2026-11-12 12:00+00')->>'ok',
  'true', 'fixture: second campaign scheduled');
-- Since 20261125200300 a write that empties the lists of a scheduled campaign
-- also takes it off the schedule (supabase/tests/184), so the stored row is
-- brought to "scheduled, no list" in two writes: the lists are emptied (the
-- campaign becomes a draft), then the time is written back directly.
UPDATE public.email_campaigns SET target_list_ids = '{}' WHERE id = '18300000-0000-4000-8000-0000000003e2';
UPDATE public.email_campaigns SET scheduled_at = '2026-11-13 12:00+00' WHERE id = '18300000-0000-4000-8000-0000000003e2';
SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e2', '2026-11-13 12:00:30+00'),
  '{"ok": false, "code": "no_lists", "cancelled": true}'::jsonb,
  'due with no list left: answer no_lists, cancelled true');
SELECT is((SELECT state || '|' || cancel_reason || '|' || cancelled_at::text FROM public.email_campaigns
            WHERE id = '18300000-0000-4000-8000-0000000003e2'),
  'cancelled|nobody|2026-11-13 12:00:30+00', 'due with no list left: cancelled, reason nobody');
SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e2', '2026-11-13 12:01+00')->>'code',
  'not_startable', 'due with no list left: a second call answers not_startable');

-- "Send now" on a draft with nobody: unchanged, refused and still a draft.
SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e3', :T0::timestamptz),
  '{"ok": false, "code": "nobody"}'::jsonb, 'draft with nobody: refused with nobody, no cancelled flag');
SELECT is((SELECT state || '|' || coalesce(cancel_reason, '-') || '|' || coalesce(cancelled_at::text, '-')
             FROM public.email_campaigns WHERE id = '18300000-0000-4000-8000-0000000003e3'),
  'draft|-|-', 'draft with nobody: stays a draft, no reason, not cancelled');
SELECT is(public.email_campaign_report('18300000-0000-4000-8000-0000000003e3', :T0::timestamptz)->'cancel_reason',
  'null'::jsonb, 'report of a draft: cancel_reason null (the key is there)');

-- Cancelled by the admin.
SELECT is(public.email_campaign_schedule('18300000-0000-4000-8000-0000000003e4', '2026-11-14 12:00+00', '2026-11-12 12:00+00')->>'ok',
  'true', 'fixture: third campaign scheduled');
SELECT is(public.email_campaign_cancel('18300000-0000-4000-8000-0000000003e4', '2026-11-14 11:00+00'),
  '{"ok": true, "state": "cancelled", "already": false}'::jsonb, 'the admin cancels it before T');
SELECT is((SELECT state || '|' || cancel_reason || '|' || cancelled_at::text FROM public.email_campaigns
            WHERE id = '18300000-0000-4000-8000-0000000003e4'),
  'cancelled|by_admin|2026-11-14 11:00:00+00', 'cancelled by the admin: reason by_admin');
SELECT is(public.email_campaign_report('18300000-0000-4000-8000-0000000003e4', '2026-11-14 11:05+00')->>'cancel_reason',
  'by_admin', 'report: cancel_reason by_admin');
SELECT is(public.email_campaign_cancel('18300000-0000-4000-8000-0000000003e4', '2026-11-14 11:10+00')->>'already',
  'true', 'cancelling twice: already');
SELECT is((SELECT cancel_reason || '|' || cancelled_at::text FROM public.email_campaigns WHERE id = '18300000-0000-4000-8000-0000000003e4'),
  'by_admin|2026-11-14 11:00:00+00', 'cancelling twice: reason and time kept');

-- Due with people: starts as before, no reason.
SELECT is(public.email_campaign_schedule('18300000-0000-4000-8000-0000000003e5', '2026-11-15 12:00+00', '2026-11-12 12:00+00')->>'people',
  '2', 'fixture: fourth campaign scheduled for two people');
SELECT is(public.email_campaign_start('18300000-0000-4000-8000-0000000003e5', '2026-11-15 12:00+00'),
  '{"ok": true, "started": true, "people": 2}'::jsonb, 'due with people: starts as before');
SELECT is(public.email_campaign_report('18300000-0000-4000-8000-0000000003e5', '2026-11-15 12:01+00')->'cancel_reason',
  'null'::jsonb, 'report of a started campaign: cancel_reason null');

SELECT * FROM finish();
ROLLBACK;
