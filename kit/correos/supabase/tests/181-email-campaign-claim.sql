-- Correos kit pgTAP test, adapted from the upstream test 181-email-campaign-claim.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 3, part 1 — claiming groups, noting outcomes, the daily
-- limit, "stop the rest" and the report (pgTAP). The clock is passed in.
--
-- Covers the database half of:
--   S1  12,000 invented contacts claimed to the end in groups of 100: every
--       row exactly once, every address once, every row sent with its group
--       key and Resend id; (a) two runs whose claims overlap (both claim
--       before either notes) get disjoint groups; (b) a run that dies after
--       Resend's yes and before the note: later runs finish the work
--   S3  left every chosen list, left everything, blocked, erased after the
--       start: skipped with the reason, the address never handed out; a
--       person who left one of two chosen lists still gets it; at a retry, a
--       person no longer mailable is not handed out again (closed unknown)
--   S5  the retry hands back the same rows with the same key; rows are never
--       regrouped; no row stays claimed
--   S6  a group still unanswered 12 hours after its first try is closed as
--       unknown, never tried again, and the campaign can finish
--   S7  the daily limit: two campaigns, oldest first; a group in flight
--       counts; 23:59 and 00:01 Chile time are different days; the two
--       summer-time changes (April: a 25-hour day; September: a 23-hour day)
--   S8  "stop the rest": final; the group already claimed keeps its fate,
--       nothing else leaves; the rest is cancelled
--   S4  (database half) a row the outbound policy refused is skipped (policy)
--       and does not count against the limit
--   S12/R6 the report equals the rows
--   and: noting the same outcome twice changes nothing; the daily-limit
--   setter refuses anything but a positive whole number.
--
-- WHAT THIS FILE CANNOT SHOW. pgTAP runs in ONE session, so "two runs at the
-- same moment" is shown as interleaving (run A claims, run B claims, B notes,
-- A notes), not as two transactions racing. The locks that make the real race
-- safe — the settings row taken FOR UPDATE at the start of every claim, the
-- pending rows taken FOR UPDATE SKIP LOCKED, the advisory lock per Resend id,
-- and the svix-id primary key under ON CONFLICT — are present in the
-- functions (see their header) but are not exercised by two sessions here.
-- dblink is not usable on this stand (the postgres role is not a superuser).
--
-- Invented people only. Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(125);

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18100000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.addr(n integer) RETURNS text AS $$
  SELECT 'p181-' || n || '@example.test';
$$ LANGUAGE sql IMMUTABLE;

-- People first..last, each subscribed (manual) on list l.
CREATE OR REPLACE FUNCTION pg_temp.mk_people(first integer, last integer, l uuid) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  SELECT pg_temp.cid(n), pg_temp.addr(n), pg_temp.addr(n), 'manual', 'manual_verified', 'nota de prueba',
         '2026-11-01 10:00+00', '2026-11-01 10:00+00'
    FROM generate_series(first, last) AS n
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  SELECT l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00'
    FROM generate_series(first, last) AS n;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_list(id uuid, name text) RETURNS void AS $$
  INSERT INTO public.email_lists (id, name) VALUES (id, name);
$$ LANGUAGE sql;

-- A campaign on lists ls, started at t.
CREATE OR REPLACE FUNCTION pg_temp.mk_started(id uuid, ls uuid[], t timestamptz) RETURNS jsonb AS $$
  INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES (id, 'Campaña 181', ls);
  SELECT public.email_campaign_start(id, t);
$$ LANGUAGE sql;

-- The engine's "Resend said yes": every row of the claim gets 're_' || send id
-- (a retry of the same rows gets the same ids, as Resend's idempotency does).
CREATE OR REPLACE FUNCTION pg_temp.accept(c jsonb, t timestamptz) RETURNS jsonb AS $$
  SELECT public.email_campaign_note(c->>'batch_key', 'accepted',
           (SELECT jsonb_agg(jsonb_build_object('send_id', r->>'send_id', 'resend_email_id', 're_' || (r->>'send_id')))
              FROM jsonb_array_elements(c->'rows') r),
           NULL, t);
$$ LANGUAGE sql;

-- One timer run that claims (groups of 100) and notes yes; says what it got.
CREATE OR REPLACE FUNCTION pg_temp.claim_note_any(t timestamptz) RETURNS text AS $$
DECLARE c jsonb;
BEGIN
  c := public.email_campaign_claim(t, 100, interval '5 minutes');
  IF c->>'outcome' = 'group' THEN PERFORM pg_temp.accept(c, t); END IF;
  RETURN (c->>'outcome') || ':' || coalesce(jsonb_array_length(c->'rows'), 0);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION pg_temp.ids(c jsonb) RETURNS text AS $$
  SELECT coalesce(string_agg(r->>'send_id', ',' ORDER BY r->>'send_id'), '') FROM jsonb_array_elements(c->'rows') r;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.contacts_of(c jsonb) RETURNS text AS $$
  SELECT coalesce(string_agg(right(r->>'contact_id', 6)::int::text, ',' ORDER BY r->>'contact_id'), '')
    FROM jsonb_array_elements(c->'rows') r;
$$ LANGUAGE sql IMMUTABLE;

-- Every number of the report against a count over the rows.
CREATE OR REPLACE FUNCTION pg_temp.report_matches(c uuid, t timestamptz) RETURNS boolean AS $$
  WITH r AS (SELECT public.email_campaign_report(c, t)->'counts' AS j),
       s AS (SELECT * FROM public.email_campaign_sends WHERE campaign_id = c)
  SELECT (r.j->>'people')::int     = (SELECT count(*) FROM s)
     AND (r.j->>'sent')::int       = (SELECT count(*) FROM s WHERE state = 'sent')
     AND (r.j->>'failed')::int     = (SELECT count(*) FROM s WHERE state = 'failed')
     AND (r.j->>'unknown')::int    = (SELECT count(*) FROM s WHERE state = 'unknown')
     AND (r.j->>'skipped')::int    = (SELECT count(*) FROM s WHERE state = 'skipped')
     AND (r.j->>'cancelled')::int  = (SELECT count(*) FROM s WHERE state = 'cancelled')
     AND (r.j->>'waiting')::int    = (SELECT count(*) FROM s WHERE state = 'pending')
     AND (r.j->>'in_flight')::int  = (SELECT count(*) FROM s WHERE state = 'sending')
     AND (r.j->>'delivered')::int  = (SELECT count(*) FROM s WHERE delivered_at IS NOT NULL)
     AND (r.j->>'opened')::int     = (SELECT count(*) FROM s WHERE opened_at IS NOT NULL)
     AND (r.j->>'clicked')::int    = (SELECT count(*) FROM s WHERE clicked_at IS NOT NULL)
     AND (r.j->>'bounced')::int    = (SELECT count(*) FROM s WHERE bounced_at IS NOT NULL)
     AND (r.j->>'complained')::int = (SELECT count(*) FROM s WHERE complained_at IS NOT NULL)
     AND (r.j->>'unsubscribed')::int = (SELECT count(*) FROM s WHERE unsubscribed_at IS NOT NULL)
     AND (SELECT sum(v::int) FROM jsonb_each_text(r.j->'skipped_by_reason') AS e(k, v)) = (r.j->>'skipped')::int
     AND (r.j->>'people')::int = (r.j->>'sent')::int + (r.j->>'failed')::int + (r.j->>'unknown')::int
                               + (r.j->>'skipped')::int + (r.j->>'cancelled')::int + (r.j->>'waiting')::int
                               + (r.j->>'in_flight')::int
    FROM r;
$$ LANGUAGE sql STABLE;

CREATE TEMP TABLE claims_log (seq integer, run text, batch_key text, retry boolean, send_id uuid, address text);

CREATE OR REPLACE FUNCTION pg_temp.log(seq integer, run text, c jsonb) RETURNS void AS $$
  INSERT INTO claims_log
  SELECT seq, run, c->>'batch_key', (c->>'retry')::boolean, (r->>'send_id')::uuid, r->>'address'
    FROM jsonb_array_elements(coalesce(c->'rows', '[]'::jsonb)) r;
$$ LANGUAGE sql;

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE status IN ('pending', 'sending')), 0,
  'premise: no other campaign has rows waiting or in flight');

-- =============================================================================
-- Settings: the daily limit
-- =============================================================================
-- The one settings row, with an invented limit. Written whether or not a row exists, so the
-- test does not rely on the row a migration seeds (the release rehearsal runs the tests on a
-- database without seeded rows); the check after the refused calls compares with this row.
INSERT INTO public.email_settings (id, daily_limit) VALUES (true, 181)
ON CONFLICT (id) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;
SELECT throws_ok($$ SELECT public.email_settings_set_daily_limit(0, '2026-11-10 12:00+00') $$, '22023', NULL, 'daily limit 0 refused');
SELECT throws_ok($$ SELECT public.email_settings_set_daily_limit(-5, '2026-11-10 12:00+00') $$, '22023', NULL, 'daily limit -5 refused');
SELECT throws_ok($$ SELECT public.email_settings_set_daily_limit(NULL, '2026-11-10 12:00+00') $$, '22023', NULL, 'daily limit NULL refused');
SELECT is((SELECT string_agg(id::text || '=' || daily_limit, ',' ORDER BY id) FROM public.email_settings), 'true=181',
  'the refused calls left the one settings row at limit 181');
SELECT is(public.email_settings_set_daily_limit(20000, '2026-11-10 12:00+00'), '{"ok": true, "daily_limit": 20000}'::jsonb,
  'daily limit set to 20000');
SELECT is((SELECT count(*)::int FROM public.email_settings), 1, 'still exactly one settings row');

-- =============================================================================
-- [S1] 12,000 invented contacts, groups of 100, overlap and a dying run
-- =============================================================================
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000a0001', 'Lista 181 A');
SELECT pg_temp.mk_people(1, 12000, '18100000-0000-4000-8000-0000000a0001');
-- Fresh statistics for the 12,000 rows this transaction just wrote, so the
-- planner does not plan for the handful of rows an earlier vacuum saw (on a
-- reused stand that turns the run from seconds into many minutes).
ANALYZE public.email_contacts, public.email_list_members, public.email_lists, public.email_suppression;
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000a00e1', ARRAY['18100000-0000-4000-8000-0000000a0001'::uuid],
                             '2026-11-10 13:00+00')->>'people', '12000', 'S1: the campaign starts with 12,000 people');
ANALYZE public.email_campaign_sends, public.email_campaigns;

-- Timer runs one minute apart. Run 10 is two runs overlapping (A and B both
-- claim before either notes). Run 20 dies after Resend's yes, before the note.
CREATE OR REPLACE FUNCTION pg_temp.drive_s1() RETURNS text AS $$
DECLARE
  i integer := 0;
  t timestamptz := '2026-11-10 13:00+00';
  c jsonb; a jsonb; b jsonb;
BEGIN
  LOOP
    i := i + 1;
    t := t + interval '1 minute';
    IF i > 400 THEN RAISE EXCEPTION 'runaway'; END IF;
    IF i = 10 THEN
      a := public.email_campaign_claim(t, 100, interval '5 minutes');
      b := public.email_campaign_claim(t, 100, interval '5 minutes');
      PERFORM pg_temp.log(i, 'A', a);
      PERFORM pg_temp.log(i, 'B', b);
      PERFORM pg_temp.accept(b, t);
      PERFORM pg_temp.accept(a, t);
      CONTINUE;
    END IF;
    c := public.email_campaign_claim(t, 100, interval '5 minutes');
    EXIT WHEN c->>'outcome' <> 'group';
    PERFORM pg_temp.log(i, CASE WHEN i = 20 THEN 'dies' ELSE 'run' END, c);
    CONTINUE WHEN i = 20;
    PERFORM pg_temp.accept(c, t);
  END LOOP;
  RETURN (c->>'outcome') || '|' || i;
END;
$$ LANGUAGE plpgsql;

SELECT is(split_part(pg_temp.drive_s1(), '|', 1), 'nothing_pending', 'S1: the runs end with nothing pending');

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000a00e1' AND state = 'sent'),
  12000, 'S1: all 12,000 rows are sent');
SELECT is((SELECT count(DISTINCT resend_email_id)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000a00e1'),
  12000, 'S1: 12,000 distinct Resend ids');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000a00e1'
             AND (provider_batch_key IS NULL OR resend_email_id IS NULL OR sent_at IS NULL OR first_try_at IS NULL)), 0,
  'S1: every row carries its group key, its Resend id, sent_at and first try');
SELECT is((SELECT count(DISTINCT batch_key)::int FROM claims_log WHERE NOT retry), 120, 'S1: 120 new groups');
SELECT is((SELECT max(n)::int FROM (SELECT count(*) AS n FROM claims_log WHERE NOT retry GROUP BY batch_key) x), 100,
  'S1: no group holds more than 100 rows');
SELECT is((SELECT count(*)::int FROM claims_log WHERE NOT retry), 12000, 'S1: 12,000 rows handed out in new groups');
SELECT is((SELECT count(DISTINCT send_id)::int FROM claims_log WHERE NOT retry), 12000, 'S1: ... each row in exactly one new group');
SELECT is((SELECT count(DISTINCT address)::int FROM claims_log WHERE NOT retry), 12000, 'S1: ... each address handed out in one new group only');
SELECT is((SELECT count(*)::int FROM claims_log l JOIN public.email_campaign_sends s ON s.id = l.send_id
            WHERE s.provider_batch_key IS DISTINCT FROM l.batch_key), 0,
  'S1/S5: every row keeps the key of the group that handed it out (never regrouped)');
SELECT is((SELECT count(*)::int FROM claims_log a JOIN claims_log b ON a.send_id = b.send_id
            WHERE a.run = 'A' AND b.run = 'B'), 0, 'S1a: the two overlapping runs got disjoint groups');
SELECT is((SELECT count(*)::int FROM claims_log WHERE run IN ('A', 'B')), 200, 'S1a: ... of 100 rows each');
SELECT is((SELECT count(DISTINCT batch_key)::int FROM claims_log WHERE retry), 1, 'S1b/S5: exactly one group was handed back');
SELECT is((SELECT min(batch_key) FROM claims_log WHERE retry), (SELECT min(batch_key) FROM claims_log WHERE run = 'dies'),
  'S5: the retry has the dying run''s key');
SELECT is((SELECT string_agg(send_id::text, ',' ORDER BY send_id) FROM claims_log WHERE retry),
          (SELECT string_agg(send_id::text, ',' ORDER BY send_id) FROM claims_log WHERE run = 'dies'),
  'S5: the retry has exactly the dying run''s rows');
SELECT is((SELECT min(seq) - (SELECT min(seq) FROM claims_log WHERE run = 'dies') FROM claims_log WHERE retry), 6,
  'S5: handed back by the first run after the claim went stale (5 minutes)');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000a00e1'), 'sent', 'S1: the campaign is sent');
SELECT isnt((SELECT completed_at FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000a00e1'), NULL, 'S1: completed_at set');
SELECT ok(pg_temp.report_matches('18100000-0000-4000-8000-0000000a00e1', '2026-11-10 16:00+00'), 'R6: S1 report equals the rows');
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000000a00e1', '2026-11-10 16:00+00')->'counts'->>'sent'), '12000',
  'R6: S1 report says 12,000 sent');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE state = 'sending'), 0, 'S5: no row stays claimed');

-- =============================================================================
-- [S5/S6] The retry, and 12 hours
-- =============================================================================
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000b0001', 'Lista 181 B');
SELECT pg_temp.mk_people(20001, 20003, '18100000-0000-4000-8000-0000000b0001');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000b00e1', ARRAY['18100000-0000-4000-8000-0000000b0001'::uuid],
                             '2026-11-12 13:00+00')->>'people', '3', 'S6: a campaign of 3');

CREATE TEMP TABLE b_claims (step text, c jsonb);
INSERT INTO b_claims VALUES ('first', public.email_campaign_claim('2026-11-12 13:00+00', 100, interval '5 minutes'));
SELECT is((SELECT c->>'outcome' || '|' || (c->>'retry') || '|' || jsonb_array_length(c->'rows') FROM b_claims WHERE step = 'first'),
  'group|false|3', 'S5: a group of 3 is handed out (the run will die)');
SELECT is(public.email_campaign_claim('2026-11-12 13:02+00', 100, interval '5 minutes')->>'outcome', 'nothing_pending',
  'S5: two minutes later the group is not stale yet: nothing to do');
INSERT INTO b_claims VALUES ('retry1', public.email_campaign_claim('2026-11-12 13:06+00', 100, interval '5 minutes'));
SELECT is((SELECT c->>'retry' FROM b_claims WHERE step = 'retry1'), 'true', 'S5: six minutes later: a retry');
SELECT is((SELECT c->>'batch_key' FROM b_claims WHERE step = 'retry1'), (SELECT c->>'batch_key' FROM b_claims WHERE step = 'first'),
  'S5: same key');
SELECT is((SELECT pg_temp.ids(c) FROM b_claims WHERE step = 'retry1'), (SELECT pg_temp.ids(c) FROM b_claims WHERE step = 'first'),
  'S5: same rows');
SELECT is((SELECT (c->'rows')::text FROM b_claims WHERE step = 'retry1'), (SELECT (c->'rows')::text FROM b_claims WHERE step = 'first'),
  'S5: same addresses and tokens, in the same order');
SELECT is((SELECT string_agg(DISTINCT first_try_at::text || '|' || claimed_at::text, ',') FROM public.email_campaign_sends
            WHERE campaign_id = '18100000-0000-4000-8000-0000000b00e1'),
  '2026-11-12 13:00:00+00|2026-11-12 13:06:00+00', 'S5: the first try stays, the claim time is fresh');
INSERT INTO b_claims VALUES ('retry2', public.email_campaign_claim('2026-11-13 00:50+00', 100, interval '5 minutes'));
SELECT is((SELECT c->>'retry' || '|' || (c->>'batch_key' = (SELECT c->>'batch_key' FROM b_claims WHERE step = 'first'))::text
             FROM b_claims WHERE step = 'retry2'),
  'true|true', 'S6: 11 hours 50 minutes after the first try: still handed back, same key');
SELECT is(public.email_campaign_claim('2026-11-13 01:00+00', 100, interval '5 minutes'),
  '{"skipped": 0, "outcome": "nothing_pending", "went_today": 3, "daily_limit": 20000, "closed_unknown": 3}'::jsonb,
  'S6: 12 hours after the first try: closed as unknown, nothing handed out');
SELECT is((SELECT string_agg(state, ',') FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000b00e1'),
  'unknown,unknown,unknown', 'S6: the rows are outcome unknown');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000b00e1'), 'sent_with_errors',
  'S6: the campaign can still finish (sent_with_errors)');
SELECT is((pg_temp.accept((SELECT c FROM b_claims WHERE step = 'first'), '2026-11-13 01:01+00'))->>'changed', '0',
  'S6: a late note of the old group changes nothing');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000b00e1' AND state = 'unknown'),
  3, 'S6: ... the rows stay unknown');
SELECT is(public.email_campaign_claim('2026-11-13 02:00+00', 100, interval '5 minutes')->>'outcome', 'nothing_pending',
  'S6: never sent again by that campaign');
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000000b00e1', '2026-11-13 02:00+00')->'counts'->>'unknown'), '3',
  'S6: the report shows 3 outcome unknown');

-- =============================================================================
-- [S3] Checked again at the moment of sending
-- =============================================================================
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000c0001', 'Lista 181 C uno');
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000c0002', 'Lista 181 C dos');
SELECT pg_temp.mk_people(30001, 30008, '18100000-0000-4000-8000-0000000c0001');
SELECT pg_temp.mk_people(30002, 30002, '18100000-0000-4000-8000-0000000c0002');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000c00e1',
            ARRAY['18100000-0000-4000-8000-0000000c0001'::uuid, '18100000-0000-4000-8000-0000000c0002'::uuid],
            '2026-11-15 13:00+00')->>'people', '8', 'S3: a campaign of 8 on two lists');

-- After the start:
UPDATE public.email_list_members SET state = 'unsubscribed', unsubscribed_at = '2026-11-15 13:00:30+00', unsubscribed_by = 'person'
 WHERE contact_id IN (pg_temp.cid(30001), pg_temp.cid(30002)) AND list_id = '18100000-0000-4000-8000-0000000c0001';  -- 1 left every chosen list; 2 left one of two
UPDATE public.email_contacts SET unsubscribed_at = '2026-11-15 13:00:30+00' WHERE id = pg_temp.cid(30003);              -- left everything
INSERT INTO public.email_suppression (email_hash, reason) VALUES (public.email_address_fingerprint(pg_temp.addr(30004)), 'manual'); -- blocked
UPDATE public.email_contacts SET suppressed_at = '2026-11-15 13:00:30+00', suppression_reason = 'complaint' WHERE id = pg_temp.cid(30005); -- blocked
SELECT ok((public.email_erase_contact(pg_temp.cid(30006), '00000000-0000-0000-0000-000000000181'::uuid)->>'erased')::boolean,
  'S3 fixture: person 30006 erased after the start');

CREATE TEMP TABLE c_claims (step text, c jsonb);
INSERT INTO c_claims VALUES ('first', public.email_campaign_claim('2026-11-15 13:01+00', 100, interval '5 minutes'));
SELECT is((SELECT pg_temp.contacts_of(c) FROM c_claims WHERE step = 'first'), '30002,30007,30008',
  'S3: handed out: the person who left only one list, and the two who did nothing');
SELECT is((SELECT c->>'skipped' FROM c_claims WHERE step = 'first'), '5', 'S3: five rows skipped');
SELECT is((SELECT count(*)::int FROM jsonb_array_elements((SELECT c->'rows' FROM c_claims WHERE step = 'first')) r
            WHERE r->>'address' IN (pg_temp.addr(30001), pg_temp.addr(30003), pg_temp.addr(30004), pg_temp.addr(30005), pg_temp.addr(30006))
               OR r->>'address' IS NULL), 0,
  'S3: none of their addresses is handed out');
SELECT is((SELECT string_agg(right(contact_id::text, 5)::int::text || '=' || skip_reason, ',' ORDER BY contact_id)
             FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000c00e1' AND state = 'skipped'),
  '30001=left_lists,30003=left_all,30004=blocked,30005=blocked,30006=erased', 'S3: each skipped with its reason');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000c00e1'
             AND state = 'skipped' AND (skipped_at IS DISTINCT FROM '2026-11-15 13:01+00' OR first_try_at IS NOT NULL OR provider_batch_key IS NOT NULL)), 0,
  'S3: skipped at the claim time, never tried, in no group');
SELECT is((SELECT (c->>'went_today')::int FROM c_claims WHERE step = 'first'),
  (SELECT count(*)::int FROM public.email_campaign_sends WHERE first_try_at >= '2026-11-15 03:00+00' AND first_try_at < '2026-11-16 03:00+00'),
  'S3/S7: skipped rows do not count against the limit');

-- Blocked between the first try and the retry: not handed out again.
INSERT INTO public.email_suppression (email_hash, reason) VALUES (public.email_address_fingerprint(pg_temp.addr(30007)), 'complaint');
INSERT INTO c_claims VALUES ('retry', public.email_campaign_claim('2026-11-15 13:07+00', 100, interval '5 minutes'));
SELECT is((SELECT c->>'retry' || '|' || (c->>'batch_key' = (SELECT c->>'batch_key' FROM c_claims WHERE step = 'first'))::text
                   || '|' || pg_temp.contacts_of(c) || '|' || (c->>'closed_unknown') FROM c_claims WHERE step = 'retry'),
  'true|true|30002,30008|1', 'S3/S5: the retry keeps its key but not the person blocked meanwhile (closed as unknown)');
SELECT is((SELECT state FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000c00e1' AND contact_id = pg_temp.cid(30007)),
  'unknown', 'S3: that row is outcome unknown (the first try may have reached them), never regrouped');
SELECT is((pg_temp.accept((SELECT c FROM c_claims WHERE step = 'retry'), '2026-11-15 13:08+00'))->>'changed', '2', 'S3: the retry is noted');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000c00e1'), 'sent_with_errors', 'S3: campaign finished');
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000000c00e1', '2026-11-15 14:00+00')->'counts'->'skipped_by_reason'),
  '{"erased": 1, "policy": 0, "blocked": 2, "left_all": 1, "left_lists": 1}'::jsonb, 'R6: skipped by reason');
SELECT ok(pg_temp.report_matches('18100000-0000-4000-8000-0000000c00e1', '2026-11-15 14:00+00'), 'R6: S3 report equals the rows');

-- A group refilled after skips: the skipped rows are replaced by the next
-- pending rows, and no row is counted or handed out twice.
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000c0003', 'Lista 181 C tres');
SELECT pg_temp.mk_people(31001, 31006, '18100000-0000-4000-8000-0000000c0003');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000c00e2', ARRAY['18100000-0000-4000-8000-0000000c0003'::uuid],
            '2026-11-16 13:00+00')->>'people', '6', 'S3: a campaign of 6');
UPDATE public.email_contacts SET unsubscribed_at = '2026-11-16 13:00:30+00' WHERE id IN (pg_temp.cid(31001), pg_temp.cid(31002));
CREATE TEMP TABLE c2_claims (c jsonb);
INSERT INTO c2_claims VALUES (public.email_campaign_claim('2026-11-16 13:01+00', 3, interval '5 minutes'));
-- (Rows are taken in send-id order, which is random: which of the two is met
-- first varies, so only order-free facts are checked.)
SELECT is((SELECT jsonb_array_length(c->'rows') || '|' || (c->>'went_today')
                  || '|' || (SELECT count(DISTINCT r->>'send_id') FROM jsonb_array_elements(c->'rows') r)
                  || '|' || (SELECT count(*) FROM jsonb_array_elements(c->'rows') r
                              WHERE (r->>'contact_id')::uuid IN (pg_temp.cid(31001), pg_temp.cid(31002)))
             FROM c2_claims),
  '3|3|3|0', 'S3: the group of 3 is filled past the skipped rows: 3 distinct rows, counted once, none of the two who left');
SELECT pg_temp.accept(c, '2026-11-16 13:01+00') FROM c2_claims;
SELECT is(pg_temp.claim_note_any('2026-11-16 13:02+00'), 'group:1', 'S3: the last row follows');
SELECT is((SELECT string_agg(state || coalesce('=' || skip_reason, '') || ':' || n, ',' ORDER BY state, skip_reason) FROM (
             SELECT state, skip_reason, count(*) AS n FROM public.email_campaign_sends
              WHERE campaign_id = '18100000-0000-4000-8000-0000000c00e2' GROUP BY 1, 2) x),
  'sent:4,skipped=left_all:2', 'S3: 4 sent, the two who left skipped');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000c00e2'), 'sent', 'S3: campaign sent');

-- =============================================================================
-- [S7] The daily limit: two campaigns, a group in flight, Chile midnight
-- =============================================================================
SELECT is(public.email_settings_set_daily_limit(5, '2026-12-01 12:00+00')->>'daily_limit', '5', 'S7: limit 5');
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000d0001', 'Lista 181 D uno');
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000d0002', 'Lista 181 D dos');
SELECT pg_temp.mk_people(40001, 40004, '18100000-0000-4000-8000-0000000d0001');
SELECT pg_temp.mk_people(40011, 40014, '18100000-0000-4000-8000-0000000d0002');
-- D2 is created first but STARTS later: the claim follows send_started_at.
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000d00e2', ARRAY['18100000-0000-4000-8000-0000000d0002'::uuid],
            ('2026-12-01 23:20'::timestamp AT TIME ZONE 'America/Santiago'))->>'people', '4', 'S7: campaign D2 (started second)');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000d00e1', ARRAY['18100000-0000-4000-8000-0000000d0001'::uuid],
            ('2026-12-01 22:50'::timestamp AT TIME ZONE 'America/Santiago'))->>'people', '4', 'S7: campaign D1 (started first)');

CREATE TEMP TABLE d_claims (step text, c jsonb);
CREATE OR REPLACE FUNCTION pg_temp.chile(t text) RETURNS timestamptz AS $$
  SELECT t::timestamp AT TIME ZONE 'America/Santiago';
$$ LANGUAGE sql STABLE;

INSERT INTO d_claims VALUES ('1', public.email_campaign_claim(pg_temp.chile('2026-12-01 23:50'), 3, interval '5 minutes'));
SELECT is((SELECT c->>'campaign_id' || '|' || jsonb_array_length(c->'rows') FROM d_claims WHERE step = '1'),
  '18100000-0000-4000-8000-0000000d00e1|3', 'S7: oldest campaign first: 3 rows of D1');
SELECT pg_temp.accept(c, pg_temp.chile('2026-12-01 23:50')) FROM d_claims WHERE step = '1';
INSERT INTO d_claims VALUES ('2', public.email_campaign_claim(pg_temp.chile('2026-12-01 23:51'), 3, interval '5 minutes'));
SELECT is((SELECT c->>'campaign_id' || '|' || jsonb_array_length(c->'rows') FROM d_claims WHERE step = '2'),
  '18100000-0000-4000-8000-0000000d00e1|1', 'S7: the last row of D1 (a group holds one campaign only)');
SELECT pg_temp.accept(c, pg_temp.chile('2026-12-01 23:51')) FROM d_claims WHERE step = '2';
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000d00e1'), 'sent', 'S7: D1 is sent');
-- Two runs at the same moment with room for one: run A gets it, run B (A not yet noted) gets nothing.
INSERT INTO d_claims VALUES ('3a', public.email_campaign_claim(pg_temp.chile('2026-12-01 23:52'), 3, interval '5 minutes'));
INSERT INTO d_claims VALUES ('3b', public.email_campaign_claim(pg_temp.chile('2026-12-01 23:52'), 3, interval '5 minutes'));
SELECT is((SELECT c->>'campaign_id' || '|' || jsonb_array_length(c->'rows') FROM d_claims WHERE step = '3a'),
  '18100000-0000-4000-8000-0000000d00e2|1', 'S7: run A: the room left (1) from D2');
SELECT is((SELECT c FROM d_claims WHERE step = '3b'),
  '{"skipped": 0, "outcome": "daily_limit_reached", "went_today": 5, "daily_limit": 5, "closed_unknown": 0}'::jsonb,
  'S7: run B at the same moment: the daily limit is reached (the group in flight counts)');
SELECT pg_temp.accept(c, pg_temp.chile('2026-12-01 23:52')) FROM d_claims WHERE step = '3a';
SELECT is(public.email_campaign_claim(pg_temp.chile('2026-12-01 23:59'), 3, interval '5 minutes')->>'outcome', 'daily_limit_reached',
  'S7: 23:59 Chile time: still the same day, limit reached');
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000000d00e2', pg_temp.chile('2026-12-01 23:59'))->>'went_today')
          || '|' || (public.email_campaign_report('18100000-0000-4000-8000-0000000d00e2', pg_temp.chile('2026-12-01 23:59'))->'counts'->>'waiting'),
  '5|3', 'S7/S12: the screen can say 5 went today and 3 wait');
INSERT INTO d_claims VALUES ('4', public.email_campaign_claim(pg_temp.chile('2026-12-02 00:01'), 3, interval '5 minutes'));
SELECT is((SELECT c->>'campaign_id' || '|' || jsonb_array_length(c->'rows') || '|' || (c->>'went_today') FROM d_claims WHERE step = '4'),
  '18100000-0000-4000-8000-0000000d00e2|3|3', 'S7: 00:01 Chile time is a new day: what was left continues');
SELECT pg_temp.accept(c, pg_temp.chile('2026-12-02 00:01')) FROM d_claims WHERE step = '4';
SELECT is((SELECT string_agg(d || '=' || n, ',' ORDER BY d) FROM (
             SELECT (first_try_at AT TIME ZONE 'America/Santiago')::date::text AS d, count(*) AS n
               FROM public.email_campaign_sends WHERE campaign_id IN ('18100000-0000-4000-8000-0000000d00e1', '18100000-0000-4000-8000-0000000d00e2')
              GROUP BY 1) x),
  '2026-12-01=5,2026-12-02=3', 'S7: 5 on the first Chile day, 3 on the next');
SELECT is((SELECT max(first_try_at) FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000d00e1')
          < (SELECT min(first_try_at) FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000d00e2'),
  true, 'S7: every D1 row went before any D2 row (oldest first)');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000d00e2'), 'sent', 'S7: D2 is sent');

-- Summer time. April 2026: Chile goes back from 24:00 (-03) to 23:00 (-04)
-- on Saturday 4 April, a 25-hour day. September 2026: from 24:00 (-04) to
-- 01:00 (-03) on Saturday 5 September, a 23-hour day.
SELECT is(('2026-04-05 03:30+00'::timestamptz AT TIME ZONE 'America/Santiago')::text || ' / '
          || ('2026-09-06 04:00+00'::timestamptz AT TIME ZONE 'America/Santiago')::text,
  '2026-04-04 23:30:00 / 2026-09-06 01:00:00', 'premise: the stand''s time-zone rules know the 2026 changes');
SELECT is(public.email_settings_set_daily_limit(2, '2026-04-01 12:00+00')->>'daily_limit', '2', 'S7: limit 2');
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000e0001', 'Lista 181 E');
SELECT pg_temp.mk_people(50001, 50006, '18100000-0000-4000-8000-0000000e0001');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000e00e1', ARRAY['18100000-0000-4000-8000-0000000e0001'::uuid],
            '2026-04-04 20:00+00')->>'people', '6', 'S7: a campaign of 6 for the summer-time days');

CREATE OR REPLACE FUNCTION pg_temp.claim_note(t timestamptz) RETURNS text AS $$
DECLARE c jsonb;
BEGIN
  c := public.email_campaign_claim(t, 1, interval '5 minutes');
  IF c->>'outcome' = 'group' THEN PERFORM pg_temp.accept(c, t); END IF;
  RETURN c->>'outcome';
END;
$$ LANGUAGE plpgsql;

SELECT is(pg_temp.claim_note('2026-04-05 02:30+00') || ',' || pg_temp.claim_note('2026-04-05 03:30+00') || ','
          || pg_temp.claim_note('2026-04-05 03:59+00') || ',' || pg_temp.claim_note('2026-04-05 04:00+00'),
  'group,group,daily_limit_reached,group',
  'S7 April: 23:30 before and 23:30 after the change are the same day (limit reached at 23:59 -04); 00:00 -04 is the next day');
SELECT is(pg_temp.claim_note('2026-09-06 03:00+00') || ',' || pg_temp.claim_note('2026-09-06 03:59+00') || ','
          || pg_temp.claim_note('2026-09-06 03:59:30+00') || ',' || pg_temp.claim_note('2026-09-06 04:00+00'),
  'group,group,daily_limit_reached,group',
  'S7 September: 23:00 and 23:59 (-04) are one day; 01:00 (-03), the first instant of the next day, is new');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000e00e1' AND state = 'sent'),
  6, 'S7: all six went, two per Chile day at most');

-- =============================================================================
-- [S8] Stop the rest
-- =============================================================================
SELECT is(public.email_settings_set_daily_limit(20000, '2026-11-20 12:00+00')->>'daily_limit', '20000', 'limit back to 20000');
SELECT pg_temp.mk_list('18100000-0000-4000-8000-0000000f0001', 'Lista 181 F');
SELECT pg_temp.mk_people(60001, 60010, '18100000-0000-4000-8000-0000000f0001');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000000f00e1', ARRAY['18100000-0000-4000-8000-0000000f0001'::uuid],
            '2026-11-20 13:00+00')->>'people', '10', 'S8: a campaign of 10');
CREATE TEMP TABLE f_claims (step text, c jsonb);
INSERT INTO f_claims VALUES ('1', public.email_campaign_claim('2026-11-20 13:01+00', 3, interval '5 minutes'));
SELECT pg_temp.accept(c, '2026-11-20 13:01+00') FROM f_claims WHERE step = '1';
INSERT INTO f_claims VALUES ('2', public.email_campaign_claim('2026-11-20 13:02+00', 3, interval '5 minutes'));  -- a run under way
SELECT is(public.email_campaign_stop('18100000-0000-4000-8000-0000000f00e1', '2026-11-20 13:03+00'),
  '{"ok": true, "state": "stopped", "already": false, "cancelled": 4, "in_flight": 3}'::jsonb,
  'S8: stop: 4 rows cancelled, the group under way keeps its fate');
SELECT is(public.email_campaign_claim('2026-11-20 13:04+00', 3, interval '5 minutes')->>'outcome', 'nothing_pending',
  'S8: no further group of that campaign');
SELECT is((pg_temp.accept(c, '2026-11-20 13:05+00'))->>'campaign_state', 'stopped', 'S8: the run under way notes its group; still stopped')
  FROM f_claims WHERE step = '2';
SELECT is((SELECT state || '|' || stopped_at::text || '|' || completed_at::text FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000000f00e1'),
  'stopped|2026-11-20 13:03:00+00|2026-11-20 13:05:00+00', 'S8: stopped, and completed once nothing is in flight');
SELECT is((SELECT string_agg(state || '=' || n, ',' ORDER BY state) FROM (
             SELECT state, count(*) AS n FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000f00e1' GROUP BY state) x),
  'cancelled=4,sent=6', 'S8: 6 sent, 4 closed as not sent');
SELECT is(public.email_campaign_start('18100000-0000-4000-8000-0000000f00e1', '2026-11-20 14:00+00')->>'already_started', 'true',
  'S8: it cannot be started again');
SELECT is(public.email_campaign_stop('18100000-0000-4000-8000-0000000f00e1', '2026-11-20 14:00+00')->>'already', 'true', 'S8: stopping twice: already');
SELECT is(public.email_campaign_claim('2026-11-20 15:00+00', 100, interval '5 minutes')->>'outcome', 'nothing_pending',
  'S8: an hour later still nothing of it leaves');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000000f00e1' AND state = 'sent'), 6,
  'S8: still 6 sent');
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000000f00e1', '2026-11-20 15:00+00')->'counts'->>'cancelled'), '4',
  'S8: the report says 4 not sent');
INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES ('18100000-0000-4000-8000-0000000f00e2', 'Borrador 181', '{}');
SELECT is(public.email_campaign_stop('18100000-0000-4000-8000-0000000f00e2', '2026-11-20 15:00+00'),
  '{"ok": false, "code": "not_sending", "state": "draft"}'::jsonb, 'S8: a draft cannot be stopped');

-- =============================================================================
-- Noting outcomes: refused, policy, unknown, twice
-- =============================================================================
SELECT pg_temp.mk_list('18100000-0000-4000-8000-000000100001', 'Lista 181 G');
SELECT pg_temp.mk_people(70001, 70009, '18100000-0000-4000-8000-000000100001');
SELECT is(pg_temp.mk_started('18100000-0000-4000-8000-0000001000e1', ARRAY['18100000-0000-4000-8000-000000100001'::uuid],
            '2026-11-22 13:00+00')->>'people', '9', 'a campaign of 9');
CREATE TEMP TABLE g_claims (step text, c jsonb);
INSERT INTO g_claims VALUES ('1', public.email_campaign_claim('2026-11-22 13:01+00', 3, interval '5 minutes'));
SELECT is(public.email_campaign_note(c->>'batch_key', 'refused', NULL,
            'Invalid `to` field: Persona.Prueba-70001@example.test, <otra@correos-prueba.invalid> ' || repeat('x', 400), '2026-11-22 13:01+00')->>'changed',
  '3', 'refused: 3 rows failed') FROM g_claims WHERE step = '1';
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000001000e1'
             AND state = 'failed' AND position('@' IN error) = 0 AND char_length(error) <= 200), 3,
  'refused: a short error that holds no address');
SELECT is(public.email_campaign_note(c->>'batch_key', 'refused', NULL, 'otra vez', '2026-11-22 13:02+00')->>'changed', '0',
  'refused twice: nothing changes') FROM g_claims WHERE step = '1';
SELECT is((SELECT string_agg(DISTINCT left(error, 41), ',') FROM public.email_campaign_sends WHERE campaign_id = '18100000-0000-4000-8000-0000001000e1'
             AND state = 'failed'), 'Invalid `to` field: [address], <[address]', '... the first error stays');

INSERT INTO g_claims VALUES ('2', public.email_campaign_claim('2026-11-22 13:03+00', 3, interval '5 minutes'));
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000001000e1', '2026-11-22 13:03+00')->>'went_today'), '6',
  'S7: 6 count today (3 failed, 3 in flight)');
SELECT is(public.email_campaign_note(c->>'batch_key', 'policy',
            jsonb_build_array(jsonb_build_object('send_id', c->'rows'->0->>'send_id')), NULL, '2026-11-22 13:03+00')->>'changed',
  '1', 'S4: one row refused by the outbound policy, given back before the call') FROM g_claims WHERE step = '2';
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000001000e1', '2026-11-22 13:03+00')->>'went_today'), '5',
  'S4/S7: the policy-skipped row does not count against the limit');
SELECT is(public.email_campaign_note(c->>'batch_key', 'accepted',
            jsonb_build_array(
              jsonb_build_object('send_id', c->'rows'->1->>'send_id', 'resend_email_id', 're_g_2'),
              jsonb_build_object('send_id', c->'rows'->2->>'send_id', 'resend_email_id', 're_g_3'),
              jsonb_build_object('send_id', gen_random_uuid(), 'resend_email_id', 're_g_x')), NULL, '2026-11-22 13:04+00')
          - 'campaign_id',
  '{"ok": true, "changed": 2, "outcome": "accepted", "unchanged": 1, "campaign_state": "sending", "events_applied": 0, "still_in_flight": 0}'::jsonb,
  'accepted: the two rows sent; a row not in the group is not touched') FROM g_claims WHERE step = '2';
SELECT is(public.email_campaign_note(c->>'batch_key', 'accepted',
            jsonb_build_array(
              jsonb_build_object('send_id', c->'rows'->1->>'send_id', 'resend_email_id', 're_g_2'),
              jsonb_build_object('send_id', c->'rows'->2->>'send_id', 'resend_email_id', 're_g_3')), NULL, '2026-11-22 13:09+00')->>'changed',
  '0', 'accepted twice: nothing changes') FROM g_claims WHERE step = '2';
SELECT is((SELECT string_agg(resend_email_id || '@' || sent_at::text, ',' ORDER BY resend_email_id) FROM public.email_campaign_sends
            WHERE campaign_id = '18100000-0000-4000-8000-0000001000e1' AND state = 'sent'),
  're_g_2@2026-11-22 13:04:00+00,re_g_3@2026-11-22 13:04:00+00', '... ids and sent_at of the first note stay');
SELECT is(public.email_campaign_note(c->>'batch_key', 'policy',
            jsonb_build_array(jsonb_build_object('send_id', c->'rows'->1->>'send_id')), NULL, '2026-11-22 13:10+00')->>'changed',
  '0', 'a sent row cannot be turned into a policy skip') FROM g_claims WHERE step = '2';

INSERT INTO g_claims VALUES ('3', public.email_campaign_claim('2026-11-22 13:05+00', 3, interval '5 minutes'));
SELECT is(public.email_campaign_note(c->>'batch_key', 'unknown', NULL, NULL, '2026-11-22 13:05+00')->>'changed', '3',
  'unknown: the sender cannot tell; 3 rows outcome unknown') FROM g_claims WHERE step = '3';
SELECT is(public.email_campaign_note(c->>'batch_key', 'accepted',
            jsonb_build_array(jsonb_build_object('send_id', c->'rows'->0->>'send_id', 'resend_email_id', 're_g_late')), NULL, '2026-11-22 13:06+00')->>'changed',
  '0', 'an unknown row is not reopened by a late note') FROM g_claims WHERE step = '3';
SELECT is((SELECT state FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000001000e1'), 'sent_with_errors',
  'complete if done: failed and unknown rows give sent_with_errors');
SELECT is(public.email_campaign_complete_if_done('18100000-0000-4000-8000-0000001000e1', '2026-11-22 14:00+00'),
  '{"ok": true, "state": "sent_with_errors"}'::jsonb, 'complete if done again: nothing changes');
SELECT is((SELECT completed_at FROM public.email_campaigns WHERE id = '18100000-0000-4000-8000-0000001000e1'),
  '2026-11-22 13:05+00'::timestamptz, '... completed_at stays');
SELECT ok(pg_temp.report_matches('18100000-0000-4000-8000-0000001000e1', '2026-11-22 14:00+00'), 'R6: report equals the rows (mixed outcomes)');
SELECT is((public.email_campaign_report('18100000-0000-4000-8000-0000001000e1', '2026-11-22 14:00+00')->'counts')
          - 'skipped_by_reason' - 'went_today_campaign',
  '{"sent": 2, "failed": 3, "opened": 0, "people": 9, "bounced": 0, "clicked": 0, "skipped": 1, "unknown": 3, "waiting": 0,
    "cancelled": 0, "delivered": 0, "in_flight": 0, "complained": 0, "unsubscribed": 0, "bounced_permanent": 0}'::jsonb,
  'R6: the report of the mixed campaign');

SELECT is(public.email_campaign_note('correos-no-existe', 'refused', NULL, 'x', '2026-11-22 14:00+00'),
  '{"ok": false, "code": "group_not_found"}'::jsonb, 'an unknown key: group_not_found');
SELECT throws_ok($$ SELECT public.email_campaign_note('correos-x', 'accepted', '[{"send_id": "no"}]', NULL, '2026-11-22 14:00+00') $$,
  '22023', NULL, 'malformed rows raise 22023');
SELECT throws_ok($$ SELECT public.email_campaign_note('correos-x', 'maybe', NULL, NULL, '2026-11-22 14:00+00') $$,
  '22023', NULL, 'an unknown outcome raises 22023');
SELECT throws_ok($$ SELECT public.email_campaign_claim('2026-11-22 14:00+00', 0, interval '5 minutes') $$, '22023', NULL, 'group size 0 raises');
SELECT throws_ok($$ SELECT public.email_campaign_claim('2026-11-22 14:00+00', 101, interval '5 minutes') $$, '22023', NULL, 'group size 101 raises');
SELECT throws_ok($$ SELECT public.email_campaign_claim('2026-11-22 14:00+00', 100, interval '0') $$, '22023', NULL, 'a zero staleness raises');
SELECT throws_ok($$ SELECT public.email_campaign_claim(NULL, 100, interval '5 minutes') $$, '22023', NULL, 'no time raises');

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE state = 'sending'), 0,
  'no row is left claimed anywhere');
SELECT ok(bool_and(pg_temp.report_matches(id, '2026-11-25 12:00+00')), 'R6: every campaign''s report equals its rows')
  FROM public.email_campaigns WHERE id::text LIKE '18100000-%';

SELECT * FROM finish();
ROLLBACK;
