-- Correos kit pgTAP test, adapted from the upstream test 185-email-campaign-confirmed-lists.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3 — "send now" and "schedule" only for the lists the admin
-- confirmed: email_campaign_start_confirmed and
-- email_campaign_schedule_confirmed (migration 20261125200200) (pgTAP).
-- The clock is passed in; nothing waits.
--
--   * the same set starts or schedules; the same set in another order too
--   * a different, smaller or larger set changes nothing and answers
--     {ok:false, code:'lists_changed'}
--   * NULL confirmed lists are refused (error 22023); empty confirmed lists are
--     refused (lists_changed when the campaign holds lists, no_lists when it
--     holds none); nothing changes
--   * repeats in either array do not fool the comparison
--   * a scheduled campaign: the start passes only with the same set
--   * a campaign that already started answers exactly what the old function
--     answers, and nothing changes
--   * anon and authenticated cannot execute either function; service_role can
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
  SELECT ('18500000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_contact(n integer) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  VALUES (pg_temp.cid(n), 'p185-' || n || '@example.test', 'p185-' || n || '@example.test',
          'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_member(l uuid, n integer) RETURNS void AS $$
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note,
                                         basis_recorded_at, subscribed_at)
  VALUES (l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba',
          '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk(c uuid, ls uuid[]) RETURNS void AS $$
  INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES (c, 'Campaña 185', ls);
$$ LANGUAGE sql;

-- Everything that a start or a schedule would change, in one text.
CREATE OR REPLACE FUNCTION pg_temp.snap(c uuid) RETURNS text AS $$
  SELECT row(x.state, x.status, x.scheduled_at, x.send_started_at, x.cancelled_at, x.target_list_ids,
             (SELECT count(*) FROM public.email_campaign_sends s WHERE s.campaign_id = c))::text
    FROM public.email_campaigns x WHERE x.id = c;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.untouched_draft(ls uuid[]) RETURNS text AS $$
  SELECT row('draft'::text, 'draft'::text, NULL::timestamptz, NULL::timestamptz, NULL::timestamptz, ls, 0::bigint)::text;
$$ LANGUAGE sql;

\set LA '''18500000-0000-4000-8000-0000000001a1'''
\set LB '''18500000-0000-4000-8000-0000000001a2'''
\set LC '''18500000-0000-4000-8000-0000000001a3'''
\set NOW '''2026-11-25 12:00:00+00'''
\set AT  '''2026-12-01 12:00:00+00'''

INSERT INTO public.email_lists (id, name) VALUES
  (:LA::uuid, 'Lista 185 A'),
  (:LB::uuid, 'Lista 185 B'),
  (:LC::uuid, 'Lista 185 C');
SELECT pg_temp.mk_contact(n) FROM generate_series(1, 3) AS n;
SELECT pg_temp.mk_member(:LA::uuid, 1);
SELECT pg_temp.mk_member(:LB::uuid, 2);
SELECT pg_temp.mk_member(:LC::uuid, 3);

-- =============================================================================
-- Who may execute
-- =============================================================================
SELECT ok(
  NOT has_function_privilege('anon', f, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', f, 'EXECUTE')
    AND has_function_privilege('service_role', f, 'EXECUTE'),
  f || ': EXECUTE for service_role, not for anon or authenticated')
  FROM unnest(ARRAY[
    'public.email_campaign_start_confirmed(uuid, uuid[], timestamp with time zone)',
    'public.email_campaign_schedule_confirmed(uuid, uuid[], timestamp with time zone, timestamp with time zone)'
  ]) AS f;
SELECT ok(
  (SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, pg_temp']
     AND NOT EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0)
     FROM pg_proc p WHERE p.oid = f::regprocedure),
  f || ': SECURITY DEFINER, fixed search_path, no PUBLIC entry')
  FROM unnest(ARRAY[
    'public.email_campaign_start_confirmed(uuid, uuid[], timestamp with time zone)',
    'public.email_campaign_schedule_confirmed(uuid, uuid[], timestamp with time zone, timestamp with time zone)'
  ]) AS f;

SELECT pg_temp.mk('18500000-0000-4000-8000-0000000009e1', ARRAY[:LA::uuid]);

SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000009e1', ARRAY['18500000-0000-4000-8000-0000000001a1'::uuid], '2026-11-25 12:00+00') $$,
  '42501', NULL, 'anon cannot execute email_campaign_start_confirmed');
SELECT throws_ok($$ SELECT public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000009e1', ARRAY['18500000-0000-4000-8000-0000000001a1'::uuid], '2026-12-01 12:00+00', '2026-11-25 12:00+00') $$,
  '42501', NULL, 'anon cannot execute email_campaign_schedule_confirmed');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000009e1', ARRAY['18500000-0000-4000-8000-0000000001a1'::uuid], '2026-11-25 12:00+00') $$,
  '42501', NULL, 'a signed-in user (authenticated) cannot execute email_campaign_start_confirmed');
SELECT throws_ok($$ SELECT public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000009e1', ARRAY['18500000-0000-4000-8000-0000000001a1'::uuid], '2026-12-01 12:00+00', '2026-11-25 12:00+00') $$,
  '42501', NULL, 'a signed-in user (authenticated) cannot execute email_campaign_schedule_confirmed');
RESET ROLE;

SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000009e1'), pg_temp.untouched_draft(ARRAY[:LA::uuid]),
  'after the refused calls the campaign is untouched');

-- service_role can: it schedules, then starts at the time (pgTAP's own tables are open to every role).
SET LOCAL ROLE service_role;
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000009e1', ARRAY[:LA::uuid], :AT::timestamptz, :NOW::timestamptz),
  jsonb_build_object('ok', true, 'state', 'scheduled', 'scheduled_at', :AT::timestamptz, 'people', 1),
  'service_role can execute email_campaign_schedule_confirmed (scheduled, one person)');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000009e1', ARRAY[:LA::uuid], :AT::timestamptz),
  '{"ok": true, "started": true, "people": 1}'::jsonb,
  'service_role can execute email_campaign_start_confirmed (the scheduled campaign starts at its time)');
RESET ROLE;

-- =============================================================================
-- Start now
-- =============================================================================
-- The same set.
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e1', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e1', ARRAY[:LA::uuid, :LB::uuid], :NOW::timestamptz),
  '{"ok": true, "started": true, "people": 2}'::jsonb, 'start: the same set starts it');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18500000-0000-4000-8000-0000000002e1'), 'sending', 'start: same set: sending');

-- The same set in another order.
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e2', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e2', ARRAY[:LB::uuid, :LA::uuid], :NOW::timestamptz),
  '{"ok": true, "started": true, "people": 2}'::jsonb, 'start: the same set in another order starts it');

-- A different set of the same size, a smaller one, a larger one: nothing changes.
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e3', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e3', ARRAY[:LA::uuid, :LC::uuid], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: a different set answers lists_changed');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e3', ARRAY[:LA::uuid], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: a smaller set answers lists_changed');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e3', ARRAY[:LA::uuid, :LB::uuid, :LC::uuid], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: a larger set answers lists_changed');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000002e3'), pg_temp.untouched_draft(ARRAY[:LA::uuid, :LB::uuid]),
  'start: after the three mismatches the draft is untouched, nobody is mailed');

-- NULL and empty confirmed lists are refused.
SELECT throws_ok($$ SELECT public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e3', NULL, '2026-11-25 12:00+00') $$,
  '22023', NULL, 'start: NULL confirmed lists are refused (22023)');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e3', '{}'::uuid[], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: empty confirmed lists on a campaign with lists answer lists_changed');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000002e3'), pg_temp.untouched_draft(ARRAY[:LA::uuid, :LB::uuid]),
  'start: after NULL and empty the draft is untouched');
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e4', '{}'::uuid[]);
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e4', '{}'::uuid[], :NOW::timestamptz),
  '{"ok": false, "code": "no_lists"}'::jsonb, 'start: empty confirmed lists on a campaign with no list are refused (no_lists)');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000002e4'), pg_temp.untouched_draft('{}'::uuid[]),
  'start: the campaign with no list is untouched');

-- Repeats in either array.
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e5', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e5', ARRAY[:LA::uuid, :LA::uuid], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: a repeated list does not make up for a missing one');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e5', ARRAY[:LA::uuid, :LA::uuid, :LC::uuid], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: repeats with another list answer lists_changed');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000002e5'), pg_temp.untouched_draft(ARRAY[:LA::uuid, :LB::uuid]),
  'start: after the repeats the draft is untouched');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e5', ARRAY[:LB::uuid, :LA::uuid, :LB::uuid], :NOW::timestamptz),
  '{"ok": true, "started": true, "people": 2}'::jsonb, 'start: the same set with repeats starts it');

SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e6', ARRAY[:LA::uuid, :LA::uuid]);
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e6', ARRAY[:LA::uuid, :LB::uuid], :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: repeats stored in the campaign do not make up for a confirmed list it lacks');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000002e6'), pg_temp.untouched_draft(ARRAY[:LA::uuid, :LA::uuid]),
  'start: that draft is untouched');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e6', ARRAY[:LA::uuid], :NOW::timestamptz),
  '{"ok": true, "started": true, "people": 1}'::jsonb, 'start: stored repeats of the confirmed set start it, each person once');

-- A scheduled campaign: started at its time only with the same set; before its time, as the old function.
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000002e7', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_schedule('18500000-0000-4000-8000-0000000002e7', :AT::timestamptz, :NOW::timestamptz)->>'ok', 'true',
  'fixture e7: scheduled with lists A and B');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e7', ARRAY[:LA::uuid], :AT::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'start: a scheduled campaign at its time with a different set answers lists_changed');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18500000-0000-4000-8000-0000000002e7'), 'scheduled',
  'start: it stays scheduled');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e7', ARRAY[:LB::uuid, :LA::uuid], '2026-11-30 12:00+00'),
  public.email_campaign_start('18500000-0000-4000-8000-0000000002e7', '2026-11-30 12:00+00'),
  'start: before its time, the same set answers as email_campaign_start (not_due)');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e7', ARRAY[:LB::uuid, :LA::uuid], :AT::timestamptz),
  '{"ok": true, "started": true, "people": 2}'::jsonb, 'start: at its time, the same set in another order starts it');

-- A campaign that already started: the old function's answer, whatever lists are confirmed; nothing changes.
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e1', ARRAY[:LA::uuid, :LB::uuid], '2026-11-26 12:00+00'),
  public.email_campaign_start('18500000-0000-4000-8000-0000000002e1', '2026-11-26 12:00+00'),
  'start: already started, same set: the old function''s answer');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e1', ARRAY[:LC::uuid], '2026-11-26 12:00+00'),
  public.email_campaign_start('18500000-0000-4000-8000-0000000002e1', '2026-11-26 12:00+00'),
  'start: already started, a different set: the old function''s answer');
SELECT is(public.email_campaign_start_confirmed('18500000-0000-4000-8000-0000000002e1', ARRAY[:LC::uuid], '2026-11-26 12:00+00')->>'already_started',
  'true', 'start: that answer is already_started');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18500000-0000-4000-8000-0000000002e1'), 2,
  'start: the started campaign still has its two rows, no more');

-- =============================================================================
-- Schedule
-- =============================================================================
SELECT pg_temp.mk('18500000-0000-4000-8000-0000000003e1', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e1', ARRAY[:LA::uuid, :LB::uuid], :AT::timestamptz, :NOW::timestamptz),
  jsonb_build_object('ok', true, 'state', 'scheduled', 'scheduled_at', :AT::timestamptz, 'people', 2), 'schedule: the same set schedules it');
SELECT is((SELECT row(state, scheduled_at)::text FROM public.email_campaigns WHERE id = '18500000-0000-4000-8000-0000000003e1'),
  row('scheduled'::text, :AT::timestamptz)::text, 'schedule: same set: scheduled at the time given');

SELECT pg_temp.mk('18500000-0000-4000-8000-0000000003e2', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e2', ARRAY[:LB::uuid, :LA::uuid], :AT::timestamptz, :NOW::timestamptz)->>'state',
  'scheduled', 'schedule: the same set in another order schedules it');

SELECT pg_temp.mk('18500000-0000-4000-8000-0000000003e3', ARRAY[:LA::uuid, :LB::uuid]);
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', ARRAY[:LA::uuid, :LC::uuid], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'schedule: a different set answers lists_changed');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', ARRAY[:LB::uuid], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'schedule: a smaller set answers lists_changed');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', ARRAY[:LA::uuid, :LB::uuid, :LC::uuid], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'schedule: a larger set answers lists_changed');
SELECT throws_ok($$ SELECT public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', NULL, '2026-12-01 12:00+00', '2026-11-25 12:00+00') $$,
  '22023', NULL, 'schedule: NULL confirmed lists are refused (22023)');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', '{}'::uuid[], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'schedule: empty confirmed lists on a campaign with lists answer lists_changed');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', ARRAY[:LB::uuid, :LB::uuid], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "lists_changed"}'::jsonb, 'schedule: a repeated list does not make up for a missing one');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000003e3'), pg_temp.untouched_draft(ARRAY[:LA::uuid, :LB::uuid]),
  'schedule: after the mismatches, NULL, empty and repeats the draft is untouched (no time, not scheduled)');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e3', ARRAY[:LB::uuid, :LA::uuid, :LA::uuid], :AT::timestamptz, :NOW::timestamptz)->>'state',
  'scheduled', 'schedule: the same set with repeats schedules it');

SELECT pg_temp.mk('18500000-0000-4000-8000-0000000003e4', '{}'::uuid[]);
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e4', '{}'::uuid[], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "no_lists"}'::jsonb, 'schedule: empty confirmed lists on a campaign with no list are refused (no_lists)');
SELECT is(pg_temp.snap('18500000-0000-4000-8000-0000000003e4'), pg_temp.untouched_draft('{}'::uuid[]),
  'schedule: the campaign with no list is untouched');

-- Not a draft: the old function's answer (scheduled already; started).
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000003e1', ARRAY[:LC::uuid], '2026-12-02 12:00+00', :NOW::timestamptz),
  public.email_campaign_schedule('18500000-0000-4000-8000-0000000003e1', '2026-12-02 12:00+00', :NOW::timestamptz),
  'schedule: a scheduled campaign answers as email_campaign_schedule (not_draft)');
SELECT is((SELECT row(state, scheduled_at)::text FROM public.email_campaigns WHERE id = '18500000-0000-4000-8000-0000000003e1'),
  row('scheduled'::text, :AT::timestamptz)::text, 'schedule: its time is unchanged');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000002e1', ARRAY[:LA::uuid, :LB::uuid], :AT::timestamptz, :NOW::timestamptz),
  public.email_campaign_schedule('18500000-0000-4000-8000-0000000002e1', :AT::timestamptz, :NOW::timestamptz),
  'schedule: a started campaign, same set: the old function''s answer');
SELECT is(public.email_campaign_schedule_confirmed('18500000-0000-4000-8000-0000000002e1', ARRAY[:LC::uuid], :AT::timestamptz, :NOW::timestamptz),
  '{"ok": false, "code": "not_draft", "state": "sending"}'::jsonb, 'schedule: a started campaign, a different set: not_draft, as the old function');
SELECT is((SELECT row(state, scheduled_at)::text FROM public.email_campaigns WHERE id = '18500000-0000-4000-8000-0000000002e1'),
  row('sending'::text, NULL::timestamptz)::text, 'schedule: the started campaign is unchanged');

SELECT * FROM finish();
ROLLBACK;
