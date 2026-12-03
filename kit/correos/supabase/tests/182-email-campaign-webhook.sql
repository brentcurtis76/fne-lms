-- Correos kit pgTAP test, adapted from the upstream test 182-email-campaign-webhook.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3, part 1 — webhook events for campaign mail, the
-- unsubscribe stamp, and the report (pgTAP). The clock is passed in.
--
-- Covers the database half of:
--   R1  delivered, opened, clicked, bounced and complained stamp the send row
--       once (the earliest time wins); a permanent bounce, a bounce of
--       unspecified permanence and a complaint block the address the way
--       release 1 blocks (fingerprint in email_suppression with the reason,
--       the contact's suppression stamp), so it is in no later send; a
--       temporary bounce only stamps; the unsubscribe through a campaign
--       email stamps that send
--   R2  the same svix id again (or ten times) changes nothing and says so;
--       storing the event and applying it happen together
--   R3  an event that arrives before Resend's id was saved is kept and
--       applied when email_campaign_note saves the id
--   R6  the report equals the rows
--   and: a detail that holds an address is not stored.
--
-- Cannot show here (one session): two calls with the same svix id at the
-- same moment. The primary key on svix_id under ON CONFLICT DO NOTHING makes
-- the second wait for the first and then do nothing; that wait is not
-- exercised by pgTAP.
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(55);

CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.addr(n integer) RETURNS text AS $$
  SELECT 'p182-' || n || '@correos-prueba.invalid';
$$ LANGUAGE sql IMMUTABLE;

\set L '''18200000-0000-4000-8000-0000000001a1'''
\set CW '''18200000-0000-4000-8000-0000000002e1'''

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE status IN ('pending', 'sending')), 0,
  'premise: no other campaign has rows waiting or in flight');
-- The one settings row, written whether or not a row exists, so the test does not rely on the
-- row a migration seeds (the release rehearsal runs the tests on a database without seeded rows).
INSERT INTO public.email_settings (id, daily_limit) VALUES (true, 182)
ON CONFLICT (id) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;
SELECT is(public.email_settings_set_daily_limit(1000, '2026-11-24 12:00+00')->>'daily_limit', '1000', 'limit 1000');

INSERT INTO public.email_lists (id, name) VALUES (:L::uuid, 'Lista 182');
INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
SELECT pg_temp.cid(n), pg_temp.addr(n), pg_temp.addr(n), 'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00'
  FROM generate_series(1, 6) AS n;
INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note, basis_recorded_at, subscribed_at)
SELECT :L::uuid, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00'
  FROM generate_series(1, 6) AS n;
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES (:CW::uuid, 'Campaña 182', ARRAY[:L::uuid]);
SELECT is(public.email_campaign_start(:CW::uuid, '2026-11-24 13:00+00')->>'people', '6', 'a campaign of 6');

CREATE TEMP TABLE w_claim (c jsonb);
INSERT INTO w_claim VALUES (public.email_campaign_claim('2026-11-24 13:01+00', 100, interval '5 minutes'));
SELECT is((SELECT jsonb_array_length(c->'rows') FROM w_claim), 6, 'one group of 6 in flight');

-- The Resend id each person will get: 're_w' || n.
CREATE OR REPLACE FUNCTION pg_temp.send_of(n integer) RETURNS uuid AS $$
  SELECT id FROM public.email_campaign_sends WHERE contact_id = pg_temp.cid(n) AND campaign_id = '18200000-0000-4000-8000-0000000002e1';
$$ LANGUAGE sql STABLE;

-- =============================================================================
-- [R3] Early: the event comes before our note of Resend's yes
-- =============================================================================
SELECT is(public.email_campaign_webhook_event('msg_182_early', 'delivered', 're_w1', '2026-11-24 13:01:05+00',
            '{"note": "sin direcciones"}'::jsonb, NULL, '2026-11-24 13:01:06+00'),
  '{"ok": true, "outcome": "kept"}'::jsonb, 'R3: no send row has re_w1 yet: the event is kept');
SELECT is((SELECT (applied_at IS NULL)::text || '|' || event_type || '|' || (send_id IS NULL)::text FROM public.email_webhook_events WHERE svix_id = 'msg_182_early'),
  'true|email.delivered|true', 'R3: kept, marked not applied');
SELECT is(public.email_campaign_webhook_event('msg_182_early', 'delivered', 're_w1', '2026-11-24 13:01:05+00', '{}'::jsonb, NULL, '2026-11-24 13:01:07+00'),
  '{"ok": true, "outcome": "repeat"}'::jsonb, 'R2: the kept event repeated: repeat');

SELECT is(public.email_campaign_note(c->>'batch_key', 'accepted',
            (SELECT jsonb_agg(jsonb_build_object('send_id', pg_temp.send_of(n), 'resend_email_id', 're_w' || n)) FROM generate_series(1, 6) n),
            NULL, '2026-11-24 13:01:10+00')->>'events_applied', '1',
  'R3: the note saves the ids and applies the kept event in the same call') FROM w_claim;
SELECT is((SELECT delivered_at FROM public.email_campaign_sends WHERE id = pg_temp.send_of(1)), '2026-11-24 13:01:05+00'::timestamptz,
  'R3: the early delivery stamped the row with the event time');
SELECT is((SELECT (applied_at = '2026-11-24 13:01:10+00')::text || '|' || (send_id = pg_temp.send_of(1))::text FROM public.email_webhook_events WHERE svix_id = 'msg_182_early'),
  'true|true', 'R3: the kept event is now applied to that row');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = :CW::uuid), 'sent', 'the campaign is sent');

-- =============================================================================
-- [R1/R2] Once, repeated, earliest wins
-- =============================================================================
SELECT is(public.email_campaign_webhook_event('msg_182_d2', 'delivered', 're_w2', '2026-11-24 13:02:00+00', '{}'::jsonb, NULL, '2026-11-24 13:02:01+00'),
  jsonb_build_object('ok', true, 'outcome', 'applied', 'send_id', pg_temp.send_of(2), 'blocked', false), 'R1: delivered applied');
SELECT is((SELECT array_agg(public.email_campaign_webhook_event('msg_182_d2', 'delivered', 're_w2', '2026-11-24 13:02:00+00', '{}'::jsonb, NULL,
                                                              '2026-11-24 13:03:00+00'::timestamptz + n * interval '1 second')->>'outcome')
             FROM generate_series(1, 10) n)::text,
  '{repeat,repeat,repeat,repeat,repeat,repeat,repeat,repeat,repeat,repeat}', 'R2: the same svix id ten more times: repeat each time');
SELECT is((SELECT count(*)::int FROM public.email_webhook_events WHERE svix_id = 'msg_182_d2'), 1, 'R2: stored once');
SELECT is(public.email_campaign_webhook_event('msg_182_d2', 'complained', 're_w2', '2026-11-24 13:04:00+00', '{}'::jsonb, NULL, '2026-11-24 13:04:01+00')->>'outcome',
  'repeat', 'R2: a repeated svix id is a repeat even if the rest differs');
SELECT is((SELECT complained_at IS NULL FROM public.email_campaign_sends WHERE id = pg_temp.send_of(2)), true, 'R2: ... and changes nothing');

SELECT is(public.email_campaign_webhook_event('msg_182_d2b', 'delivered', 're_w2', '2026-11-24 13:01:30+00', '{}'::jsonb, NULL, '2026-11-24 13:05:00+00')->>'outcome',
  'applied', 'a second delivery event (new svix id) with an earlier time');
SELECT is((SELECT delivered_at FROM public.email_campaign_sends WHERE id = pg_temp.send_of(2)), '2026-11-24 13:01:30+00'::timestamptz,
  'R1: the earliest time wins');
SELECT is(public.email_campaign_webhook_event('msg_182_d2c', 'delivered', 're_w2', '2026-11-24 14:00:00+00', '{}'::jsonb, NULL, '2026-11-24 14:00:01+00')->>'outcome',
  'applied', 'a later delivery event');
SELECT is((SELECT delivered_at FROM public.email_campaign_sends WHERE id = pg_temp.send_of(2)), '2026-11-24 13:01:30+00'::timestamptz,
  'R1: a later time does not move the stamp');

SELECT is(public.email_campaign_webhook_event('msg_182_o2', 'opened', 're_w2', '2026-11-24 13:10:00+00', '{}'::jsonb, NULL, '2026-11-24 13:10:01+00')->>'outcome',
  'applied', 'opened applied');
SELECT is(public.email_campaign_webhook_event('msg_182_k2', 'clicked', 're_w2', '2026-11-24 13:11:00+00', '{"link": "https://example.test/x"}'::jsonb, NULL, '2026-11-24 13:11:01+00')->>'outcome',
  'applied', 'clicked applied');
SELECT is((SELECT opened_at::text || '|' || clicked_at::text FROM public.email_campaign_sends WHERE id = pg_temp.send_of(2)),
  '2026-11-24 13:10:00+00|2026-11-24 13:11:00+00', 'R1: opened and clicked stamped');
SELECT is((SELECT detail FROM public.email_webhook_events WHERE svix_id = 'msg_182_k2'), '{"link": "https://example.test/x"}'::jsonb,
  'a detail without an address is stored');

-- =============================================================================
-- [R1] Blocking
-- =============================================================================
SELECT is(public.email_campaign_webhook_event('msg_182_b3', 'bounced', 're_w3', '2026-11-24 13:20:00+00', '{"bounce": "Permanent"}'::jsonb, true, '2026-11-24 13:20:01+00')->>'blocked',
  'true', 'R1: a permanent bounce blocks');
SELECT is((SELECT reason FROM public.email_suppression WHERE email_hash = public.email_address_fingerprint(pg_temp.addr(3))), 'bounce',
  'R1: the fingerprint is in email_suppression with reason bounce');
SELECT is((SELECT suppressed_at::text || '|' || suppression_reason FROM public.email_contacts WHERE id = pg_temp.cid(3)),
  '2026-11-24 13:20:01+00|bounce', 'R1: the contact is stamped suppressed (bounce)');
SELECT is((SELECT bounced_at::text || '|' || bounce_permanent::text FROM public.email_campaign_sends WHERE id = pg_temp.send_of(3)),
  '2026-11-24 13:20:00+00|true', 'R1: the send row is stamped bounced, permanent');

SELECT is(public.email_campaign_webhook_event('msg_182_b4', 'bounced', 're_w4', '2026-11-24 13:21:00+00', '{"bounce": "Transient"}'::jsonb, false, '2026-11-24 13:21:01+00')->>'blocked',
  'false', 'R1: a temporary bounce does not block');
SELECT is((SELECT count(*)::int FROM public.email_suppression WHERE email_hash = public.email_address_fingerprint(pg_temp.addr(4))), 0,
  'R1: no fingerprint for the temporary bounce');
SELECT is((SELECT suppressed_at IS NULL FROM public.email_contacts WHERE id = pg_temp.cid(4)), true, 'R1: the contact is not suppressed');
SELECT is((SELECT bounced_at::text || '|' || bounce_permanent::text FROM public.email_campaign_sends WHERE id = pg_temp.send_of(4)),
  '2026-11-24 13:21:00+00|false', 'R1: ... it only stamps');
SELECT is((SELECT event_type || '|' || bounce_permanent::text FROM public.email_webhook_events WHERE svix_id = 'msg_182_b4'),
  'email.bounced|false', 'the event keeps whether the bounce was permanent');

SELECT is(public.email_campaign_webhook_event('msg_182_b5', 'bounced', 're_w5', '2026-11-24 13:22:00+00', '{}'::jsonb, NULL, '2026-11-24 13:22:01+00')->>'blocked',
  'true', 'R1: a bounce that does not say whether it is permanent blocks (the stricter reading)');

SELECT is(public.email_campaign_webhook_event('msg_182_c6', 'complained', 're_w6', '2026-11-24 13:23:00+00', '{}'::jsonb, NULL, '2026-11-24 13:23:01+00')->>'blocked',
  'true', 'R1: a complaint blocks');
SELECT is((SELECT reason FROM public.email_suppression WHERE email_hash = public.email_address_fingerprint(pg_temp.addr(6))), 'complaint',
  'R1: reason complaint');
SELECT is((SELECT complained_at FROM public.email_campaign_sends WHERE id = pg_temp.send_of(6)), '2026-11-24 13:23:00+00'::timestamptz,
  'R1: the send row is stamped complained');

-- An address that was already blocked keeps its first reason.
SELECT is(public.email_campaign_webhook_event('msg_182_c3', 'complained', 're_w3', '2026-11-24 13:30:00+00', '{}'::jsonb, NULL, '2026-11-24 13:30:01+00')->>'outcome',
  'applied', 'a complaint after a bounce');
SELECT is((SELECT reason FROM public.email_suppression WHERE email_hash = public.email_address_fingerprint(pg_temp.addr(3)))
          || '|' || (SELECT suppression_reason FROM public.email_contacts WHERE id = pg_temp.cid(3)),
  'bounce|bounce', 'nothing is overwritten: the first block keeps its reason');

-- Blocked people are in no later send.
SELECT is(public.email_campaign_audience_count(ARRAY[:L::uuid], '2026-11-24 15:00+00'), 3,
  'R1/S2: 6 minus the three blocked (permanent, unspecified bounce, complaint) = 3; the temporary bounce stays');
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES ('18200000-0000-4000-8000-0000000002e2', 'Campaña 182 b', ARRAY[:L::uuid]);
SELECT is(public.email_campaign_start('18200000-0000-4000-8000-0000000002e2', '2026-11-24 15:00+00')->>'people', '3', 'R1: the next campaign has 3');
SELECT is((SELECT string_agg(right(contact_id::text, 1), ',' ORDER BY contact_id) FROM public.email_campaign_sends
            WHERE campaign_id = '18200000-0000-4000-8000-0000000002e2'), '1,2,4', 'R1: persons 1, 2 and 4 (not 3, 5, 6)');
SELECT is(public.email_campaign_stop('18200000-0000-4000-8000-0000000002e2', '2026-11-24 15:01+00')->>'cancelled', '3', '(that campaign stopped again)');

-- =============================================================================
-- Arguments and detail
-- =============================================================================
SELECT is(public.email_campaign_webhook_event('msg_182_addr', 'opened', 're_w1', '2026-11-24 13:40:00+00',
            '{"to": "p182-1@correos-prueba.invalid"}'::jsonb, NULL, '2026-11-24 13:40:01+00')->>'outcome', 'applied', 'an event whose detail holds an address');
SELECT is((SELECT detail FROM public.email_webhook_events WHERE svix_id = 'msg_182_addr'), '{"dropped": true}'::jsonb,
  'the address-holding detail is not stored');
SELECT throws_ok($$ SELECT public.email_campaign_webhook_event('msg_182_x', 'email.sent', 're_w1', now(), '{}', NULL, '2026-11-24 13:50+00') $$,
  '22023', NULL, 'an unknown type raises 22023');
SELECT throws_ok($$ SELECT public.email_campaign_webhook_event('', 'opened', 're_w1', NULL, '{}', NULL, '2026-11-24 13:50+00') $$,
  '22023', NULL, 'a blank svix id raises 22023');
SELECT throws_ok($$ SELECT public.email_campaign_webhook_event('msg_182_y', 'opened', ' ', NULL, '{}', NULL, '2026-11-24 13:50+00') $$,
  '22023', NULL, 'a blank Resend id raises 22023');

-- =============================================================================
-- Unsubscribe through a campaign email
-- =============================================================================
SELECT is(public.email_campaign_note_unsubscribe(pg_temp.send_of(1),
            (SELECT unsubscribe_token FROM public.email_contacts WHERE id = pg_temp.cid(1)), '2026-11-24 16:00+00'),
  '{"ok": true, "stamped": true}'::jsonb, 'R1: the person''s own token stamps the send');
SELECT is(public.email_campaign_note_unsubscribe(pg_temp.send_of(1),
            (SELECT unsubscribe_token FROM public.email_contacts WHERE id = pg_temp.cid(1)), '2026-11-24 16:05+00'),
  '{"ok": true, "stamped": false}'::jsonb, 'twice: stamped once');
SELECT is(public.email_campaign_note_unsubscribe(pg_temp.send_of(2),
            (SELECT unsubscribe_token FROM public.email_contacts WHERE id = pg_temp.cid(1)), '2026-11-24 16:05+00'),
  '{"ok": false, "code": "not_found"}'::jsonb, 'another person''s token stamps nothing');
SELECT is((SELECT unsubscribed_at FROM public.email_campaign_sends WHERE id = pg_temp.send_of(1)), '2026-11-24 16:00+00'::timestamptz,
  'the stamp keeps the first time');

-- =============================================================================
-- [R6] The report equals the rows
-- =============================================================================
SELECT is((public.email_campaign_report(:CW::uuid, '2026-11-24 17:00+00')->'counts') - 'skipped_by_reason' - 'went_today_campaign',
  '{"sent": 6, "failed": 0, "opened": 2, "people": 6, "bounced": 3, "clicked": 1, "skipped": 0, "unknown": 0, "waiting": 0,
    "cancelled": 0, "delivered": 2, "in_flight": 0, "complained": 2, "unsubscribed": 1, "bounced_permanent": 2}'::jsonb,
  'R6: sent 6, delivered 2, opened 2, clicked 1, bounced 3 (2 permanent), complained 2, unsubscribed 1');
SELECT is((public.email_campaign_report(:CW::uuid, '2026-11-24 17:00+00')->'counts'->>'opened')::int,
  (SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = :CW::uuid AND opened_at IS NOT NULL),
  'R6: opened equals the rows (one open per row, however many events)');
SELECT is((SELECT count(*)::int FROM public.email_webhook_events WHERE resend_email_id LIKE 're_w%' AND applied_at IS NULL), 0,
  'every event of this campaign is applied');

SELECT * FROM finish();
ROLLBACK;
