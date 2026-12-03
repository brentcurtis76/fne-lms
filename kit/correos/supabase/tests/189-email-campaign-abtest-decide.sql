-- Correos kit pgTAP test, adapted from the upstream test 189-email-campaign-abtest-decide.sql: the same
-- assertions on invented data, with the host's admin rule (correos_is_admin) and,
-- where needed, host sources (correos_host_sources) defined inside the test.
-- Lines marked "KIT:" differ from the upstream test.

-- =============================================================================
-- Correos release 4, part 1 — the A/B test: the wait, the decision, the hand
-- pick, "stop the rest", finishing and the report (pgTAP). The clock is passed
-- in.
--
-- Covers the database half of:
--   C2  not decided before the wait; the wait counts from the last test email,
--       also when the daily limit spreads the test over two Chile days
--   C3  test rows that were skipped do not hold the wait open; when no test
--       email went out at all, the wait counts from the last skip
--   C4  by clicks (the higher clicked / delivered, exactly), a click counted
--       once per person; clicks on the unsubscribe and preferences links do
--       not count (also when the event arrives before the note)
--   C5  by opens when EACH version has fewer than 10 clicks
--   C6  tie (by opens and by clicks) -> A; nothing delivered -> A (nothing to
--       compare); a version with nothing delivered counts as share 0
--   C7  the decision stores winner, when, how and the numbers; called twice it
--       decides once; a later event does not change it
--   C8  the hand pick during the test and during the wait (the rest is
--       claimable at once), refused after a decision, on a stopped campaign,
--       before the start, and for a version other than A or B
--   D5  "stop the rest" during the test, the wait and the rest: final,
--       nothing more is claimable, no decision is taken afterwards
--   and: an A/B campaign is not closed while its decision is missing (share
--   50: closed right after the decision); the report's phase, due time and
--   three-way split.
--
-- WHAT THIS FILE CANNOT SHOW: two timer runs deciding at the same instant in
-- two sessions (decide takes the campaign row FOR UPDATE SKIP LOCKED and reads
-- it again; shown here as two calls one after the other).
--
-- Invented people only. Writes every row it needs (also the settings row).
-- Runs inside a transaction and rolls back — local only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(96);

\set admin_uid '''00000000-0000-0000-0000-0000000189aa'''

-- -----------------------------------------------------------------------------
-- Helpers (as postgres)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.cid(n integer) RETURNS uuid AS $$
  SELECT ('18900000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;
CREATE OR REPLACE FUNCTION pg_temp.addr(n integer) RETURNS text AS $$
  SELECT 'p189-' || n || '@correos-prueba.invalid';
$$ LANGUAGE sql IMMUTABLE;
CREATE OR REPLACE FUNCTION pg_temp.lid(n integer) RETURNS uuid AS $$
  SELECT ('18900000-0000-4000-8000-0000000a' || lpad(n::text, 4, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;
CREATE OR REPLACE FUNCTION pg_temp.kid(n integer) RETURNS uuid AS $$
  SELECT ('18900000-0000-4000-8000-0000000e' || lpad(n::text, 4, '0'))::uuid;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION pg_temp.mk_people(first integer, last integer, l uuid, name text) RETURNS void AS $$
  INSERT INTO public.email_lists (id, name) VALUES (l, name);
  INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  SELECT pg_temp.cid(n), pg_temp.addr(n), pg_temp.addr(n), 'manual', 'manual_verified', 'nota de prueba',
         '2026-11-01 10:00+00', '2026-11-01 10:00+00'
    FROM generate_series(first, last) AS n;
  INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_note, basis_recorded_at, subscribed_at)
  SELECT l, pg_temp.cid(n), 'subscribed', 'manual', 'manual_verified', 'nota de prueba', '2026-11-01 10:00+00', '2026-11-01 10:00+00'
    FROM generate_series(first, last) AS n;
$$ LANGUAGE sql;

-- An A/B campaign on list l, started at t.
CREATE OR REPLACE FUNCTION pg_temp.ab(k uuid, l uuid, share integer, wait integer, t timestamptz) RETURNS jsonb AS $$
  INSERT INTO public.email_campaigns (id, subject, subject_b, abtest_on, abtest_share, abtest_wait_hours, target_list_ids)
  VALUES (k, 'Asunto A 189', 'Asunto B 189', true, share, wait, ARRAY[l]);
  SELECT public.email_campaign_start(k, t);
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.accept(c jsonb, t timestamptz) RETURNS jsonb AS $$
  SELECT public.email_campaign_note(c->>'batch_key', 'accepted',
           (SELECT jsonb_agg(jsonb_build_object('send_id', r->>'send_id', 'resend_email_id', 're_' || (r->>'send_id')))
              FROM jsonb_array_elements(c->'rows') r),
           NULL, t);
$$ LANGUAGE sql;

-- Timer runs one minute apart from t: claim (groups of 100) and note yes, until
-- nothing is claimable. Every group must belong to campaign k. Returns the
-- time of the last group sent (NULL when none was).
CREATE OR REPLACE FUNCTION pg_temp.send_all(k uuid, t timestamptz) RETURNS timestamptz AS $$
DECLARE c jsonb; i integer := 0; last timestamptz;
BEGIN
  LOOP
    c := public.email_campaign_claim(t + make_interval(mins => i), 100, interval '5 minutes');
    EXIT WHEN c->>'outcome' <> 'group';
    IF (c->>'campaign_id')::uuid <> k THEN RAISE EXCEPTION 'a group of another campaign was claimed'; END IF;
    PERFORM pg_temp.accept(c, t + make_interval(mins => i));
    last := t + make_interval(mins => i);
    i := i + 1;
    IF i > 50 THEN RAISE EXCEPTION 'runaway'; END IF;
  END LOOP;
  RETURN last;
END;
$$ LANGUAGE plpgsql;

-- Webhook events of type typ for the sent rows number first..last (by contact)
-- of slice sl, through the real entry point. Returns how many were applied.
CREATE OR REPLACE FUNCTION pg_temp.ev(k uuid, sl text, typ text, first integer, last integer, t timestamptz,
                                      detail jsonb DEFAULT '{}'::jsonb) RETURNS integer AS $$
  SELECT count(*) FILTER (WHERE public.email_campaign_webhook_event(
           'svix189-' || typ || '-' || coalesce(detail->>'link', 'x') || '-' || x.id, typ, x.resend_email_id,
           t, detail, NULL, t)->>'outcome' = 'applied')::integer
    FROM (SELECT s.id, s.resend_email_id, row_number() OVER (ORDER BY s.contact_id) AS rn
            FROM public.email_campaign_sends s
           WHERE s.campaign_id = k AND s.abtest_slice = sl AND s.state = 'sent') x
   WHERE x.rn BETWEEN first AND last;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.decided(k uuid) RETURNS text AS $$
  SELECT coalesce(abtest_winner, '-') || '|' || coalesce(abtest_decided_how, '-') || '|'
         || coalesce(abtest_numbers->>'compared', '-') || '|' || coalesce(abtest_decided_at::text, '-')
    FROM public.email_campaigns WHERE id = k;
$$ LANGUAGE sql STABLE;

-- Which of the campaigns k were decided by this call of decide.
CREATE OR REPLACE FUNCTION pg_temp.decide(t timestamptz) RETURNS text AS $$
  SELECT coalesce(string_agg(right(d->>'campaign_id', 2) || ':' || (d->>'winner') || ':' || (d->>'how'), ','), '')
    FROM jsonb_array_elements(public.email_campaign_abtest_decide(t)->'decided') d;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.slices(c uuid) RETURNS text AS $$
  SELECT string_agg(k || ':' || n, ',' ORDER BY k)
    FROM (SELECT abtest_slice || '=' || coalesce(abtest_version, '-') || '=' || state AS k, count(*) AS n
            FROM public.email_campaign_sends WHERE campaign_id = c GROUP BY 1) x;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION pg_temp.split_matches(c uuid, t timestamptz) RETURNS boolean AS $$
  WITH r AS (SELECT public.email_campaign_report(c, t) AS j),
       sl AS (SELECT e.key AS slice, e.value AS v FROM r, jsonb_each(r.j->'abtest'->'slices') e),
       chk AS (
         SELECT (sl.v->>'people')::int    = count(s.*)
            AND (sl.v->>'sent')::int      = count(s.*) FILTER (WHERE s.state = 'sent')
            AND (sl.v->>'waiting')::int   = count(s.*) FILTER (WHERE s.state = 'pending')
            AND (sl.v->>'in_flight')::int = count(s.*) FILTER (WHERE s.state = 'sending')
            AND (sl.v->>'cancelled')::int = count(s.*) FILTER (WHERE s.state = 'cancelled')
            AND (sl.v->>'delivered')::int = count(s.*) FILTER (WHERE s.delivered_at IS NOT NULL)
            AND (sl.v->>'opened')::int    = count(s.*) FILTER (WHERE s.opened_at IS NOT NULL)
            AND (sl.v->>'clicked')::int   = count(s.*) FILTER (WHERE s.clicked_at IS NOT NULL) AS ok
           FROM sl LEFT JOIN public.email_campaign_sends s ON s.campaign_id = c AND s.abtest_slice = sl.slice
          GROUP BY sl.slice, sl.v),
       tot AS (
         SELECT (SELECT (r.j->'counts'->>k.key)::int FROM r) = (SELECT sum((sl.v->>k.key)::int) FROM sl) AS ok
           FROM r, jsonb_each(r.j->'counts') k WHERE jsonb_typeof(k.value) = 'number')
  SELECT (SELECT count(*) FROM chk) = 3 AND (SELECT bool_and(ok) FROM chk) AND (SELECT bool_and(ok) FROM tot);
$$ LANGUAGE sql STABLE;

-- Fixtures.
INSERT INTO auth.users (id, email, instance_id, aud, role) VALUES
  (:admin_uid::uuid, 'admin189@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;

-- The one settings row, written whether or not a row exists.
INSERT INTO public.email_settings (id, daily_limit) VALUES (true, 20000)
ON CONFLICT (id) DO UPDATE SET daily_limit = EXCLUDED.daily_limit;

SELECT pg_temp.mk_people(1, 80, pg_temp.lid(1), 'Lista 189 de 80');
SELECT pg_temp.mk_people(101, 110, pg_temp.lid(2), 'Lista 189 de 10');

SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE status IN ('pending', 'sending')), 0,
  'premise: no other campaign has rows waiting or in flight');

-- =============================================================================
-- [C2, C4, C7] By clicks; clicks that do not count; once; unchanged later
-- 80 people at 25%: 20 / 20 / 40, wait 4 hours.
-- =============================================================================
SELECT is(pg_temp.ab(pg_temp.kid(1), pg_temp.lid(1), 25, 4, '2026-12-01 10:00+00')->'abtest',
  '{"rest": 40, "test_a": 20, "test_b": 20}'::jsonb, 'an A/B campaign of 80 at 25%: 20 / 20 / 40');
SELECT is(pg_temp.send_all(pg_temp.kid(1), '2026-12-01 10:00+00'), '2026-12-01 10:01+00'::timestamptz,
  'the two test groups go out at 10:00 and 10:01');
SELECT is(pg_temp.ev(pg_temp.kid(1), 'test_a', 'delivered', 1, 20, '2026-12-01 11:00+00')
        + pg_temp.ev(pg_temp.kid(1), 'test_a', 'clicked', 1, 10, '2026-12-01 11:00+00')
        + pg_temp.ev(pg_temp.kid(1), 'test_b', 'delivered', 1, 15, '2026-12-01 11:00+00')
        + pg_temp.ev(pg_temp.kid(1), 'test_b', 'clicked', 1, 9, '2026-12-01 11:00+00'),
  54, 'A: 20 delivered, 10 clicked; B: 15 delivered, 9 clicked');
SELECT is(public.email_campaign_webhook_event('svix189-again', 'clicked',
            (SELECT resend_email_id FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(1) AND abtest_slice = 'test_b'
               AND clicked_at IS NOT NULL ORDER BY contact_id LIMIT 1), '2026-12-01 11:05+00', '{}', NULL, '2026-12-01 11:05+00')->>'outcome',
  'applied', 'C4: a second click by the same person is applied ...');
SELECT is(pg_temp.ev(pg_temp.kid(1), 'test_a', 'clicked', 11, 15, '2026-12-01 11:10+00', '{"link": "unsubscribe"}')
        + pg_temp.ev(pg_temp.kid(1), 'test_a', 'clicked', 16, 18, '2026-12-01 11:10+00', '{"link": "preferences"}'),
  8, 'C4: 8 clicks on the unsubscribe (5) and preferences (3) links of A are received and applied');
SELECT is((SELECT count(*)::int FROM public.email_webhook_events
            WHERE svix_id LIKE 'svix189-clicked-unsubscribe-%' OR svix_id LIKE 'svix189-clicked-preferences-%'),
  8, 'C4: ... each stored once by its svix id');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(1) AND abtest_slice = 'test_a'
             AND clicked_at IS NOT NULL), 10, 'C4: ... and none stamps a click (A has still 10 clicks, not 18)');
SELECT is((public.email_campaign_report(pg_temp.kid(1), '2026-12-01 12:00+00'))->'abtest'->'slices'->'test_b'->>'clicked', '9',
  'C4: a click counts once per person (B: 9)');

SELECT is(pg_temp.decide('2026-12-01 14:00+00'), '', 'C2: 3 h 59 min after the last test email: no decision');
SELECT is((SELECT r->'abtest'->>'decision_due_at' FROM public.email_campaign_report(pg_temp.kid(1), '2026-12-01 14:00+00') AS r),
  '2026-12-01T14:01:00+00:00', 'C2: due 4 hours after the last test email (10:01), not after the start (10:00)');
SELECT is(pg_temp.decide('2026-12-01 14:01+00'), '01:B:clicks',
  'C4: at 14:01 B wins by clicks: 9/15 = 60% beats 10/20 = 50% (the 8 link clicks would have made A win)');
SELECT is((SELECT abtest_numbers FROM public.email_campaigns WHERE id = pg_temp.kid(1)),
  '{"A": {"sent": 20, "opened": 0, "clicked": 10, "delivered": 20}, "B": {"sent": 20, "opened": 0, "clicked": 9, "delivered": 15}, "compared": "clicks"}'::jsonb,
  'C7: the numbers the decision was taken on are stored');
SELECT is(pg_temp.decided(pg_temp.kid(1)), 'B|clicks|clicks|2026-12-01 14:01:00+00', 'C7: winner, how and when stored');
SELECT is(pg_temp.decide('2026-12-01 14:01+00'), '', 'C7: a second run at the same moment finds it decided');
SELECT is(pg_temp.decide('2026-12-01 18:00+00'), '', 'C7: a later run changes nothing');
SELECT is(pg_temp.ev(pg_temp.kid(1), 'test_a', 'clicked', 11, 20, '2026-12-01 18:30+00'), 10, 'C7: later, 10 more clicks on A arrive');
SELECT is(pg_temp.decided(pg_temp.kid(1)) || '|' || (SELECT abtest_numbers->'A'->>'clicked' FROM public.email_campaigns WHERE id = pg_temp.kid(1)),
  'B|clicks|clicks|2026-12-01 14:01:00+00|10', 'C7: the decision and its numbers do not change');
SELECT is((public.email_campaign_report(pg_temp.kid(1), '2026-12-01 18:30+00'))->'abtest'->'slices'->'test_a'->>'clicked', '20',
  'E1: the report''s numbers follow the rows (A now has 20 clicks)');
SELECT is(pg_temp.slices(pg_temp.kid(1)), 'rest=B=pending:40,test_a=A=sent:20,test_b=B=sent:20',
  'D1: the 40 rest rows carry B only');

-- [D5] Stop during the rest.
CREATE TEMP TABLE g1 AS SELECT public.email_campaign_claim('2026-12-01 18:31+00', 10, interval '5 minutes') AS c;
SELECT is((SELECT (c->>'version') || '|' || jsonb_array_length(c->'rows') FROM g1), 'B|10', 'a rest group of 10, version B');
SELECT is((pg_temp.accept((SELECT c FROM g1), '2026-12-01 18:31+00'))->>'changed', '10', 'it is sent');
SELECT is(public.email_campaign_stop(pg_temp.kid(1), '2026-12-01 18:32+00')->>'cancelled', '30',
  'D5: stop during the rest: the 30 rest rows left are cancelled');
SELECT is(pg_temp.slices(pg_temp.kid(1)), 'rest=B=cancelled:30,rest=B=sent:10,test_a=A=sent:20,test_b=B=sent:20',
  'D5: nothing else changed');
SELECT ok(pg_temp.split_matches(pg_temp.kid(1), '2026-12-01 18:33+00'), 'E4: the split equals the rows after a stop');

-- =============================================================================
-- [C5, C6] By opens, ties, nothing to compare, nothing delivered on one side
-- =============================================================================
-- Opens: A 9 clicks / 20, 8 opens; B 1 click / 10, 5 opens. Each under 10
-- clicks: opens decide, B (50%) over A (40%), although A leads by clicks.
SELECT pg_temp.ab(pg_temp.kid(2), pg_temp.lid(1), 25, 4, '2026-12-02 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(2), '2026-12-02 10:00+00');
SELECT is(pg_temp.ev(pg_temp.kid(2), 'test_a', 'delivered', 1, 20, '2026-12-02 11:00+00')
        + pg_temp.ev(pg_temp.kid(2), 'test_a', 'clicked', 1, 9, '2026-12-02 11:00+00')
        + pg_temp.ev(pg_temp.kid(2), 'test_a', 'opened', 1, 8, '2026-12-02 11:00+00')
        + pg_temp.ev(pg_temp.kid(2), 'test_b', 'delivered', 1, 10, '2026-12-02 11:00+00')
        + pg_temp.ev(pg_temp.kid(2), 'test_b', 'clicked', 1, 1, '2026-12-02 11:00+00')
        + pg_temp.ev(pg_temp.kid(2), 'test_b', 'opened', 1, 5, '2026-12-02 11:00+00'), 53, 'opens fixture');
SELECT is(pg_temp.decide('2026-12-02 14:01+00'), '02:B:opens', 'C5: each under 10 clicks: B wins by opens (5/10 over 8/20)');
SELECT is(public.email_campaign_stop(pg_temp.kid(2), '2026-12-02 14:02+00')->>'state', 'stopped', '(stopped)');

-- Tie by opens: 10/20 and 5/10.
SELECT pg_temp.ab(pg_temp.kid(3), pg_temp.lid(1), 25, 4, '2026-12-03 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(3), '2026-12-03 10:00+00');
SELECT is(pg_temp.ev(pg_temp.kid(3), 'test_a', 'delivered', 1, 20, '2026-12-03 11:00+00')
        + pg_temp.ev(pg_temp.kid(3), 'test_a', 'opened', 1, 10, '2026-12-03 11:00+00')
        + pg_temp.ev(pg_temp.kid(3), 'test_b', 'delivered', 1, 10, '2026-12-03 11:00+00')
        + pg_temp.ev(pg_temp.kid(3), 'test_b', 'opened', 1, 5, '2026-12-03 11:00+00'), 45, 'tie by opens fixture');
SELECT is(pg_temp.decide('2026-12-03 14:01+00'), '03:A:tie', 'C6: equal shares of opens (50% and 50%): A, tie');
SELECT is((SELECT abtest_numbers->>'compared' FROM public.email_campaigns WHERE id = pg_temp.kid(3)), 'opens',
  'C6: the numbers say opens were compared');
SELECT is(public.email_campaign_stop(pg_temp.kid(3), '2026-12-03 14:02+00')->>'state', 'stopped', '(stopped)');

-- Tie by clicks: 10/20 and 5/10 (A has 10 clicks, so clicks decide).
SELECT pg_temp.ab(pg_temp.kid(4), pg_temp.lid(1), 25, 4, '2026-12-04 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(4), '2026-12-04 10:00+00');
SELECT is(pg_temp.ev(pg_temp.kid(4), 'test_a', 'delivered', 1, 20, '2026-12-04 11:00+00')
        + pg_temp.ev(pg_temp.kid(4), 'test_a', 'clicked', 1, 10, '2026-12-04 11:00+00')
        + pg_temp.ev(pg_temp.kid(4), 'test_b', 'delivered', 1, 10, '2026-12-04 11:00+00')
        + pg_temp.ev(pg_temp.kid(4), 'test_b', 'clicked', 1, 5, '2026-12-04 11:00+00')
        + pg_temp.ev(pg_temp.kid(4), 'test_b', 'opened', 1, 10, '2026-12-04 11:00+00'), 55, 'tie by clicks fixture');
SELECT is(pg_temp.decide('2026-12-04 14:01+00'), '04:A:tie', 'C6: equal shares of clicks (50% and 50%): A, tie');
SELECT is((SELECT abtest_numbers->>'compared' FROM public.email_campaigns WHERE id = pg_temp.kid(4)), 'clicks',
  'C6: clicks were compared (A had 10), not opens (where B leads)');
SELECT is(public.email_campaign_stop(pg_temp.kid(4), '2026-12-04 14:02+00')->>'state', 'stopped', '(stopped)');

-- Nothing delivered on either side.
SELECT pg_temp.ab(pg_temp.kid(5), pg_temp.lid(1), 25, 4, '2026-12-05 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(5), '2026-12-05 10:00+00');
SELECT is(pg_temp.decide('2026-12-05 14:01+00'), '05:A:nothing_to_compare', 'C6: nothing delivered: A, nothing to compare');
SELECT is(public.email_campaign_stop(pg_temp.kid(5), '2026-12-05 14:02+00')->>'state', 'stopped', '(stopped)');

-- Nothing delivered for A (its 3 opens without a delivery count for nothing): share 0.
SELECT pg_temp.ab(pg_temp.kid(6), pg_temp.lid(1), 25, 4, '2026-12-06 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(6), '2026-12-06 10:00+00');
SELECT is(pg_temp.ev(pg_temp.kid(6), 'test_a', 'opened', 1, 3, '2026-12-06 11:00+00')
        + pg_temp.ev(pg_temp.kid(6), 'test_b', 'delivered', 1, 5, '2026-12-06 11:00+00')
        + pg_temp.ev(pg_temp.kid(6), 'test_b', 'opened', 1, 1, '2026-12-06 11:00+00'), 9, 'one side delivered nothing fixture');
SELECT is(pg_temp.decide('2026-12-06 14:01+00'), '06:B:opens', 'C6: a version with nothing delivered has share 0: B (1/5) wins');
SELECT is(public.email_campaign_stop(pg_temp.kid(6), '2026-12-06 14:02+00')->>'state', 'stopped', '(stopped)');

-- =============================================================================
-- [C3] No test email went out at all: every test person left before the claim
-- =============================================================================
SELECT pg_temp.ab(pg_temp.kid(7), pg_temp.lid(1), 25, 2, '2026-12-07 10:00+00');
UPDATE public.email_list_members m SET state = 'unsubscribed', unsubscribed_at = '2026-12-07 10:30+00', unsubscribed_by = 'person'
  FROM public.email_campaign_sends s
 WHERE s.campaign_id = pg_temp.kid(7) AND s.abtest_slice <> 'rest' AND m.contact_id = s.contact_id AND m.list_id = pg_temp.lid(1);
SELECT is(pg_temp.send_all(pg_temp.kid(7), '2026-12-07 11:00+00'), NULL::timestamptz, 'C3: no test email goes out (all 40 skipped)');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(7) AND state = 'skipped'), 40,
  'C3: the 40 test rows are skipped');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = pg_temp.kid(7)), 'sending', 'C3: the campaign is not closed meanwhile');
SELECT is(pg_temp.decide('2026-12-07 12:59+00'), '', 'C3: no decision before 2 hours after the last skip (11:00)');
SELECT is(pg_temp.decide('2026-12-07 13:00+00'), '07:A:nothing_to_compare', 'C3/C6: no test email sent: A, nothing to compare');
SELECT is(pg_temp.send_all(pg_temp.kid(7), '2026-12-07 13:01+00'), '2026-12-07 13:01+00'::timestamptz, 'the rest goes out');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = pg_temp.kid(7)), 'sent', 'then the campaign is sent');
-- The people of the test slices are back on the list (for the next campaigns).
UPDATE public.email_list_members SET state = 'subscribed', unsubscribed_at = NULL, unsubscribed_by = NULL
 WHERE list_id = pg_temp.lid(1) AND state = 'unsubscribed';

-- =============================================================================
-- [C2] The wait with a daily limit that spreads the test over two Chile days
-- =============================================================================
SELECT is(public.email_settings_set_daily_limit(25, '2026-12-20 09:00-03')->>'daily_limit', '25', 'daily limit 25');
SELECT pg_temp.ab(pg_temp.kid(8), pg_temp.lid(1), 25, 4, '2026-12-20 10:00-03');
SELECT is(pg_temp.send_all(pg_temp.kid(8), '2026-12-20 10:00-03'), '2026-12-20 10:01-03'::timestamptz,
  'C2: day 1: 20 of one version and 5 of the other, then the limit');
SELECT is((SELECT count(*)::int FROM public.email_campaign_sends WHERE campaign_id = pg_temp.kid(8) AND abtest_slice <> 'rest' AND state = 'pending'),
  15, 'C2: 15 test rows wait for day 2');
SELECT is(pg_temp.decide('2026-12-20 16:00-03'), '', 'C2: 6 hours after day 1''s test emails: no decision (the test has not ended)');
SELECT is((SELECT r->'abtest'->>'phase' FROM public.email_campaign_report(pg_temp.kid(8), '2026-12-20 16:00-03') AS r), 'testing',
  'E2: the phase is still testing');
SELECT is(pg_temp.send_all(pg_temp.kid(8), '2026-12-21 09:00-03'), '2026-12-21 09:00-03'::timestamptz, 'C2: day 2: the last 15 go at 09:00');
SELECT is(pg_temp.decide('2026-12-21 12:59-03'), '', 'C2: 3 h 59 min after the last test email of day 2: no decision');
SELECT is(pg_temp.decide('2026-12-21 13:00-03'), '08:A:nothing_to_compare', 'C2: 4 hours after it: decided');
SELECT is(public.email_campaign_stop(pg_temp.kid(8), '2026-12-21 13:01-03')->>'state', 'stopped', '(stopped)');
SELECT is(public.email_settings_set_daily_limit(20000, '2026-12-21 13:01-03')->>'daily_limit', '20000', 'daily limit back to 20000');

-- =============================================================================
-- Finish only after the decision (share 50: no rest)
-- =============================================================================
SELECT is(pg_temp.ab(pg_temp.kid(9), pg_temp.lid(2), 50, 1, '2026-12-09 10:00+00')->'abtest',
  '{"rest": 0, "test_a": 5, "test_b": 5}'::jsonb, '10 people at 50%: 5 / 5 / 0');
SELECT is(pg_temp.send_all(pg_temp.kid(9), '2026-12-09 10:00+00'), '2026-12-09 10:01+00'::timestamptz, 'both test groups sent');
SELECT is(public.email_campaign_complete_if_done(pg_temp.kid(9), '2026-12-09 10:30+00'), '{"ok": true, "state": "sending"}'::jsonb,
  'nothing pending, but no decision: the campaign is not closed');
SELECT is((SELECT r->'abtest'->>'phase' FROM public.email_campaign_report(pg_temp.kid(9), '2026-12-09 10:30+00') AS r), 'waiting',
  'E2: the phase is waiting');
SELECT is(pg_temp.decide('2026-12-09 11:01+00'), '09:A:nothing_to_compare', 'decided after the wait');
SELECT is((SELECT state || '|' || completed_at::text FROM public.email_campaigns WHERE id = pg_temp.kid(9)),
  'sent|2026-12-09 11:01:00+00', 'closed right after the decision');

-- =============================================================================
-- [C8] The hand pick during the test (and a not-counting click kept early)
-- =============================================================================
SELECT pg_temp.ab(pg_temp.kid(10), pg_temp.lid(1), 25, 4, '2026-12-10 10:00+00');
CREATE TEMP TABLE g10 AS SELECT public.email_campaign_claim('2026-12-10 10:01+00', 100, interval '5 minutes') AS c;
SELECT is(public.email_campaign_webhook_event('svix189-early-unsub', 'clicked',
            're_' || ((SELECT c FROM g10)->'rows'->0->>'send_id'), '2026-12-10 10:01:30+00', '{"link": "unsubscribe"}', NULL,
            '2026-12-10 10:01:30+00')->>'outcome', 'kept',
  'C4: an unsubscribe-link click that arrives before the note is kept');
SELECT is(public.email_campaign_abtest_pick(pg_temp.kid(10), 'B', :admin_uid::uuid, '2026-12-10 10:02+00'),
  '{"ok": true, "how": "hand", "winner": "B", "campaign_state": "sending", "rest_released": 40}'::jsonb,
  'C8: the admin picks B while the test is still going out');
SELECT is(pg_temp.decided(pg_temp.kid(10)) || '|' || (SELECT abtest_decided_by::text FROM public.email_campaigns WHERE id = pg_temp.kid(10)),
  'B|hand|-|2026-12-10 10:02:00+00|00000000-0000-0000-0000-0000000189aa', 'C8: stored as picked by hand, with who and when');
SELECT is((SELECT abtest_numbers FROM public.email_campaigns WHERE id = pg_temp.kid(10)),
  '{"A": {"sent": 0, "opened": 0, "clicked": 0, "delivered": 0}, "B": {"sent": 0, "opened": 0, "clicked": 0, "delivered": 0}, "compared": null}'::jsonb,
  'C8: with the numbers at that moment');
SELECT is((pg_temp.accept((SELECT c FROM g10), '2026-12-10 10:03+00'))->>'events_applied', '1', 'the in-flight group is noted; the kept click is applied');
SELECT is((SELECT clicked_at::text FROM public.email_campaign_sends WHERE id = ((SELECT c FROM g10)->'rows'->0->>'send_id')::uuid), NULL,
  'C4: ... and does not stamp a click');
SELECT is(public.email_campaign_abtest_pick(pg_temp.kid(10), 'A', :admin_uid::uuid, '2026-12-10 10:04+00'),
  '{"ok": false, "code": "already_decided", "how": "hand", "winner": "B"}'::jsonb, 'C8: a second pick is refused');
SELECT is(pg_temp.decide('2026-12-11 10:00+00'), '', 'C7: the timer does not decide it again');
SELECT ok(t BETWEEN '2026-12-10 10:05+00' AND '2026-12-10 10:06+00',
  'C8: the rest goes at once, in the same runs as the rest of the test')
  FROM (SELECT pg_temp.send_all(pg_temp.kid(10), '2026-12-10 10:05+00') AS t OFFSET 0) x;
SELECT is(pg_temp.slices(pg_temp.kid(10)), 'rest=B=sent:40,test_a=A=sent:20,test_b=B=sent:20',
  'D1: the rest got only B; each test person got their own version');
SELECT is((SELECT state FROM public.email_campaigns WHERE id = pg_temp.kid(10)), 'sent', 'the campaign is sent');
SELECT is((SELECT r->'abtest'->>'phase' || '|' || (r->'abtest'->>'decided_by') FROM public.email_campaign_report(pg_temp.kid(10), '2026-12-10 12:00+00') AS r),
  'decided|00000000-0000-0000-0000-0000000189aa', 'E2: the report says decided, and by whom');
SELECT ok(pg_temp.split_matches(pg_temp.kid(10), '2026-12-10 12:00+00'), 'E1/E4: the split equals the rows');

-- =============================================================================
-- [C8] The hand pick during the wait
-- =============================================================================
SELECT pg_temp.ab(pg_temp.kid(11), pg_temp.lid(1), 25, 4, '2026-12-11 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(11), '2026-12-11 10:00+00');
SELECT is((public.email_campaign_abtest_pick(pg_temp.kid(11), 'A', :admin_uid::uuid, '2026-12-11 12:00+00'))->>'rest_released', '40',
  'C8: picked A during the wait');
SELECT throws_ok(format($q$ INSERT INTO public.email_campaign_sends (campaign_id, contact_id, abtest_slice, abtest_version)
                            VALUES (%L, %L, 'rest', 'A') $q$, pg_temp.kid(11), pg_temp.cid(999)),
  '22023', 'email_campaign_sends: abtest_slice_final', 'the guard refuses a rest row inserted with a version, also the winner''s (A)');
CREATE TEMP TABLE g11 AS SELECT public.email_campaign_claim('2026-12-11 12:01+00', 100, interval '5 minutes') AS c;
SELECT is((SELECT right(c->>'campaign_id', 2) || '|' || (c->>'version') || '|' || jsonb_array_length(c->'rows') FROM g11), '11|A|40',
  'C8: the next run sends the rest as A without waiting further');
CREATE TEMP TABLE g11r AS SELECT public.email_campaign_claim('2026-12-11 12:07+00', 100, interval '5 minutes') AS c;
SELECT is((SELECT (c->>'retry') || '|' || (c->>'version') || '|' || jsonb_array_length(c->'rows') FROM g11r), 'true|A|40',
  'D6: an unanswered A/B group is handed back as a retry, with its version');
SELECT is((SELECT c->>'batch_key' FROM g11r), (SELECT c->>'batch_key' FROM g11), 'D6: ... and the same key');
SELECT is(public.email_campaign_stop(pg_temp.kid(11), '2026-12-11 12:08+00')->>'in_flight', '40', '(stopped; the group in flight keeps its fate)');

-- =============================================================================
-- [D5, C8] Stop during the test and during the wait; refused picks
-- =============================================================================
SELECT pg_temp.ab(pg_temp.kid(12), pg_temp.lid(1), 25, 4, '2026-12-12 10:00+00');
CREATE TEMP TABLE g12 AS SELECT public.email_campaign_claim('2026-12-12 10:01+00', 100, interval '5 minutes') AS c;
SELECT is(public.email_campaign_stop(pg_temp.kid(12), '2026-12-12 10:02+00') - 'already',
  '{"ok": true, "state": "stopped", "in_flight": 20, "cancelled": 60}'::jsonb,
  'D5: stop during the test: the other test version and the rest (60) cancelled; the group in flight keeps its fate');
SELECT is(public.email_campaign_abtest_pick(pg_temp.kid(12), 'A', :admin_uid::uuid, '2026-12-12 10:03+00'),
  '{"ok": false, "code": "stopped"}'::jsonb, 'C8/D5: a hand pick on a stopped campaign is refused');
SELECT is((pg_temp.accept((SELECT c FROM g12), '2026-12-12 10:04+00'))->>'campaign_state', 'stopped', 'the group in flight is noted');
SELECT is(pg_temp.decide('2026-12-13 10:00+00'), '', 'D5: no decision is taken afterwards');
SELECT is((SELECT coalesce(abtest_winner, '-') || '|' || state || '|' || (completed_at IS NOT NULL)::text
             FROM public.email_campaigns WHERE id = pg_temp.kid(12)), '-|stopped|true', 'D5: no winner; stopped and completed');
SELECT is((SELECT jsonb_build_object('phase', r->'abtest'->'phase', 'due', r->'abtest'->'decision_due_at')
             FROM public.email_campaign_report(pg_temp.kid(12), '2026-12-13 10:00+00') AS r),
  '{"due": null, "phase": null}'::jsonb, 'E2: a campaign stopped before a decision has no phase and no due time');

SELECT pg_temp.ab(pg_temp.kid(13), pg_temp.lid(1), 25, 4, '2026-12-13 10:00+00');
SELECT pg_temp.send_all(pg_temp.kid(13), '2026-12-13 10:00+00');
SELECT is(public.email_campaign_stop(pg_temp.kid(13), '2026-12-13 11:00+00')->>'cancelled', '40',
  'D5: stop during the wait: the 40 rest rows cancelled');
SELECT is(pg_temp.decide('2026-12-13 15:00+00'), '', 'D5: no decision after the wait');
SELECT is(pg_temp.slices(pg_temp.kid(13)), 'rest=-=cancelled:40,test_a=A=sent:20,test_b=B=sent:20',
  'D5: the rest never got a version; nothing was claimed');

INSERT INTO public.email_campaigns (id, subject, subject_b, abtest_on, target_list_ids)
VALUES (pg_temp.kid(14), 'Borrador 189', 'Borrador B 189', true, ARRAY[pg_temp.lid(1)]);
SELECT is(public.email_campaign_abtest_pick(pg_temp.kid(14), 'A', :admin_uid::uuid, '2026-12-14 10:00+00'),
  '{"ok": false, "code": "not_started", "state": "draft"}'::jsonb, 'C8: a hand pick before the start is refused');
SELECT throws_ok($$ SELECT public.email_campaign_abtest_pick('18900000-0000-4000-8000-0000000e0014', 'C',
                     '00000000-0000-0000-0000-0000000189aa', '2026-12-14 10:00+00') $$,
  '22023', 'email_campaign_abtest_pick: version_invalid', 'C8: a version other than A or B is an error');
SELECT is(public.email_campaign_abtest_pick(gen_random_uuid(), 'A', :admin_uid::uuid, '2026-12-14 10:00+00'),
  '{"ok": false, "code": "campaign_not_found"}'::jsonb, 'C8: an unknown campaign');
SELECT throws_ok($$ SELECT public.email_campaign_abtest_decide(NULL) $$, '22023', 'email_campaign_abtest_decide: arguments_required',
  'decide needs the time');

SELECT * FROM finish();
ROLLBACK;
