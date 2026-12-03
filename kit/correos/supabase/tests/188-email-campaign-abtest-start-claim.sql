-- Correos kit pgTAP test, adapted from the upstream test 188-email-campaign-abtest-start-claim.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 4, part 1 — the A/B test: the slices at the start and the
-- claim (pgTAP). The clock is passed in.
--
-- Covers the database half of:
--   B1  slice sizes: N = 12,000 at 10% gives 1,200 / 1,200 / 9,600; a share
--       that does not divide evenly (37 at 7%: 2 / 2 / 33); N = 2 gives
--       1 / 1 / 0; N = 1 is refused (ab_too_small, nothing written; also a
--       due scheduled campaign, which stays scheduled); N = 0 is release 3's
--       "nobody"
--   B2  no person in two slices; the three together are exactly the audience
--   B3  slice A is not the lowest addresses, not the oldest contacts: it is
--       the hash order of campaign and contact (recomputed here)
--   B4  starting twice (also two timer runs) changes nothing; the scheduled
--       start builds the slices by the same rule
--   C1  rest rows are not claimable before the decision, and a waiting A/B
--       campaign does not hold back a younger campaign
--   B5/D1 a group holds one version and says which ("version"); after the
--       decision the rest rows carry the winner's version only
--   D2  nobody of a test slice is claimable again
--   D3  rest rows of people who left or were blocked after the start are
--       skipped at a claim days later
--   D4  the daily limit over test and rest together and with a second
--       campaign (oldest first); what is left goes the next Chile day
--   E1/E4 the report's three-way split equals the rows
--
-- WHAT THIS FILE CANNOT SHOW: two sessions at once (pgTAP runs one session;
-- see 181). The campaign row lock that makes a second start answer
-- already_started is shown as two calls one after the other.
--
-- Invented people only. Writes every row it needs (also the settings row).
-- Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(69);

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18800000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

-- Addresses sort like n; contacts with a higher n are OLDER (created earlier).
CREATE OR REPLACE FUNCTION pg_temp.addr(n integer) RETURNS text AS $$
  SELECT 'p188-' || lpad(n::text, 6, '0') || '@example.test';
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_list(id uuid, name text) RETURNS void AS $$
  INSERT INTO public.email_lists (id, name) VALUES (id, name);
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_people(first integer, last integer, l uuid) RETURNS void AS $$
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at, created_at)
  SELECT pg_temp.cid(n), pg_temp.addr(n), pg_temp.addr(n), 'manual', 'manual_verified', 'nota de prueba',
         '2026-11-01 10:00+00', '2026-11-01 10:00+00', '2026-11-01 10:00+00'::timestamptz - make_interval(secs => n)
    FROM generate_series(first, last) AS n
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  SELECT l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00'
    FROM generate_series(first, last) AS n;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.lid(n integer) RETURNS uuid AS $$
  SELECT ('18800000-0000-4000-8000-0000000a' || lpad(n::text, 4, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.kid(n integer) RETURNS uuid AS $$
  SELECT ('18800000-0000-4000-8000-0000000e' || lpad(n::text, 4, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

-- An A/B campaign (draft) on list l.
CREATE OR REPLACE FUNCTION pg_temp.mk_ab(id uuid, l uuid, share integer, wait integer) RETURNS void AS $$
  INSERT INTO public.email_campaigns (id, subject, subject_b, abtest_on, abtest_share, abtest_wait_hours, target_list_ids)
  VALUES (id, 'Asunto A 188', 'Asunto B 188', true, share, wait, ARRAY[l]);
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.mk_plain(id uuid, l uuid) RETURNS void AS $$
  INSERT INTO public.email_campaigns (id, subject, target_list_ids) VALUES (id, 'Sin A/B 188', ARRAY[l]);
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.slices(c uuid) RETURNS text AS $$
  SELECT string_agg(k || ':' || n, ',' ORDER BY k)
    FROM (SELECT abtest_slice || '=' || coalesce(abtest_version, '-') AS k, count(*) AS n
            FROM public.email_campaign_sends WHERE campaign_id = c GROUP BY 1) x;
$$ LANGUAGE sql STABLE;

-- Rows whose slice is not the one the hash rule gives (recomputed here).
CREATE OR REPLACE FUNCTION pg_temp.off_rule(c uuid) RETURNS integer AS $$
  WITH r AS (
    SELECT s.abtest_slice,
           row_number() OVER (ORDER BY md5(s.campaign_id::text || ':' || s.contact_id::text), s.contact_id) AS rn,
           count(*) OVER () AS n
      FROM public.email_campaign_sends s WHERE s.campaign_id = c)
  SELECT count(*)::integer
    FROM r, public.email_campaigns k
   WHERE k.id = c
     AND r.abtest_slice IS DISTINCT FROM
         CASE WHEN r.rn <= greatest(1, (r.n * k.abtest_share) / 100) THEN 'test_a'
              WHEN r.rn <= 2 * greatest(1, (r.n * k.abtest_share) / 100) THEN 'test_b'
              ELSE 'rest' END;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION pg_temp.fingerprint(c uuid) RETURNS text AS $$
  SELECT md5(string_agg(contact_id::text || abtest_slice || coalesce(abtest_version, '-'), ',' ORDER BY contact_id))
    FROM public.email_campaign_sends WHERE campaign_id = c;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION pg_temp.accept(c jsonb, t timestamptz) RETURNS jsonb AS $$
  SELECT public.email_campaign_note(c->>'batch_key', 'accepted',
           (SELECT jsonb_agg(jsonb_build_object('send_id', r->>'send_id', 'resend_email_id', 're_' || (r->>'send_id')))
              FROM jsonb_array_elements(c->'rows') r),
           NULL, t);
$$ LANGUAGE sql;

CREATE TEMP TABLE claims (step text, c jsonb);

CREATE OR REPLACE FUNCTION pg_temp.claim(step text, t timestamptz) RETURNS jsonb AS $$
  INSERT INTO claims SELECT step, public.email_campaign_claim(t, 100, interval '5 minutes') RETURNING c;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.got(step text) RETURNS jsonb AS $$
  SELECT c FROM claims WHERE claims.step = got.step;
$$ LANGUAGE sql STABLE;

-- One line about a claim: outcome|campaign key (kNNNN)|rows|version|versions of the rows|slices of the rows
CREATE OR REPLACE FUNCTION pg_temp.said(step text) RETURNS text AS $$
  SELECT (c->>'outcome') || '|' || coalesce(right(c->>'campaign_id', 4), '-') || '|' || coalesce(jsonb_array_length(c->'rows'), 0)
         || '|' || coalesce(c->>'version', '-')
         || '|' || coalesce((SELECT string_agg(DISTINCT coalesce(s.abtest_version, '-'), '+')
                               FROM jsonb_array_elements(c->'rows') r JOIN public.email_campaign_sends s ON s.id = (r->>'send_id')::uuid), '-')
         || '|' || coalesce((SELECT string_agg(DISTINCT coalesce(s.abtest_slice, '-'), '+')
                               FROM jsonb_array_elements(c->'rows') r JOIN public.email_campaign_sends s ON s.id = (r->>'send_id')::uuid), '-')
    FROM claims WHERE claims.step = said.step;
$$ LANGUAGE sql STABLE;

-- The report's split against the rows: each slice's numbers are counts over
-- that slice's rows, and the three add up to the campaign's numbers.
CREATE OR REPLACE FUNCTION pg_temp.split_matches(c uuid, t timestamptz) RETURNS boolean AS $$
  WITH r AS (SELECT public.email_campaign_report(c, t) AS j),
       sl AS (SELECT e.key AS slice, e.value AS v FROM r, jsonb_each(r.j->'abtest'->'slices') e),
       chk AS (
         SELECT sl.slice,
                (sl.v->>'people')::int    = count(s.*)
            AND (sl.v->>'sent')::int      = count(s.*) FILTER (WHERE s.state = 'sent')
            AND (sl.v->>'waiting')::int   = count(s.*) FILTER (WHERE s.state = 'pending')
            AND (sl.v->>'in_flight')::int = count(s.*) FILTER (WHERE s.state = 'sending')
            AND (sl.v->>'skipped')::int   = count(s.*) FILTER (WHERE s.state = 'skipped')
            AND (sl.v->>'cancelled')::int = count(s.*) FILTER (WHERE s.state = 'cancelled')
            AND (sl.v->>'delivered')::int = count(s.*) FILTER (WHERE s.delivered_at IS NOT NULL)
            AND (sl.v->>'opened')::int    = count(s.*) FILTER (WHERE s.opened_at IS NOT NULL)
            AND (sl.v->>'clicked')::int   = count(s.*) FILTER (WHERE s.clicked_at IS NOT NULL) AS ok
           FROM sl LEFT JOIN public.email_campaign_sends s ON s.campaign_id = c AND s.abtest_slice = sl.slice
          GROUP BY sl.slice, sl.v),
       tot AS (
         SELECT k.key,
                (SELECT (r.j->'counts'->>k.key)::int FROM r)
                  = (SELECT sum((sl.v->>k.key)::int) FROM sl) AS ok
           FROM r, jsonb_each(r.j->'counts') k
          WHERE jsonb_typeof(k.value) = 'number')
  SELECT (SELECT count(*) FROM chk) = 3 AND (SELECT bool_and(ok) FROM chk) AND (SELECT bool_and(ok) FROM tot);
$$ LANGUAGE sql STABLE;

-- The one settings row, written whether or not a row exists.
INSERT INTO public.email_settings (id, daily_limit) VALUES (true, 20000)
ON CONFLICT (id) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE status IN ('pending', 'sending')), 0,
  'premise: no other campaign has rows waiting or in flight');

-- =============================================================================
-- [B1-B4] 12,000 people at 10%
-- =============================================================================
SELECT pg_temp.mk_list(pg_temp.lid(1), 'Lista 188 grande');
SELECT pg_temp.mk_people(1, 12000, pg_temp.lid(1));
ANALYZE public.email_contacts, public.email_list_members, public.email_lists, public.email_suppression;
SELECT pg_temp.mk_ab(pg_temp.kid(1), pg_temp.lid(1), 10, 4);

SELECT is(public.email_campaign_start(pg_temp.kid(1), '2026-12-01 13:00+00'),
  '{"ok": true, "people": 12000, "abtest": {"rest": 9600, "test_a": 1200, "test_b": 1200}, "started": true}'::jsonb,
  'B1: 12,000 people at 10% start as 1,200 / 1,200 / 9,600');
ANALYZE public.email_campaign_sends, public.email_campaigns;
SELECT is(pg_temp.slices(pg_temp.kid(1)), 'rest=-:9600,test_a=A:1200,test_b=B:1200',
  'B1/B5: the rows: test A carry A, test B carry B, the rest no version yet');
SELECT is((SELECT count(DISTINCT contact_id)::text || '/' || count(*) FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(1)),
  '12000/12000', 'B2: no person in two slices (one row per person)');
SELECT is((SELECT count(*)::int FROM (
             (SELECT DISTINCT contact_id FROM public.email_mailable_members WHERE list_id = pg_temp.lid(1))
             EXCEPT (SELECT contact_id FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(1))) x)
          + (SELECT count(*)::int FROM (
             (SELECT contact_id FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(1))
             EXCEPT (SELECT DISTINCT contact_id FROM public.email_mailable_members WHERE list_id = pg_temp.lid(1))) y),
  0, 'B2: the three slices together are exactly the audience');
SELECT is(pg_temp.off_rule(pg_temp.kid(1)), 0, 'B3: every row is in the slice the hash of campaign and contact gives');
SELECT ok((SELECT count(*) FROM public.email_campaign_sends s JOIN public.email_contacts c ON c.id = s.contact_id
            WHERE s.campaign_id = pg_temp.kid(1) AND s.abtest_slice = 'test_a'
              AND c.email IN (SELECT email FROM public.email_contacts WHERE id::text LIKE '18800000-%' ORDER BY email LIMIT 1200))
          BETWEEN 1 AND 400,
  'B3: slice A is not the 1,200 lowest addresses (about a tenth of them, as chance gives)');
SELECT ok((SELECT count(*) FROM public.email_campaign_sends s
            WHERE s.campaign_id = pg_temp.kid(1) AND s.abtest_slice = 'test_a'
              AND s.contact_id IN (SELECT id FROM public.email_contacts WHERE id::text LIKE '18800000-%' ORDER BY created_at LIMIT 1200))
          BETWEEN 1 AND 400,
  'B3: slice A is not the 1,200 oldest contacts either');

CREATE TEMP TABLE fp AS SELECT pg_temp.fingerprint(pg_temp.kid(1)) AS f;
SELECT is(public.email_campaign_start(pg_temp.kid(1), '2026-12-01 13:01+00'),
  '{"ok": true, "state": "sending", "people": 12000, "started": false, "already_started": true}'::jsonb,
  'B4: a second start answers already_started');
SELECT is(public.email_campaign_start_due(pg_temp.kid(1), '2026-12-01 13:01+00')->>'already_started', 'true',
  'B4: a timer run on the started campaign changes nothing either');
SELECT is(pg_temp.fingerprint(pg_temp.kid(1)), (SELECT f FROM fp), 'B4: the same people in the same slices after both');
SELECT is(public.email_campaign_stop(pg_temp.kid(1), '2026-12-01 13:02+00')->>'cancelled', '12000',
  'the big campaign is stopped (every row cancelled) so the claims below do not see it');

-- =============================================================================
-- [B1] Other sizes
-- =============================================================================
SELECT pg_temp.mk_list(pg_temp.lid(2), 'Lista 188 de 37');
SELECT pg_temp.mk_people(20001, 20037, pg_temp.lid(2));
SELECT pg_temp.mk_list(pg_temp.lid(3), 'Lista 188 de 2');
SELECT pg_temp.mk_people(20101, 20102, pg_temp.lid(3));
SELECT pg_temp.mk_list(pg_temp.lid(4), 'Lista 188 de 1');
SELECT pg_temp.mk_people(20201, 20201, pg_temp.lid(4));
SELECT pg_temp.mk_list(pg_temp.lid(5), 'Lista 188 vacía');

SELECT pg_temp.mk_ab(pg_temp.kid(2), pg_temp.lid(2), 7, 4);
SELECT is(public.email_campaign_start(pg_temp.kid(2), '2026-12-01 14:00+00')->'abtest',
  '{"rest": 33, "test_a": 2, "test_b": 2}'::jsonb, 'B1: 37 people at 7% (2.59 each, rounded down): 2 / 2 / 33');
SELECT is(pg_temp.off_rule(pg_temp.kid(2)), 0, 'B3: ... by the hash rule');

SELECT pg_temp.mk_ab(pg_temp.kid(3), pg_temp.lid(3), 10, 4);
SELECT is(public.email_campaign_start(pg_temp.kid(3), '2026-12-01 14:00+00')->'abtest',
  '{"rest": 0, "test_a": 1, "test_b": 1}'::jsonb, 'B1: 2 people at 10%: at least one each, 1 / 1 / 0');

SELECT pg_temp.mk_ab(pg_temp.kid(4), pg_temp.lid(4), 10, 4);
SELECT is(public.email_campaign_start(pg_temp.kid(4), '2026-12-01 14:00+00'),
  '{"ok": false, "code": "ab_too_small", "people": 1}'::jsonb, 'A5: 1 person: refused, ab_too_small');
SELECT is((SELECT state || '|' || (SELECT count(*) FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(4))
             FROM public.email_campaigns WHERE id = pg_temp.kid(4)), 'draft|0', 'A5: nothing written, still a draft');
SELECT is(public.email_campaign_schedule(pg_temp.kid(4), '2026-12-01 15:00+00', '2026-12-01 14:00+00')->>'state', 'scheduled',
  'the one-person A/B campaign can be scheduled');
SELECT is(public.email_campaign_start_due(pg_temp.kid(4), '2026-12-01 15:00+00'),
  '{"ok": false, "code": "ab_too_small", "people": 1}'::jsonb, 'A5: the due scheduled start is refused too');
SELECT is((SELECT state || '|' || (SELECT count(*) FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(4))
             FROM public.email_campaigns WHERE id = pg_temp.kid(4)), 'scheduled|0',
  'A5: nothing written, it stays scheduled (not cancelled)');
SELECT is((SELECT abtest_on::text FROM public.email_campaigns WHERE id = pg_temp.kid(4)), 'true',
  'A5: still A/B; the admin may turn A/B off and send without it');
UPDATE public.email_campaigns SET abtest_on = false WHERE id = pg_temp.kid(4);
SELECT is(public.email_campaign_start_due(pg_temp.kid(4), '2026-12-01 15:01+00'), '{"ok": true, "people": 1, "started": true}'::jsonb,
  'A5: without A/B the same campaign starts as in release 3');

SELECT pg_temp.mk_ab(pg_temp.kid(5), pg_temp.lid(5), 10, 4);
SELECT is(public.email_campaign_start(pg_temp.kid(5), '2026-12-01 14:00+00'), '{"ok": false, "code": "nobody"}'::jsonb,
  'nobody at all: release 3''s answer (the draft stays a draft)');

SELECT pg_temp.mk_ab(pg_temp.kid(6), pg_temp.lid(2), 50, 4);
SELECT is(public.email_campaign_start(pg_temp.kid(6), '2026-12-01 14:00+00')->'abtest',
  '{"rest": 1, "test_a": 18, "test_b": 18}'::jsonb, 'B1: 37 people at 50%: 18 / 18 / 1');

-- [B4] The scheduled start builds the slices by the same rule.
SELECT pg_temp.mk_ab(pg_temp.kid(7), pg_temp.lid(2), 7, 4);
SELECT is(public.email_campaign_schedule(pg_temp.kid(7), '2026-12-01 16:00+00', '2026-12-01 14:00+00')->>'state', 'scheduled',
  'B4: an A/B campaign of 37 is scheduled');
SELECT is(public.email_campaign_start_due(pg_temp.kid(7), '2026-12-01 16:00+00')->'abtest',
  '{"rest": 33, "test_a": 2, "test_b": 2}'::jsonb, 'B4: the timer starts it: 2 / 2 / 33');
SELECT is(pg_temp.off_rule(pg_temp.kid(7)), 0, 'B4: the scheduled start follows the same hash rule');
SELECT is(public.email_campaign_start_due(pg_temp.kid(7), '2026-12-01 16:00+00')->>'already_started', 'true',
  'B4: a second timer run at the same moment changes nothing');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(7)), 37,
  'B4: still one row per person');
SELECT isnt(pg_temp.fingerprint(pg_temp.kid(7)), pg_temp.fingerprint(pg_temp.kid(2)),
  'B3: another campaign on the same list and share gets other test people (the campaign id is in the hash)');

CREATE TEMP TABLE stop188 AS
SELECT k.n, public.email_campaign_stop(pg_temp.kid(k.n), '2026-12-01 16:01+00') AS a
  FROM unnest(ARRAY[2, 3, 4, 6, 7]) AS k(n);
SELECT is((SELECT string_agg(n || ':' || (a->>'ok') || '|' || (a->>'state') || '|' || (a->>'already') || '|' || (a->>'cancelled'),
                             ',' ORDER BY n) FROM stop188),
  '2:true|stopped|false|37,3:true|stopped|false|2,4:true|stopped|false|1,6:true|stopped|false|37,7:true|stopped|false|37',
  'each campaign of the size checks answers stopped, with every waiting row cancelled');
SELECT is((SELECT string_agg(right(c.id::text, 2) || ':' || c.state || '|'
                             || (SELECT count(*) FROM public.email_campaign_sends s WHERE s.campaign_id = c.id AND s.status = 'pending'),
                             ',' ORDER BY c.id) FROM public.email_campaigns c
            WHERE c.id IN (pg_temp.kid(2), pg_temp.kid(3), pg_temp.kid(4), pg_temp.kid(6), pg_temp.kid(7))),
  '02:stopped|0,03:stopped|0,04:stopped|0,06:stopped|0,07:stopped|0',
  '... and each is stopped with nothing left waiting');

-- =============================================================================
-- [C1, B5, D1-D3] The claim
-- =============================================================================
SELECT pg_temp.mk_list(pg_temp.lid(6), 'Lista 188 A/B 40');
SELECT pg_temp.mk_people(30001, 30040, pg_temp.lid(6));
SELECT pg_temp.mk_list(pg_temp.lid(7), 'Lista 188 sin A/B 5');
SELECT pg_temp.mk_people(31001, 31005, pg_temp.lid(7));
SELECT pg_temp.mk_ab(pg_temp.kid(10), pg_temp.lid(6), 25, 4);
SELECT pg_temp.mk_plain(pg_temp.kid(11), pg_temp.lid(7));
SELECT is(public.email_campaign_start(pg_temp.kid(10), '2026-12-02 13:00+00')->'abtest',
  '{"rest": 20, "test_a": 10, "test_b": 10}'::jsonb, 'an A/B campaign of 40 at 25%: 10 / 10 / 20');
SELECT is(public.email_campaign_start(pg_temp.kid(11), '2026-12-02 13:01+00')->>'people', '5',
  'a younger campaign without A/B, 5 people');

SELECT pg_temp.claim('a1', '2026-12-02 13:02+00');
SELECT matches(pg_temp.said('a1'), '^group\|0010\|10\|([AB])\|\1\|test_[ab]$',
  'B5: the first group: the older A/B campaign, 10 rows (asked 100), ONE version, named, all of one test slice');
SELECT is((SELECT (public.email_campaign_report(pg_temp.kid(10), '2026-12-02 13:02+00'))->'abtest'->>'phase'), 'testing',
  'E2: while the test is out the phase is testing');
SELECT is((SELECT (public.email_campaign_report(pg_temp.kid(10), '2026-12-02 13:02+00'))->'abtest'->'decision_due_at'), 'null'::jsonb,
  'E2: ... and no decision time yet');
SELECT is((pg_temp.accept(pg_temp.got('a1'), '2026-12-02 13:02+00'))->>'campaign_state', 'sending', 'the group is noted');
SELECT pg_temp.claim('a2', '2026-12-02 13:03+00');
SELECT matches(pg_temp.said('a2'), '^group\|0010\|10\|([AB])\|\1\|test_[ab]$', 'B5: the second group: the other version');
SELECT isnt(pg_temp.got('a2')->>'version', pg_temp.got('a1')->>'version', 'B5: ... not the version of the first');
SELECT is((pg_temp.accept(pg_temp.got('a2'), '2026-12-02 13:03+00'))->>'campaign_state', 'sending',
  'C1: all test rows sent, the campaign stays sending (rest waiting)');
SELECT pg_temp.claim('a3', '2026-12-02 13:04+00');
SELECT is(pg_temp.said('a3'), 'group|0011|5|-|-|-',
  'C1: the waiting A/B campaign does not hold back the younger campaign (no version key for it)');
SELECT is((pg_temp.accept(pg_temp.got('a3'), '2026-12-02 13:04+00'))->>'campaign_state', 'sent', 'the younger campaign is sent');
SELECT pg_temp.claim('a4', '2026-12-02 13:05+00');
SELECT is(pg_temp.said('a4'), 'nothing_pending|-|0|-|-|-', 'C1: the rest is not claimable before the decision');
SELECT is(pg_temp.slices(pg_temp.kid(10)), 'rest=-:20,test_a=A:10,test_b=B:10', 'C1: the rest still waits without a version');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(10) AND abtest_slice = 'rest' AND state = 'pending'),
  20, 'C1: all 20 rest rows pending, none sent');
SELECT is((SELECT jsonb_build_object('phase', r->'abtest'->'phase', 'due', r->'abtest'->'decision_due_at')
             FROM public.email_campaign_report(pg_temp.kid(10), '2026-12-02 13:05+00') AS r),
  '{"due": "2026-12-02T17:03:00+00:00", "phase": "waiting"}'::jsonb,
  'C2/E2: phase waiting; the decision is due 4 hours after the last test email (13:03)');
SELECT ok(pg_temp.split_matches(pg_temp.kid(10), '2026-12-02 13:05+00'), 'E1/E4: the report''s split equals the rows (waiting)');

-- [D3] After the start: one rest person leaves the list, one is blocked, one leaves everything.
CREATE TEMP TABLE rest3 AS
  SELECT contact_id, row_number() OVER (ORDER BY contact_id) AS i
    FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(10) AND abtest_slice = 'rest'
   ORDER BY contact_id LIMIT 3;
UPDATE public.email_list_members SET state = 'unsubscribed', unsubscribed_at = '2026-12-02 14:00+00', unsubscribed_by = 'person'
 WHERE list_id = pg_temp.lid(6) AND contact_id = (SELECT contact_id FROM rest3 WHERE i = 1);
INSERT INTO public.email_suppression (email_hash, reason)
SELECT public.email_address_fingerprint(c.email_normalized), 'manual'
  FROM public.email_contacts c WHERE c.id = (SELECT contact_id FROM rest3 WHERE i = 2);
UPDATE public.email_contacts SET unsubscribed_at = '2026-12-02 14:00+00' WHERE id = (SELECT contact_id FROM rest3 WHERE i = 3);

-- Days later the timer decides (no events: nothing to compare, A) and sends the rest.
SELECT is(public.email_campaign_abtest_decide('2026-12-05 12:00+00')->'decided'->0->>'rest_released', '20',
  'C7: the decision releases the 20 rest rows');
SELECT is(pg_temp.slices(pg_temp.kid(10)), 'rest=A:20,test_a=A:10,test_b=B:10', 'D1: every rest row carries the winner (A) only');
SELECT pg_temp.claim('a5', '2026-12-05 12:01+00');
SELECT is(pg_temp.said('a5'), 'group|0010|17|A|A|rest', 'D1/D2: the rest goes as version A; only rest rows; 17 handed out');
SELECT is(pg_temp.got('a5')->>'skipped', '3', 'D3: three rest rows skipped at the claim, days after the start');
SELECT is((SELECT string_agg(r.i || '=' || s.skip_reason, ',' ORDER BY r.i)
             FROM rest3 r JOIN public.email_campaign_sends s ON s.contact_id = r.contact_id AND s.campaign_id = pg_temp.kid(10)),
  '1=left_lists,2=blocked,3=left_all', 'D3: left the list, blocked, left everything: each skipped with its reason');
SELECT is((SELECT count(*)::int FROM jsonb_array_elements(pg_temp.got('a5')->'rows') r
            WHERE (r->>'contact_id')::uuid IN (SELECT contact_id FROM rest3)
               OR (r->>'contact_id')::uuid IN (SELECT contact_id FROM public.email_campaign_sends
                                                WHERE campaign_id = pg_temp.kid(10) AND abtest_slice <> 'rest')),
  0, 'D2/D3: no test person and none of the three is handed out');
SELECT is((pg_temp.accept(pg_temp.got('a5'), '2026-12-05 12:01+00'))->>'campaign_state', 'sent',
  'after the rest the A/B campaign closes as sent');
SELECT is((SELECT count(DISTINCT (r->>'contact_id'))::text || '/' || count(*)
             FROM claims, jsonb_array_elements(c->'rows') r WHERE step IN ('a1', 'a2', 'a5')),
  '37/37', 'D2: over the whole campaign each person was handed out once (40 minus the 3 skipped)');
SELECT ok(pg_temp.split_matches(pg_temp.kid(10), '2026-12-05 13:00+00'), 'E1/E4: the report''s split equals the rows (sent)');
SELECT is((SELECT r->'abtest'->>'phase' || '|' || (r->'abtest'->>'winner') || '|' || (r->'abtest'->>'decided_how')
             FROM public.email_campaign_report(pg_temp.kid(10), '2026-12-05 13:00+00') AS r),
  'decided|A|nothing_to_compare', 'E2: the report names the winner and why');

-- =============================================================================
-- [D4] The daily limit over test and rest, with a second campaign
-- =============================================================================
SELECT is(public.email_settings_set_daily_limit(15, '2026-12-10 12:00-03')->>'daily_limit', '15', 'daily limit 15');
SELECT pg_temp.mk_list(pg_temp.lid(8), 'Lista 188 A/B 20');
SELECT pg_temp.mk_people(32001, 32020, pg_temp.lid(8));
SELECT pg_temp.mk_list(pg_temp.lid(9), 'Lista 188 sin A/B 10');
SELECT pg_temp.mk_people(33001, 33010, pg_temp.lid(9));
SELECT pg_temp.mk_ab(pg_temp.kid(20), pg_temp.lid(8), 25, 1);
SELECT pg_temp.mk_plain(pg_temp.kid(21), pg_temp.lid(9));
SELECT is(public.email_campaign_start(pg_temp.kid(20), '2026-12-10 12:00-03')->'abtest',
  '{"rest": 10, "test_a": 5, "test_b": 5}'::jsonb, 'D4: A/B campaign of 20 at 25%: 5 / 5 / 10');
SELECT is(public.email_campaign_start(pg_temp.kid(21), '2026-12-10 12:01-03')->>'people', '10', 'D4: a second campaign of 10');

CREATE OR REPLACE FUNCTION pg_temp.run(prefix text, t timestamptz) RETURNS text AS $$
DECLARE c jsonb; i integer := 0; out text := '';
BEGIN
  LOOP
    i := i + 1;
    c := pg_temp.claim(prefix || i, t);
    out := out || CASE WHEN out = '' THEN '' ELSE ' ' END
           || CASE WHEN c->>'outcome' = 'group'
                   THEN right(c->>'campaign_id', 2) || coalesce(c->>'version', '') || ':' || jsonb_array_length(c->'rows')
                   ELSE c->>'outcome' END;
    EXIT WHEN c->>'outcome' <> 'group' OR i > 20;
    PERFORM pg_temp.accept(c, t);
  END LOOP;
  RETURN out;
END;
$$ LANGUAGE plpgsql;

SELECT matches(pg_temp.run('d1-', '2026-12-10 12:05-03'), '^20[AB]:5 20[AB]:5 21:5 daily_limit_reached$',
  'D4: day 1: the two test groups (5 + 5), then 5 of the second campaign; then the limit');
SELECT is((public.email_campaign_report(pg_temp.kid(20), '2026-12-10 23:59-03'))->>'went_today', '15', 'D4: 15 went on day 1');
SELECT is(public.email_campaign_abtest_decide('2026-12-10 13:05-03')->'decided'->0->>'rest_released', '10',
  'D4: the A/B campaign is decided an hour after its last test email; its rest is released');
SELECT is(pg_temp.run('d1b-', '2026-12-10 13:06-03'), 'daily_limit_reached', 'D4: the rest waits for the next day');
SELECT is(pg_temp.run('d2-', '2026-12-11 09:00-03'), '20A:10 21:5 nothing_pending',
  'D4: day 2: the older campaign''s rest (10, winner A), then the second campaign''s last 5');
SELECT is((public.email_campaign_report(pg_temp.kid(20), '2026-12-11 23:59-03'))->>'went_today', '15', 'D4: 15 went on day 2');
SELECT is((SELECT string_agg(state, ',' ORDER BY id) FROM public.email_campaigns WHERE id IN (pg_temp.kid(20), pg_temp.kid(21))),
  'sent,sent', 'D4: both campaigns are sent');
SELECT ok(pg_temp.split_matches(pg_temp.kid(20), '2026-12-11 23:59-03'), 'E1/E4: the report''s split equals the rows (daily limit)');

SELECT * FROM finish();
ROLLBACK;
