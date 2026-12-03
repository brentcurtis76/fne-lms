-- Correos kit pgTAP test, adapted from the upstream test 184-email-campaign-unschedule-on-list-change.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3 — a scheduled campaign whose lists become a different set
-- is taken off the schedule in the same write (pgTAP). The clock is passed in;
-- nothing waits.
--
-- Covers migration 20261125200300 (trigger
-- trg_email_campaigns_unschedule_on_list_change):
--   * scheduled + a different set (smaller, larger, other lists, empty)
--       -> draft, no scheduled time, nothing else changed
--   * scheduled + the same set in another order, or with repeats
--       -> still scheduled, same time
--   * scheduled + subject, preview line or content changed -> still scheduled
--   * scheduled + a new time AND other lists -> draft (stricter reading)
--   * draft + other lists -> draft
--   * sending, cancelled: other lists leave the state and time alone
--   * email_campaign_schedule and email_campaign_start still work afterwards
--     (the new lists are what is fixed at the start)
--   * a due campaign taken off the schedule is not started by the due path
--     (the timer's query: state scheduled, scheduled_at <= now, then
--     email_campaign_start for each), while a due campaign left alone is
--   * the save as service_role (the admin route's role) is covered too
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(57);

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18400000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_contact(n integer) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  VALUES (pg_temp.cid(n), 'p184-' || n || '@example.test', 'p184-' || n || '@example.test',
          'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_member(l uuid, n integer) RETURNS void AS $$
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note,
                                         basis_recorded_at, subscribed_at)
  VALUES (l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba',
          '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.st(c uuid) RETURNS text AS $$
  SELECT state FROM public.email_campaigns WHERE id = c;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.at(c uuid) RETURNS timestamptz AS $$
  SELECT scheduled_at FROM public.email_campaigns WHERE id = c;
$$ LANGUAGE sql;

-- A campaign made as a draft and scheduled through the real function.
CREATE OR REPLACE FUNCTION pg_temp.mk_scheduled(c uuid, ls uuid[]) RETURNS jsonb AS $$
  INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES (c, 'Campaña 184', ls);
  SELECT public.email_campaign_schedule(c, '2026-12-01 12:00+00', '2026-11-25 12:00+00');
$$ LANGUAGE sql;

\set LA '''18400000-0000-4000-8000-0000000001a1'''
\set LB '''18400000-0000-4000-8000-0000000001a2'''
\set LC '''18400000-0000-4000-8000-0000000001a3'''
\set T  '''2026-12-01 12:00:00+00'''

INSERT INTO public.email_lists (id, name) VALUES
  (:LA::uuid, 'Lista 184 A'),
  (:LB::uuid, 'Lista 184 B'),
  (:LC::uuid, 'Lista 184 C');
SELECT pg_temp.mk_contact(n) FROM generate_series(1, 3) AS n;
SELECT pg_temp.mk_member(:LA::uuid, 1);
SELECT pg_temp.mk_member(:LB::uuid, 2);
SELECT pg_temp.mk_member(:LC::uuid, 3);

-- =============================================================================
-- The trigger and its function
-- =============================================================================
SELECT has_trigger('public', 'email_campaigns', 'trg_email_campaigns_unschedule_on_list_change',
  'email_campaigns has the trigger trg_email_campaigns_unschedule_on_list_change');
SELECT ok(
  (SELECT t.tgtype::int & 2 = 2 AND t.tgtype::int & 16 = 16 AND t.tgtype::int & 1 = 1 AND t.tgenabled = 'O'
     FROM pg_trigger t WHERE t.tgrelid = 'public.email_campaigns'::regclass
      AND t.tgname = 'trg_email_campaigns_unschedule_on_list_change'),
  'the trigger is BEFORE UPDATE, FOR EACH ROW, enabled');
SELECT ok(
  (SELECT p.proconfig = ARRAY['search_path=public, pg_temp'] AND NOT p.prosecdef
     FROM pg_proc p WHERE p.oid = 'public.email_campaign_unschedule_on_list_change()'::regprocedure),
  'trigger function: fixed search_path = public, pg_temp, not SECURITY DEFINER');
SELECT ok(
  NOT has_function_privilege('anon', 'public.email_campaign_unschedule_on_list_change()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.email_campaign_unschedule_on_list_change()', 'EXECUTE')
    AND (SELECT count(*) = 0 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
          WHERE p.oid = 'public.email_campaign_unschedule_on_list_change()'::regprocedure AND a.grantee = 0),
  'trigger function: no EXECUTE for PUBLIC, anon or authenticated');

-- =============================================================================
-- Scheduled + a different set -> draft, no scheduled time
-- =============================================================================
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000002e1', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture e1: scheduled with lists A and B');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LA::uuid] WHERE id = '18400000-0000-4000-8000-0000000002e1';
SELECT is(pg_temp.st('18400000-0000-4000-8000-0000000002e1'), 'draft', 'e1: a smaller set takes it off the schedule (draft)');
SELECT is(pg_temp.at('18400000-0000-4000-8000-0000000002e1'), NULL, 'e1: its scheduled time is emptied');
SELECT is(
  (SELECT row(status, cancelled_at, cancel_reason, stopped_at, send_started_at, target_list_ids)::text
     FROM public.email_campaigns WHERE id = '18400000-0000-4000-8000-0000000002e1'),
  row('draft'::text, NULL::timestamptz, NULL::text, NULL::timestamptz, NULL::timestamptz, ARRAY[:LA::uuid])::text,
  'e1: stored status draft, not cancelled, not stopped, not started; the new lists are kept');

SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000002e2', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture e2: scheduled with list A');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LA::uuid, :LC::uuid] WHERE id = '18400000-0000-4000-8000-0000000002e2';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000002e2'), pg_temp.at('18400000-0000-4000-8000-0000000002e2'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'e2: a larger set takes it off the schedule');

SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000002e3', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture e3: scheduled with lists A and B');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LC::uuid, :LB::uuid] WHERE id = '18400000-0000-4000-8000-0000000002e3';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000002e3'), pg_temp.at('18400000-0000-4000-8000-0000000002e3'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'e3: a set of the same size with another list takes it off the schedule');

SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000002e4', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture e4: scheduled with list A');
UPDATE public.email_campaigns SET target_list_ids = '{}'::uuid[] WHERE id = '18400000-0000-4000-8000-0000000002e4';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000002e4'), pg_temp.at('18400000-0000-4000-8000-0000000002e4'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'e4: no list left takes it off the schedule');

SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000002e5', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture e5: scheduled with list A');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LA::uuid, NULL::uuid] WHERE id = '18400000-0000-4000-8000-0000000002e5';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000002e5'), pg_temp.at('18400000-0000-4000-8000-0000000002e5'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'e5: a list array with an empty element is never the same set: off the schedule');

-- The column refuses NULL; the campaign stays scheduled.
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000002e6', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture e6: scheduled with list A');
SELECT throws_ok($$ UPDATE public.email_campaigns SET target_list_ids = NULL WHERE id = '18400000-0000-4000-8000-0000000002e6' $$,
  '23502', NULL, 'e6: lists cannot be set to NULL (the column refuses it)');
SELECT is(pg_temp.st('18400000-0000-4000-8000-0000000002e6'), 'scheduled', 'e6: after the refused write it is still scheduled');

-- =============================================================================
-- Scheduled + the same set -> still scheduled
-- =============================================================================
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000003e1', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture s1: scheduled with lists A and B');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LB::uuid, :LA::uuid] WHERE id = '18400000-0000-4000-8000-0000000003e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000003e1'), pg_temp.at('18400000-0000-4000-8000-0000000003e1'))::text,
  row('scheduled'::text, :T::timestamptz)::text, 's1: the same set in another order: still scheduled, same time');
SELECT is((SELECT target_list_ids FROM public.email_campaigns WHERE id = '18400000-0000-4000-8000-0000000003e1'),
  ARRAY[:LB::uuid, :LA::uuid], 's1: the order written is kept');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LA::uuid, :LB::uuid, :LA::uuid, :LB::uuid] WHERE id = '18400000-0000-4000-8000-0000000003e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000003e1'), pg_temp.at('18400000-0000-4000-8000-0000000003e1'))::text,
  row('scheduled'::text, :T::timestamptz)::text, 's1: the same set with repeats: still scheduled');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LA::uuid, :LB::uuid] WHERE id = '18400000-0000-4000-8000-0000000003e1';
SELECT is(pg_temp.st('18400000-0000-4000-8000-0000000003e1'), 'scheduled', 's1: the very same array written again: still scheduled');

-- =============================================================================
-- Scheduled + other columns -> still scheduled
-- =============================================================================
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000004e1', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture o1: scheduled with list A');
UPDATE public.email_campaigns SET subject = 'Asunto nuevo 184' WHERE id = '18400000-0000-4000-8000-0000000004e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000004e1'), pg_temp.at('18400000-0000-4000-8000-0000000004e1'))::text,
  row('scheduled'::text, :T::timestamptz)::text, 'o1: a new subject: still scheduled');
UPDATE public.email_campaigns SET preheader = 'Línea nueva', content = '{"blocks": [{"kind": "text", "body": "Hola"}]}'::jsonb
 WHERE id = '18400000-0000-4000-8000-0000000004e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000004e1'), pg_temp.at('18400000-0000-4000-8000-0000000004e1'))::text,
  row('scheduled'::text, :T::timestamptz)::text, 'o1: a new preview line and content: still scheduled');
-- The whole save, as the admin route writes it (same lists, new subject), as service_role.
SET LOCAL ROLE service_role;
UPDATE public.email_campaigns
   SET subject = 'Asunto otra vez 184', preheader = NULL, content = '{"blocks": []}'::jsonb, target_list_ids = ARRAY[:LA::uuid]
 WHERE id = '18400000-0000-4000-8000-0000000004e1';
RESET ROLE;
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000004e1'), pg_temp.at('18400000-0000-4000-8000-0000000004e1'))::text,
  row('scheduled'::text, :T::timestamptz)::text, 'o1: the whole save with the same lists (service_role): still scheduled');
-- Only the time moves: still scheduled, at the new time.
UPDATE public.email_campaigns SET scheduled_at = '2026-12-02 12:00+00' WHERE id = '18400000-0000-4000-8000-0000000004e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000004e1'), pg_temp.at('18400000-0000-4000-8000-0000000004e1'))::text,
  row('scheduled'::text, '2026-12-02 12:00+00'::timestamptz)::text, 'o1: only the time moved: still scheduled at the new time');

-- The whole save with other lists, as service_role: off the schedule.
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000004e2', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture o2: scheduled with list A');
SET LOCAL ROLE service_role;
UPDATE public.email_campaigns
   SET subject = 'Asunto 184 o2', preheader = NULL, content = '{"blocks": []}'::jsonb, target_list_ids = ARRAY[:LB::uuid]
 WHERE id = '18400000-0000-4000-8000-0000000004e2' AND state = ANY (ARRAY['draft'::text, 'scheduled'::text]);
RESET ROLE;
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000004e2'), pg_temp.at('18400000-0000-4000-8000-0000000004e2'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'o2: the whole save with other lists (service_role, as the route): off the schedule');

-- A new time and other lists in one write: still off the schedule.
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000004e3', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture o3: scheduled with list A');
UPDATE public.email_campaigns SET scheduled_at = '2026-12-03 12:00+00', target_list_ids = ARRAY[:LB::uuid]
 WHERE id = '18400000-0000-4000-8000-0000000004e3';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000004e3'), pg_temp.at('18400000-0000-4000-8000-0000000004e3'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'o3: a new time with other lists is no confirmation: off the schedule');

-- =============================================================================
-- Draft + other lists -> draft
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES ('18400000-0000-4000-8000-0000000005e1', 'Borrador 184', ARRAY[:LA::uuid]);
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LB::uuid, :LC::uuid] WHERE id = '18400000-0000-4000-8000-0000000005e1';
SELECT is(
  (SELECT row(state, scheduled_at, target_list_ids)::text FROM public.email_campaigns WHERE id = '18400000-0000-4000-8000-0000000005e1'),
  row('draft'::text, NULL::timestamptz, ARRAY[:LB::uuid, :LC::uuid])::text,
  'd1: a draft with other lists stays a draft and keeps them');

-- =============================================================================
-- Other states: other lists leave state and time alone
-- =============================================================================
-- Sending (started from the schedule; scheduled_at stays set).
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000006e1', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture x1: scheduled with list A');
SELECT is(public.email_campaign_start('18400000-0000-4000-8000-0000000006e1', :T::timestamptz)->>'started', 'true',
  'x1: email_campaign_start starts it at its time (the trigger does not stop the start)');
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000006e1'), pg_temp.at('18400000-0000-4000-8000-0000000006e1'))::text,
  row('sending'::text, :T::timestamptz)::text, 'x1: sending, its scheduled time kept');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LB::uuid] WHERE id = '18400000-0000-4000-8000-0000000006e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000006e1'), pg_temp.at('18400000-0000-4000-8000-0000000006e1'))::text,
  row('sending'::text, :T::timestamptz)::text, 'x1: sending + other lists: state and time untouched');
SELECT is((SELECT array_agg(contact_id ORDER BY contact_id) FROM public.email_campaign_sends WHERE campaign_id = '18400000-0000-4000-8000-0000000006e1'),
  ARRAY[pg_temp.cid(1)], 'x1: who gets it was fixed at the start (list A only)');

-- Cancelled (by the admin).
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000006e2', ARRAY[:LA::uuid])->>'ok', 'true',
  'fixture x2: scheduled with list A');
SELECT is(public.email_campaign_cancel('18400000-0000-4000-8000-0000000006e2', '2026-11-26 12:00+00'),
  '{"ok": true, "state": "cancelled", "already": false}'::jsonb, 'x2: email_campaign_cancel cancels it (the trigger does not interfere)');
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LB::uuid] WHERE id = '18400000-0000-4000-8000-0000000006e2';
SELECT is(
  (SELECT row(state, scheduled_at, cancel_reason)::text FROM public.email_campaigns WHERE id = '18400000-0000-4000-8000-0000000006e2'),
  row('cancelled'::text, :T::timestamptz, 'by_admin'::text)::text, 'x2: cancelled + other lists: state, time and reason untouched');

-- =============================================================================
-- The schedule and start functions still work on a campaign taken off the schedule
-- =============================================================================
-- e1 (now a draft with list A): scheduled again, then started at its time with the new lists.
SELECT is(public.email_campaign_schedule('18400000-0000-4000-8000-0000000002e1', :T::timestamptz, '2026-11-25 13:00+00'),
  jsonb_build_object('ok', true, 'state', 'scheduled', 'scheduled_at', :T::timestamptz, 'people', 1),
  'e1: email_campaign_schedule schedules it again (one person, list A)');
SELECT is(pg_temp.st('18400000-0000-4000-8000-0000000002e1'), 'scheduled', 'e1: scheduled again');
SELECT is(public.email_campaign_start('18400000-0000-4000-8000-0000000002e1', :T::timestamptz),
  '{"ok": true, "started": true, "people": 1}'::jsonb, 'e1: email_campaign_start starts it at its time');
SELECT is((SELECT array_agg(contact_id ORDER BY contact_id) FROM public.email_campaign_sends WHERE campaign_id = '18400000-0000-4000-8000-0000000002e1'),
  ARRAY[pg_temp.cid(1)], 'e1: only the person of the new list (A) is mailed, not the one of the list removed (B)');

-- e2 (now a draft with lists A and C): "send now" starts it with those lists.
SELECT is(public.email_campaign_start('18400000-0000-4000-8000-0000000002e2', '2026-11-25 14:00+00'),
  '{"ok": true, "started": true, "people": 2}'::jsonb, 'e2: email_campaign_start starts the draft (send now)');
SELECT is((SELECT array_agg(contact_id ORDER BY contact_id) FROM public.email_campaign_sends WHERE campaign_id = '18400000-0000-4000-8000-0000000002e2'),
  ARRAY[pg_temp.cid(1), pg_temp.cid(3)], 'e2: the people of lists A and C');

-- e4 (now a draft with no list): refused and stays a draft (it is not cancelled as a due scheduled one would be).
SELECT is(public.email_campaign_start('18400000-0000-4000-8000-0000000002e4', :T::timestamptz),
  '{"ok": false, "code": "no_lists"}'::jsonb, 'e4: a draft with no list is refused');
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000002e4'), (SELECT cancelled_at FROM public.email_campaigns WHERE id = '18400000-0000-4000-8000-0000000002e4'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'e4: still a draft, not cancelled');

-- =============================================================================
-- A due campaign taken off the schedule is not started by the due path
-- =============================================================================
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000007e1', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture u1: scheduled with lists A and B');
SELECT is(pg_temp.mk_scheduled('18400000-0000-4000-8000-0000000007e2', ARRAY[:LA::uuid, :LB::uuid])->>'ok', 'true',
  'fixture u2 (control): scheduled with lists A and B');
-- At 12:05 both are due; the admin saves other lists on u1 only.
UPDATE public.email_campaigns SET target_list_ids = ARRAY[:LC::uuid] WHERE id = '18400000-0000-4000-8000-0000000007e1';
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000007e1'), pg_temp.at('18400000-0000-4000-8000-0000000007e1'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'u1: a due campaign given other lists is off the schedule');

-- The timer's query, then email_campaign_start for each campaign it found (lib/correos/engine.ts, step 2).
CREATE TEMP TABLE due_184 AS
  SELECT id FROM public.email_campaigns
   WHERE id = ANY (ARRAY['18400000-0000-4000-8000-0000000007e1'::uuid, '18400000-0000-4000-8000-0000000007e2'::uuid])
     AND state = 'scheduled' AND scheduled_at <= '2026-12-01 12:05+00'::timestamptz;
SELECT is((SELECT array_agg(id) FROM due_184), ARRAY['18400000-0000-4000-8000-0000000007e2'::uuid],
  'due path: only the campaign left alone is due');
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM due_184 LOOP
    PERFORM public.email_campaign_start(r.id, '2026-12-01 12:05+00');
  END LOOP;
END;
$$;
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18400000-0000-4000-8000-0000000007e1'), 0,
  'u1: not started by the due path, nobody is mailed');
SELECT is(row(pg_temp.st('18400000-0000-4000-8000-0000000007e1'), (SELECT send_started_at FROM public.email_campaigns WHERE id = '18400000-0000-4000-8000-0000000007e1'))::text,
  row('draft'::text, NULL::timestamptz)::text, 'u1: still a draft, never started');
SELECT is(pg_temp.st('18400000-0000-4000-8000-0000000007e2'), 'sending', 'u2 (control): the due campaign left alone was started by the same path');

SELECT * FROM finish();
ROLLBACK;
