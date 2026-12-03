-- Correos kit pgTAP test, adapted from the upstream test 180-email-campaign-audience-start.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3, part 1 — who is mailed, starting, scheduling, cancelling
-- (pgTAP). The clock is passed in; nothing waits.
--
-- Covers the database half of:
--   S2  who gets it, case by case, the same people as lib/correos/audience.ts:
--       subscribed on a chosen list that is not archived; a public-form
--       membership only when confirmed; minus blocked (fingerprint, contact
--       suppressed), erased, left everything; each person once (a person on
--       two chosen lists gets one row); fixed at the start (people who join
--       later are not added)
--   W4  the count equals what the start fixes; no list or nobody: refused
--   S9  a scheduled campaign does not start before its time and starts at it;
--       who gets it is fixed at T; it can be cancelled until it starts, and a
--       cancelled one never starts
--   and: starting twice changes nothing the second time.
--
-- The expected people are written out by hand below, from the rules in the
-- header of lib/correos/audience.ts, not computed by the view under test.
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(55);

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_contact(n integer) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  VALUES (pg_temp.cid(n), 'p180-' || n || '@example.test', 'p180-' || n || '@example.test',
          'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00');
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_member(l uuid, n integer, st text, via text, confirmed boolean) RETURNS void AS $$
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note,
                                         basis_recorded_at, consent_notice_version, subscribed_at, unsubscribed_at,
                                         confirmed_at)
  VALUES (l, pg_temp.cid(n), st, via,
          CASE WHEN via = 'signup_form' THEN 'consent_form' ELSE 'manual_verified' END,
          'nota de prueba', '2026-11-01 10:00+00',
          CASE WHEN via = 'signup_form' THEN 'v1' END,
          CASE WHEN st = 'subscribed' THEN '2026-11-01 10:00+00'::timestamptz END,
          CASE WHEN st = 'unsubscribed' THEN '2026-11-02 10:00+00'::timestamptz END,
          CASE WHEN confirmed THEN '2026-11-01 11:00+00'::timestamptz END);
$$ LANGUAGE sql;

-- The people of a campaign's send rows, as contact numbers.
CREATE OR REPLACE FUNCTION pg_temp.people(c uuid) RETURNS text AS $$
  SELECT coalesce(string_agg(right(s.contact_id::text, 3)::int::text, ',' ORDER BY s.contact_id), '')
    FROM public.email_campaign_sends s WHERE s.campaign_id = c;
$$ LANGUAGE sql STABLE;

\set L1 '''18000000-0000-4000-8000-0000000001a1'''
\set L2 '''18000000-0000-4000-8000-0000000001a2'''
\set L3 '''18000000-0000-4000-8000-0000000001a3'''
\set T0 '''2026-11-10 15:00:00+00'''

INSERT INTO public.email_lists (id, name, archived_at) VALUES
  (:L1::uuid, 'Lista 180 uno', NULL),
  (:L2::uuid, 'Lista 180 dos', NULL),
  (:L3::uuid, 'Lista 180 archivada', '2026-11-05 10:00+00');

-- KIT: two invented host sources, defined for this test only (rolled back with it),
-- standing where the upstream host has its own sources (its users and its leads).
CREATE OR REPLACE FUNCTION public.correos_host_sources()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
AS $f$ SELECT ARRAY['host_users', 'web_leads']::text[] $f$;
SELECT pg_temp.mk_contact(n) FROM generate_series(1, 17) AS n;

-- [S2] case by case
SELECT pg_temp.mk_member(:L1::uuid, 1,  'subscribed',   'manual',         false); -- in
SELECT pg_temp.mk_member(:L1::uuid, 2,  'pending',      'signup_form',    false); -- out: pending
SELECT pg_temp.mk_member(:L1::uuid, 3,  'unsubscribed', 'manual',         false); -- out: left the list
SELECT pg_temp.mk_member(:L1::uuid, 4,  'subscribed',   'signup_form',    false); -- out: public form, not confirmed
SELECT pg_temp.mk_member(:L1::uuid, 5,  'subscribed',   'signup_form',    true);  -- in: public form, confirmed
SELECT pg_temp.mk_member(:L1::uuid, 6,  'subscribed',   'manual',         false); -- out: left everything (below)
SELECT pg_temp.mk_member(:L1::uuid, 7,  'subscribed',   'manual',         false); -- out: contact suppressed (below)
SELECT pg_temp.mk_member(:L1::uuid, 8,  'subscribed',   'manual',         false); -- out: fingerprint blocked (below)
SELECT pg_temp.mk_member(:L1::uuid, 9,  'subscribed',   'manual',         false); -- out: erased (below)
SELECT pg_temp.mk_member(:L1::uuid, 10, 'subscribed',   'manual',         false); -- in, on two lists
SELECT pg_temp.mk_member(:L2::uuid, 10, 'subscribed',   'csv_import',     false);
SELECT pg_temp.mk_member(:L3::uuid, 11, 'subscribed',   'manual',         false); -- out: only on an archived list
SELECT pg_temp.mk_member(:L3::uuid, 12, 'subscribed',   'manual',         false); -- in through L2
SELECT pg_temp.mk_member(:L2::uuid, 12, 'subscribed',   'manual',         false);
SELECT pg_temp.mk_member(:L2::uuid, 13, 'subscribed',   'host_users',     false); -- in (L2)
SELECT pg_temp.mk_member(:L1::uuid, 14, 'subscribed',   'web_leads',      false); -- in: not the public form
SELECT pg_temp.mk_member(:L1::uuid, 15, 'subscribed',   'csv_import',     false); -- in

UPDATE public.email_contacts SET unsubscribed_at = '2026-11-03 10:00+00' WHERE id = pg_temp.cid(6);
UPDATE public.email_contacts SET suppressed_at = '2026-11-03 10:00+00', suppression_reason = 'manual' WHERE id = pg_temp.cid(7);
INSERT INTO public.email_suppression (email_hash, reason) VALUES (public.email_address_fingerprint('P180-8@Example.test '), 'bounce');
SELECT ok((public.email_erase_contact(pg_temp.cid(9), '00000000-0000-0000-0000-000000000180'::uuid)->>'erased')::boolean,
  'fixture: person 9 erased');

-- Expected (by hand): L1 -> 1, 5, 10, 14, 15; L2 -> 10, 12, 13; L1+L2 -> 1, 5, 10, 12, 13, 14, 15.
SELECT is(public.email_campaign_audience_count(ARRAY[:L1::uuid], :T0::timestamptz), 5, 'S2: list one: 5 people');
SELECT is(public.email_campaign_audience_count(ARRAY[:L2::uuid], :T0::timestamptz), 3, 'S2: list two: 3 people');
SELECT is(public.email_campaign_audience_count(ARRAY[:L1::uuid, :L2::uuid], :T0::timestamptz), 7,
  'S2: both lists: 7 people (person 10, on both, counted once)');
SELECT is(public.email_campaign_audience_count(ARRAY[:L1::uuid, :L2::uuid, :L1::uuid], :T0::timestamptz), 7,
  'S2: a list named twice changes nothing');
SELECT is(public.email_campaign_audience_count(ARRAY[:L3::uuid], :T0::timestamptz), 0, 'S2: an archived list mails nobody');
SELECT is(public.email_campaign_audience_count('{}'::uuid[], :T0::timestamptz), 0, 'W4: no list: 0');
SELECT is(public.email_campaign_audience_count(NULL, :T0::timestamptz), 0, 'W4: NULL lists: 0');
SELECT is(public.email_campaign_audience_count(ARRAY[gen_random_uuid()], :T0::timestamptz), 0, 'W4: an unknown list: 0');

SELECT is(
  (SELECT string_agg(right(contact_id::text, 3)::int::text, ',' ORDER BY contact_id)
     FROM (SELECT DISTINCT contact_id FROM public.email_mailable_members WHERE list_id = ANY (ARRAY[:L1::uuid, :L2::uuid])) x),
  '1,5,10,12,13,14,15', 'S2: exactly persons 1, 5, 10, 12, 13, 14, 15');

-- =============================================================================
-- Start (send now)
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES
  ('18000000-0000-4000-8000-0000000002e1', 'Campaña 180', ARRAY[:L1::uuid, :L2::uuid]),
  ('18000000-0000-4000-8000-0000000002e2', 'Sin listas', '{}'),
  ('18000000-0000-4000-8000-0000000002e3', 'Solo archivada', ARRAY[:L3::uuid]),
  ('18000000-0000-4000-8000-0000000002e4', '   ', ARRAY[:L1::uuid]);

SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000002e2', :T0::timestamptz),
  '{"ok": false, "code": "no_lists"}'::jsonb, 'W4: no list: refused with no_lists');
SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000002e3', :T0::timestamptz),
  '{"ok": false, "code": "nobody"}'::jsonb, 'W4: nobody: refused with nobody');
SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000002e4', :T0::timestamptz),
  '{"ok": false, "code": "no_subject"}'::jsonb, 'blank subject: refused with no_subject');
SELECT is(public.email_campaign_start(gen_random_uuid(), :T0::timestamptz),
  '{"ok": false, "code": "campaign_not_found"}'::jsonb, 'unknown campaign: campaign_not_found');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends
            WHERE campaign_id IN ('18000000-0000-4000-8000-0000000002e2', '18000000-0000-4000-8000-0000000002e3',
                                  '18000000-0000-4000-8000-0000000002e4')), 0, 'refused starts made no row');
SELECT is((SELECT string_agg(state, ',' ORDER BY id) FROM public.email_campaigns
            WHERE id IN ('18000000-0000-4000-8000-0000000002e2', '18000000-0000-4000-8000-0000000002e3',
                         '18000000-0000-4000-8000-0000000002e4')), 'draft,draft,draft', 'refused starts stay draft');
SELECT throws_ok($$ SELECT public.email_campaign_start(NULL, '2026-11-10 15:00+00') $$, '22023', NULL,
  'start without a campaign id raises 22023');
SELECT throws_ok($$ SELECT public.email_campaign_start('18000000-0000-4000-8000-0000000002e1', NULL) $$, '22023', NULL,
  'start without the time raises 22023');

SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000002e1', :T0::timestamptz),
  '{"ok": true, "started": true, "people": 7}'::jsonb, 'W4/S2: start fixes 7 people, the number the count gave');
SELECT is(pg_temp.people('18000000-0000-4000-8000-0000000002e1'), '1,5,10,12,13,14,15',
  'S2: one row per person: 1, 5, 10, 12, 13, 14, 15 (person 10 once)');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18000000-0000-4000-8000-0000000002e1'),
  public.email_campaign_audience_count(ARRAY[:L1::uuid, :L2::uuid], :T0::timestamptz),
  'W4: rows started = the count for the same lists');
SELECT is((SELECT string_agg(DISTINCT state, ',') FROM public.email_campaign_sends WHERE campaign_id = '18000000-0000-4000-8000-0000000002e1'),
  'pending', 'every row starts pending');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18000000-0000-4000-8000-0000000002e1'
              AND (email IS NOT NULL OR provider_batch_key IS NOT NULL OR first_try_at IS NOT NULL)), 0,
  'rows hold no address copy, no key and no first try yet');
SELECT is((SELECT state || '|' || send_started_at::text FROM public.email_campaigns WHERE id = '18000000-0000-4000-8000-0000000002e1'),
  'sending|2026-11-10 15:00:00+00', 'state sending, send_started_at = the time passed in');

-- People who join after the start are not added; starting twice changes nothing.
SELECT pg_temp.mk_member(:L1::uuid, 16, 'subscribed', 'manual', false);
SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000002e1', :T0::timestamptz + interval '1 hour'),
  '{"ok": true, "state": "sending", "people": 7, "started": false, "already_started": true}'::jsonb,
  'starting twice: already_started, nothing changes');
SELECT is(pg_temp.people('18000000-0000-4000-8000-0000000002e1'), '1,5,10,12,13,14,15', 'S2: a person who joined after the start is not added');
SELECT is((SELECT send_started_at FROM public.email_campaigns WHERE id = '18000000-0000-4000-8000-0000000002e1'),
  :T0::timestamptz, 'the second start keeps the first start time');

-- =============================================================================
-- [S9] Scheduled
-- =============================================================================
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES
  ('18000000-0000-4000-8000-0000000003e1', 'Programada 180', ARRAY[:L1::uuid]),
  ('18000000-0000-4000-8000-0000000003e2', 'Cancelada 180', ARRAY[:L1::uuid]),
  ('18000000-0000-4000-8000-0000000003e3', 'Sin listas 180', '{}'),
  ('18000000-0000-4000-8000-0000000003e4', 'Nadie 180', ARRAY[:L3::uuid]);

SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e1', :T0::timestamptz, :T0::timestamptz),
  '{"ok": false, "code": "time_not_in_future"}'::jsonb, 'S9: a time that is not after now is refused');
SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e3', :T0::timestamptz + interval '1 day', :T0::timestamptz),
  '{"ok": false, "code": "no_lists"}'::jsonb, 'S9: scheduling without a list is refused');
SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e4', :T0::timestamptz + interval '1 day', :T0::timestamptz),
  '{"ok": false, "code": "nobody"}'::jsonb, 'S9: scheduling to nobody is refused');
SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000002e1', :T0::timestamptz + interval '1 day', :T0::timestamptz)->>'code',
  'not_draft', 'S9: a started campaign cannot be scheduled');

SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e1', '2026-11-11 12:00+00', :T0::timestamptz),
  '{"ok": true, "state": "scheduled", "people": 6, "scheduled_at": "2026-11-11T12:00:00+00:00"}'::jsonb,
  'S9: a draft is scheduled for T');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18000000-0000-4000-8000-0000000003e1'), 'scheduled', 'S9: state scheduled');
SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e1', '2026-11-12 12:00+00', :T0::timestamptz)->>'code',
  'not_draft', 'S9: a scheduled campaign is not scheduled again');

SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000003e1', '2026-11-11 11:59:59+00'),
  '{"ok": false, "code": "not_due", "scheduled_at": "2026-11-11T12:00:00+00:00"}'::jsonb, 'S9: one second before T: not started');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18000000-0000-4000-8000-0000000003e1'), 0,
  'S9: before T no row exists');

-- Who gets it is fixed at T: person 1 leaves L1 and person 17 joins before T.
UPDATE public.email_list_members SET state = 'unsubscribed', unsubscribed_at = '2026-11-11 08:00+00', unsubscribed_by = 'person'
 WHERE list_id = :L1::uuid AND contact_id = pg_temp.cid(1);
SELECT pg_temp.mk_member(:L1::uuid, 17, 'subscribed', 'manual', false);

SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000003e1', '2026-11-11 12:00:00+00'),
  '{"ok": true, "started": true, "people": 6}'::jsonb, 'S9: at T it starts');
SELECT is(pg_temp.people('18000000-0000-4000-8000-0000000003e1'), '5,10,14,15,16,17',
  'S9: who gets it is fixed at T (person 1 left before T; persons 16 and 17 joined before T)');
SELECT is((SELECT state || '|' || send_started_at::text FROM public.email_campaigns WHERE id = '18000000-0000-4000-8000-0000000003e1'),
  'sending|2026-11-11 12:00:00+00', 'S9: started at T');
SELECT is(public.email_campaign_cancel('18000000-0000-4000-8000-0000000003e1', '2026-11-11 12:01+00'),
  '{"ok": false, "code": "not_scheduled", "state": "sending"}'::jsonb, 'S9: a started campaign cannot be cancelled');

-- Cancel until it starts.
SELECT is((public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e2', '2026-11-11 12:00+00', :T0::timestamptz))->>'ok',
  'true', 'S9: second campaign scheduled for T');
SELECT is(public.email_campaign_cancel('18000000-0000-4000-8000-0000000003e2', '2026-11-11 11:00+00'),
  '{"ok": true, "state": "cancelled", "already": false}'::jsonb, 'S9: cancelled before T');
SELECT is(public.email_campaign_cancel('18000000-0000-4000-8000-0000000003e2', '2026-11-11 11:05+00'),
  '{"ok": true, "state": "cancelled", "already": true}'::jsonb, 'S9: cancelling twice: already');
SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000003e2', '2026-11-11 12:00+00'),
  '{"ok": false, "code": "not_startable", "state": "cancelled"}'::jsonb, 'S9: a cancelled campaign never starts');
SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000003e2', '2026-11-12 12:00+00')->>'code',
  'not_startable', 'S9: ... not later either');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18000000-0000-4000-8000-0000000003e2'), 0,
  'S9: a cancelled campaign has no row');
SELECT is(public.email_campaign_schedule('18000000-0000-4000-8000-0000000003e2', '2026-11-13 12:00+00', '2026-11-11 12:00+00')->>'code',
  'not_draft', 'S9: a cancelled campaign cannot be scheduled again');
SELECT is((SELECT cancelled_at FROM public.email_campaigns WHERE id = '18000000-0000-4000-8000-0000000003e2'),
  '2026-11-11 11:00+00'::timestamptz, 'S9: cancelled_at is the time passed in, kept by the repeat');
SELECT is(public.email_campaign_cancel('18000000-0000-4000-8000-0000000003e3', :T0::timestamptz),
  '{"ok": false, "code": "not_scheduled", "state": "draft"}'::jsonb, 'S9: a draft is not cancelled (only a scheduled campaign)');
SELECT is(public.email_campaign_cancel(gen_random_uuid(), :T0::timestamptz),
  '{"ok": false, "code": "campaign_not_found"}'::jsonb, 'cancel of an unknown campaign: campaign_not_found');

-- A draft can still be sent at once while scheduled ones wait: a draft with
-- scheduled_at NULL starts immediately.
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES
  ('18000000-0000-4000-8000-0000000003e5', 'Ahora 180', ARRAY[:L2::uuid]);
SELECT is(public.email_campaign_start('18000000-0000-4000-8000-0000000003e5', :T0::timestamptz)->>'people', '3',
  'a draft started now: list two, 3 people');
SELECT is(pg_temp.people('18000000-0000-4000-8000-0000000003e5'), '10,12,13', 'list two: persons 10, 12, 13');

-- Nobody the rule leaves out reached any campaign.
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE contact_id = pg_temp.cid(9)), 0,
  'S2: the erased person is in no campaign');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE contact_id IN (pg_temp.cid(2), pg_temp.cid(3), pg_temp.cid(4),
             pg_temp.cid(6), pg_temp.cid(7), pg_temp.cid(8), pg_temp.cid(11))), 0,
  'S2: pending, left, unconfirmed, left-everything, suppressed, blocked and archived-only people are in no campaign');

-- The count follows the rule as it is now (person 1 left L1 meanwhile).
SELECT is(public.email_campaign_audience_count(ARRAY[:L1::uuid], '2026-11-11 12:00+00'), 6,
  'W4: the count is "who would be mailed now"');

SELECT * FROM finish();
ROLLBACK;
