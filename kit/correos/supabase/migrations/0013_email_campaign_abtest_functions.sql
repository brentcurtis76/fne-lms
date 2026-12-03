-- =============================================================================
-- Correos kit migration 0013. Derived statement for statement from the
-- upstream migration 20261203200100_email_campaign_abtest_functions.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261203200100_email_campaign_abtest_functions.sql — Correos release 4, part 1
--
-- The database side of the A/B test. Columns, rules and guards:
-- 20261203200000. Release 3's functions (20261125200100 and later) are LIVE
-- and are not edited; the ones that must behave differently for an A/B
-- campaign are replaced here with CREATE OR REPLACE, keeping name,
-- parameters (none has a default) and return type, so release 3's engine
-- keeps working against them. FOR A CAMPAIGN WITHOUT A/B EVERY REPLACED
-- FUNCTION ANSWERS AND WRITES EXACTLY AS BEFORE: each one branches on
-- email_campaigns.abtest_on and keeps release 3's statements on the other
-- branch.
--
-- Replaced (same signature):
--   email_campaign_start(campaign, now)              (A/B: builds the slices;
--                                                     ab_too_small)
--   email_campaign_claim(now, group size, stale after) (A/B: rest rows not
--                                                     claimable before the
--                                                     decision; one version per
--                                                     group; key "version")
--   email_campaign_report(campaign, now)             (A/B: key "abtest")
--   email_campaign_finish(campaign, now, wait)       internal (A/B: not closed
--                                                     while undecided)
--   email_campaign_apply_event(svix id, send, now)   internal (a click whose
--                                                     stored detail says
--                                                     {"link": "unsubscribe"}
--                                                     or {"link":
--                                                     "preferences"} is not
--                                                     stamped)
-- New, callable by service_role (EXECUTE for service_role only):
--   email_campaign_abtest_decide(now)                    -> jsonb
--   email_campaign_abtest_pick(campaign, version, admin, now) -> jsonb
-- New, internal (EXECUTE for nobody):
--   email_campaign_abtest_numbers(campaign)              -> jsonb
--   email_campaign_abtest_due(campaign)                  -> timestamptz
--   email_campaign_abtest_settle(campaign, winner, how, by, numbers, now)
--                                                        -> integer
--   email_campaign_abtest_counts(campaign, slice, now)   -> jsonb
-- Unchanged and still right for A/B: email_campaign_stop (every pending row,
-- test or rest, is cancelled; a stopped campaign is never decided, because
-- decide and pick act only on state sending), email_campaign_note,
-- email_campaign_webhook_event, start_due and start_confirmed (they call
-- email_campaign_start), schedule, cancel, complete_if_done (calls finish).
--
-- THE SLICES. With A/B on and N people (each person once, as in release 3):
-- k = greatest(1, floor(N * share / 100)) people get A, k get B, N - 2k are
-- the rest. Who lands where is the order of md5(campaign id || ':' ||
-- contact id) (then contact id): not the address, not the name, not the age
-- of a row, and the same answer however often it is asked. N < 2 (two slices
-- do not fit): refused, code ab_too_small, nothing written.
--
-- THE DECISION (email_campaign_abtest_decide, every timer run). For each A/B
-- campaign in state sending without a winner, whose test rows are all final
-- (none pending, none sending) and p_now >= (last test email sent) + wait
-- hours. "Last test email sent" = the latest sent_at of a test row in state
-- sent; when no test row was ever sent, the latest moment a test row became
-- final (sent_at, skipped_at, unknown_at, cancelled_at; for a refused row,
-- which has no stamp of its own, its claimed_at). Numbers over the TEST rows,
-- per version: delivered, clicked, opened (rows with the stamp), and sent.
--   * no test row sent, or nothing delivered on either side -> A,
--     nothing_to_compare
--   * a version with 10 clicks or more -> the higher clicked / delivered,
--     clicks
--   * otherwise (each fewer than 10 clicks) -> the higher opened /
--     delivered, opens
--   * equal shares -> A, tie
-- A version with nothing delivered has share 0. Shares are compared exactly,
-- by cross-multiplying whole numbers. Then every rest row gets the winner's
-- version (and becomes claimable) and the campaign is finished if nothing is
-- left (share 50 has no rest).
--
-- SERIALISATION. decide takes each candidate campaign row FOR UPDATE SKIP
-- LOCKED and re-reads it (state sending, no winner) after the lock, so of two
-- runs at once one decides and the other skips it or finds it decided. pick
-- takes the row FOR UPDATE (waits) and refuses when a winner exists. A
-- decision is never changed: the guard trigger refuses it.
--
-- Nothing here deletes a row. Time is p_now; nothing reads the clock.
-- Argument errors raise SQLSTATE 22023 '<function>: <code>'; refusals are
-- {ok:false, code} and change nothing.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Internal: per version, over the TEST rows of one campaign
-- {"A": {sent, delivered, clicked, opened}, "B": {...}}
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_abtest_numbers(p_campaign_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'A', jsonb_build_object(
      'sent',      count(*) FILTER (WHERE s.abtest_slice = 'test_a' AND s.state = 'sent'),
      'delivered', count(*) FILTER (WHERE s.abtest_slice = 'test_a' AND s.delivered_at IS NOT NULL),
      'clicked',   count(*) FILTER (WHERE s.abtest_slice = 'test_a' AND s.clicked_at IS NOT NULL),
      'opened',    count(*) FILTER (WHERE s.abtest_slice = 'test_a' AND s.opened_at IS NOT NULL)),
    'B', jsonb_build_object(
      'sent',      count(*) FILTER (WHERE s.abtest_slice = 'test_b' AND s.state = 'sent'),
      'delivered', count(*) FILTER (WHERE s.abtest_slice = 'test_b' AND s.delivered_at IS NOT NULL),
      'clicked',   count(*) FILTER (WHERE s.abtest_slice = 'test_b' AND s.clicked_at IS NOT NULL),
      'opened',    count(*) FILTER (WHERE s.abtest_slice = 'test_b' AND s.opened_at IS NOT NULL)))
    FROM public.email_campaign_sends s
   WHERE s.campaign_id = p_campaign_id
     AND s.abtest_slice = ANY (ARRAY['test_a'::text, 'test_b'::text]);
$$;

REVOKE ALL ON FUNCTION public.email_campaign_abtest_numbers(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_abtest_numbers(uuid) IS
  'Internal (Correos A/B): per version, over the test rows of one campaign: sent (state sent), delivered, clicked, opened (rows with that stamp). Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: when the automatic decision is due. NULL while a test row is
-- pending or sending (the test has not ended) or the campaign has no test
-- row; otherwise (last test email sent, see the header) + wait hours.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_abtest_due(p_campaign_id uuid)
RETURNS timestamp with time zone
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
           WHEN count(*) = 0 OR bool_or(s.status = ANY (ARRAY['pending'::text, 'sending'::text])) THEN NULL
           ELSE coalesce(max(s.sent_at) FILTER (WHERE s.state = 'sent'),
                         max(coalesce(s.sent_at, s.skipped_at, s.unknown_at, s.cancelled_at, s.claimed_at, s.created_at)))
                + make_interval(hours => max(c.abtest_wait_hours))
         END
    FROM public.email_campaign_sends s
    JOIN public.email_campaigns c ON c.id = s.campaign_id
   WHERE s.campaign_id = p_campaign_id
     AND s.abtest_slice = ANY (ARRAY['test_a'::text, 'test_b'::text]);
$$;

REVOKE ALL ON FUNCTION public.email_campaign_abtest_due(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_abtest_due(uuid) IS
  'Internal (Correos A/B): when the automatic decision is due: NULL while a test row is pending or sending; else the latest sent_at of a sent test row (none sent: the latest moment a test row became final) plus abtest_wait_hours. Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: store a decision and release the rest. The caller holds the
-- campaign row lock and has checked: A/B, sending, no winner.
-- Returns how many rest rows got the winner's version.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_abtest_settle(
  p_campaign_id uuid,
  p_winner text,
  p_how text,
  p_by uuid,
  p_numbers jsonb,
  p_now timestamp with time zone
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_n integer;
BEGIN
  UPDATE public.email_campaigns
     SET abtest_winner = p_winner,
         abtest_decided_how = p_how,
         abtest_decided_by = p_by,
         abtest_numbers = p_numbers,
         abtest_decided_at = p_now
   WHERE id = p_campaign_id
     AND abtest_winner IS NULL;

  UPDATE public.email_campaign_sends s
     SET abtest_version = p_winner
   WHERE s.campaign_id = p_campaign_id
     AND s.abtest_slice = 'rest'
     AND s.abtest_version IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  -- Share 50 leaves no rest; a campaign whose rest was all skipped or whose
  -- test ended may be finished now.
  PERFORM public.email_campaign_finish(p_campaign_id, p_now, true);
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_abtest_settle(uuid, text, text, uuid, jsonb, timestamp with time zone)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_abtest_settle(uuid, text, text, uuid, jsonb, timestamp with time zone) IS
  'Internal (Correos A/B): stores the decision (winner, how, by, numbers, decided_at = p_now), gives every rest row the winner''s version (claimable from then on) and finishes the campaign when nothing is left. Returns the number of rest rows released. Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: the report's counts, over the rows of one slice
-- (same keys and meaning as email_campaign_report's "counts").
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_abtest_counts(
  p_campaign_id uuid,
  p_slice text,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
           'people',            count(*),
           'sent',              count(*) FILTER (WHERE s.state = 'sent'),
           'delivered',         count(*) FILTER (WHERE s.delivered_at IS NOT NULL),
           'opened',            count(*) FILTER (WHERE s.opened_at IS NOT NULL),
           'clicked',           count(*) FILTER (WHERE s.clicked_at IS NOT NULL),
           'bounced',           count(*) FILTER (WHERE s.bounced_at IS NOT NULL),
           'bounced_permanent', count(*) FILTER (WHERE s.bounce_permanent IS TRUE),
           'complained',        count(*) FILTER (WHERE s.complained_at IS NOT NULL),
           'unsubscribed',      count(*) FILTER (WHERE s.unsubscribed_at IS NOT NULL),
           'skipped',           count(*) FILTER (WHERE s.state = 'skipped'),
           'skipped_by_reason', jsonb_build_object(
              'erased',     count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'erased'),
              'blocked',    count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'blocked'),
              'left_all',   count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'left_all'),
              'left_lists', count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'left_lists'),
              'policy',     count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'policy')),
           'failed',            count(*) FILTER (WHERE s.state = 'failed'),
           'unknown',           count(*) FILTER (WHERE s.state = 'unknown'),
           'cancelled',         count(*) FILTER (WHERE s.state = 'cancelled'),
           'waiting',           count(*) FILTER (WHERE s.state = 'pending'),
           'in_flight',         count(*) FILTER (WHERE s.state = 'sending'),
           'went_today_campaign', count(*) FILTER (
              WHERE s.status <> 'skipped'
                AND s.first_try_at >= (((p_now AT TIME ZONE 'America/Santiago')::date)::timestamp
                                       AT TIME ZONE 'America/Santiago')
                AND s.first_try_at <  ((((p_now AT TIME ZONE 'America/Santiago')::date + 1))::timestamp
                                       AT TIME ZONE 'America/Santiago'))
         )
    FROM public.email_campaign_sends s
   WHERE s.campaign_id = p_campaign_id
     AND s.abtest_slice = p_slice;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_abtest_counts(uuid, text, timestamp with time zone)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_abtest_counts(uuid, text, timestamp with time zone) IS
  'Internal (Correos A/B): the report''s counts (same keys as email_campaign_report counts) over the rows of one slice (test_a, test_b, rest). Executable by no role.';


-- =============================================================================
-- Replaced (internal): finish. An A/B campaign without a winner is not closed,
-- even when no row is pending or sending. Otherwise as release 3.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_finish(
  p_campaign_id uuid,
  p_now timestamp with time zone,
  p_wait boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_state  text;
  v_done   timestamp with time zone;
  v_abtest boolean;
  v_winner text;
BEGIN
  IF p_wait THEN
    SELECT c.state, c.completed_at, c.abtest_on, c.abtest_winner INTO v_state, v_done, v_abtest, v_winner
      FROM public.email_campaigns c WHERE c.id = p_campaign_id FOR UPDATE;
  ELSE
    SELECT c.state, c.completed_at, c.abtest_on, c.abtest_winner INTO v_state, v_done, v_abtest, v_winner
      FROM public.email_campaigns c WHERE c.id = p_campaign_id FOR UPDATE SKIP LOCKED;
  END IF;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_state = 'sending' THEN
    -- A/B: the rest waits for the decision; nothing closes before it.
    IF v_abtest AND v_winner IS NULL THEN
      RETURN v_state;
    END IF;
    IF EXISTS (SELECT 1 FROM public.email_campaign_sends s
                WHERE s.campaign_id = p_campaign_id
                  AND s.status = ANY (ARRAY['pending'::text, 'sending'::text])) THEN
      RETURN v_state;
    END IF;
    UPDATE public.email_campaigns c
       SET status = CASE WHEN EXISTS (
                           SELECT 1 FROM public.email_campaign_sends s
                            WHERE s.campaign_id = p_campaign_id
                              AND s.state = ANY (ARRAY['failed'::text, 'unknown'::text]))
                         THEN 'sent_with_errors' ELSE 'sent' END,
           completed_at = p_now
     WHERE c.id = p_campaign_id
    RETURNING c.state INTO v_state;
  ELSIF v_state = 'stopped' AND v_done IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.email_campaign_sends s
                    WHERE s.campaign_id = p_campaign_id AND s.status = 'sending'::text) THEN
      UPDATE public.email_campaigns SET completed_at = p_now WHERE id = p_campaign_id;
    END IF;
  END IF;
  RETURN v_state;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_finish(uuid, timestamp with time zone, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_finish(uuid, timestamp with time zone, boolean) IS
  'Internal (Correos): finishes a campaign with nothing left: sending with no pending/sending row becomes sent (or sent_with_errors when a row is failed or unknown), completed_at = p_now; an A/B campaign without a winner is never closed (release 4); stopped with no sending row gets completed_at. Returns the state. Executable by no role.';


-- =============================================================================
-- Replaced (internal): apply one stored event. As release 3, except that a
-- click whose stored detail is {"link": "unsubscribe"} or {"link":
-- "preferences"} does not stamp clicked_at (it is still stored once and
-- marked applied).
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_apply_event(
  p_svix_id text,
  p_send_id uuid,
  p_now timestamp with time zone
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event   public.email_webhook_events%ROWTYPE;
  v_at      timestamp with time zone;
  v_contact uuid;
  v_perm    boolean;
  v_blocked boolean := false;
BEGIN
  SELECT * INTO v_event FROM public.email_webhook_events e WHERE e.svix_id = p_svix_id FOR UPDATE;
  IF NOT FOUND OR v_event.applied_at IS NOT NULL THEN
    RETURN false;
  END IF;
  SELECT s.contact_id INTO v_contact FROM public.email_campaign_sends s WHERE s.id = p_send_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_at := coalesce(v_event.occurred_at, v_event.received_at, p_now);

  IF v_event.event_type = 'email.delivered' THEN
    UPDATE public.email_campaign_sends
       SET delivered_at = CASE WHEN delivered_at IS NULL OR v_at < delivered_at THEN v_at ELSE delivered_at END
     WHERE id = p_send_id;
  ELSIF v_event.event_type = 'email.opened' THEN
    UPDATE public.email_campaign_sends
       SET opened_at = CASE WHEN opened_at IS NULL OR v_at < opened_at THEN v_at ELSE opened_at END
     WHERE id = p_send_id;
  ELSIF v_event.event_type = 'email.clicked' THEN
    -- A click on the unsubscribe or preferences link is not a click.
    IF NOT (coalesce(v_event.detail->>'link', '') = ANY (ARRAY['unsubscribe'::text, 'preferences'::text])) THEN
      UPDATE public.email_campaign_sends
         SET clicked_at = CASE WHEN clicked_at IS NULL OR v_at < clicked_at THEN v_at ELSE clicked_at END
       WHERE id = p_send_id;
    END IF;
  ELSIF v_event.event_type = 'email.bounced' THEN
    -- Permanence not given: the stricter reading, permanent.
    v_perm := coalesce(v_event.bounce_permanent, true);
    UPDATE public.email_campaign_sends
       SET bounced_at = CASE WHEN bounced_at IS NULL OR v_at < bounced_at THEN v_at ELSE bounced_at END,
           bounce_permanent = coalesce(bounce_permanent, false) OR v_perm
     WHERE id = p_send_id;
    IF v_perm THEN
      v_blocked := public.email_campaign_block_contact(v_contact, 'bounce', p_now);
    END IF;
  ELSIF v_event.event_type = 'email.complained' THEN
    UPDATE public.email_campaign_sends
       SET complained_at = CASE WHEN complained_at IS NULL OR v_at < complained_at THEN v_at ELSE complained_at END
     WHERE id = p_send_id;
    v_blocked := public.email_campaign_block_contact(v_contact, 'complaint', p_now);
  END IF;

  UPDATE public.email_webhook_events
     SET applied_at = p_now, send_id = p_send_id
   WHERE svix_id = p_svix_id;
  RETURN v_blocked;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_apply_event(text, uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_apply_event(text, uuid, timestamp with time zone) IS
  'Internal (Correos): applies one stored webhook event to one send row, once (stamps keep the earliest time; a permanent or unspecified bounce and a complaint block the address; a click whose stored detail has link = unsubscribe or preferences does not stamp clicked_at), and marks the event applied. Executable by no role.';


-- =============================================================================
-- Replaced: start. Without A/B exactly as release 3. With A/B on: the slices
-- (see the header) in the same all-or-nothing insert; N = 1 is refused with
-- {ok:false, code:'ab_too_small', people:1} and nothing is written (a
-- scheduled campaign stays scheduled); N = 0 is release 3's "nobody".
-- A/B answer: {ok:true, started:true, people, abtest:{test_a, test_b, rest}}.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_start(
  p_campaign_id uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c      public.email_campaigns%ROWTYPE;
  v_people integer;
  v_n      integer;
BEGIN
  IF p_campaign_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_start: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.send_started_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'started', false, 'already_started', true, 'state', v_c.state,
      'people', (SELECT count(*)::integer FROM public.email_campaign_sends s WHERE s.campaign_id = p_campaign_id));
  END IF;
  IF NOT (v_c.state::text = ANY (ARRAY['draft'::text, 'scheduled'::text])) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_startable', 'state', v_c.state);
  END IF;
  IF v_c.state = 'scheduled' AND v_c.scheduled_at > p_now THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_due', 'scheduled_at', v_c.scheduled_at);
  END IF;
  IF btrim(coalesce(v_c.subject, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_subject');
  END IF;
  IF cardinality(v_c.target_list_ids) = 0 THEN
    IF v_c.state = 'scheduled' THEN
      UPDATE public.email_campaigns SET cancelled_at = p_now, cancel_reason = 'nobody' WHERE id = p_campaign_id;
      RETURN jsonb_build_object('ok', false, 'code', 'no_lists', 'cancelled', true);
    END IF;
    RETURN jsonb_build_object('ok', false, 'code', 'no_lists');
  END IF;

  IF v_c.abtest_on THEN
    SELECT count(DISTINCT mm.contact_id)::integer INTO v_n
      FROM public.email_mailable_members mm
     WHERE mm.list_id = ANY (v_c.target_list_ids);
    IF v_n = 1 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ab_too_small', 'people', v_n);
    END IF;

    -- One statement: who is in, how many (n), and each person's place in the
    -- hash order; k = greatest(1, floor(n * share / 100)).
    INSERT INTO public.email_campaign_sends (campaign_id, contact_id, status, created_at, abtest_slice, abtest_version)
    SELECT p_campaign_id, r.contact_id, 'pending', p_now,
           CASE WHEN r.rn <= r.k THEN 'test_a' WHEN r.rn <= 2 * r.k THEN 'test_b' ELSE 'rest' END,
           CASE WHEN r.rn <= r.k THEN 'A' WHEN r.rn <= 2 * r.k THEN 'B' END
      FROM (SELECT o.contact_id, o.rn, greatest(1, (o.n * v_c.abtest_share) / 100) AS k, o.n
              FROM (SELECT a.contact_id,
                           row_number() OVER (ORDER BY md5(p_campaign_id::text || ':' || a.contact_id::text), a.contact_id) AS rn,
                           count(*) OVER () AS n
                      FROM (SELECT DISTINCT mm.contact_id
                              FROM public.email_mailable_members mm
                             WHERE mm.list_id = ANY (v_c.target_list_ids)) a) o) r
     WHERE r.n >= 2 * r.k
    ON CONFLICT (campaign_id, contact_id) DO NOTHING;
    GET DIAGNOSTICS v_people = ROW_COUNT;

    -- The audience shrank to one person between the count and the insert.
    IF v_people = 0 AND EXISTS (SELECT 1 FROM public.email_mailable_members mm
                                 WHERE mm.list_id = ANY (v_c.target_list_ids)) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ab_too_small', 'people', 1);
    END IF;
  ELSE
    INSERT INTO public.email_campaign_sends (campaign_id, contact_id, status, created_at)
    SELECT p_campaign_id, a.contact_id, 'pending', p_now
      FROM (SELECT DISTINCT mm.contact_id
              FROM public.email_mailable_members mm
             WHERE mm.list_id = ANY (v_c.target_list_ids)) a
    ON CONFLICT (campaign_id, contact_id) DO NOTHING;
    GET DIAGNOSTICS v_people = ROW_COUNT;
  END IF;

  IF v_people = 0 THEN
    IF v_c.state = 'scheduled' THEN
      UPDATE public.email_campaigns SET cancelled_at = p_now, cancel_reason = 'nobody' WHERE id = p_campaign_id;
      RETURN jsonb_build_object('ok', false, 'code', 'nobody', 'cancelled', true);
    END IF;
    RETURN jsonb_build_object('ok', false, 'code', 'nobody');
  END IF;

  UPDATE public.email_campaigns
     SET status = 'sending', send_started_at = p_now
   WHERE id = p_campaign_id;

  IF v_c.abtest_on THEN
    RETURN jsonb_build_object('ok', true, 'started', true, 'people', v_people,
      'abtest', (SELECT jsonb_build_object(
                          'test_a', count(*) FILTER (WHERE s.abtest_slice = 'test_a'),
                          'test_b', count(*) FILTER (WHERE s.abtest_slice = 'test_b'),
                          'rest',   count(*) FILTER (WHERE s.abtest_slice = 'rest'))
                   FROM public.email_campaign_sends s WHERE s.campaign_id = p_campaign_id));
  END IF;
  RETURN jsonb_build_object('ok', true, 'started', true, 'people', v_people);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_start(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_start(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_start(uuid, timestamp with time zone) IS
  'Correos: starts a draft now, or a scheduled campaign once scheduled_at <= p_now: one pending send row per person who would be mailed through target_list_ids (view email_mailable_members, each person once), state sending, send_started_at = p_now; all or nothing. A started campaign answers already_started and changes nothing. Refused (ok false) when cancelled, not due, without subject, without lists, or with nobody; a scheduled campaign that has come due without lists or with nobody is also cancelled (cancelled_at = p_now, cancel_reason nobody, cancelled true in the answer), a draft stays a draft. Release 4, A/B on: rows carry abtest_slice/abtest_version (test_a/A, test_b/B: greatest(1, floor(N * abtest_share / 100)) each, by a hash of campaign and contact; rest without version); one person only: refused with ab_too_small, nothing written; the answer adds abtest {test_a, test_b, rest}. Service role only.';


-- =============================================================================
-- Replaced: claim. Without A/B exactly as release 3. For an A/B campaign:
--   * only rows that carry a version are claimable (test rows; rest rows
--     once the winner is decided), so an A/B campaign whose rest waits is
--     not a candidate at all and does not hold back a younger campaign;
--   * a group holds rows of ONE version: the version of the campaign's
--     lowest claimable row (by id), then rows of that version only;
--   * the answer gains "version": "A" | "B" (also on a retry). For a
--     campaign without A/B the answer has no "version" key, as today.
-- The daily limit, the re-check, the 12-hour rule and the retry are release
-- 3's and hold for test and rest rows alike.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_claim(
  p_now timestamp with time zone,
  p_group_size integer,
  p_stale_after interval
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit       integer;
  v_used        integer;
  v_room        integer;
  v_want        integer;
  v_key         text;
  v_campaign    uuid;
  v_lists       uuid[];
  v_abtest      boolean;
  v_version     text;
  v_cand        uuid[];
  v_taken       integer := 0;
  v_closed      integer := 0;
  v_skipped     integer := 0;
  v_n           integer;
  v_any_pending boolean := false;
  v_rows        jsonb;
BEGIN
  IF p_now IS NULL OR p_stale_after IS NULL OR p_stale_after <= interval '0' THEN
    RAISE EXCEPTION 'email_campaign_claim: arguments_required' USING ERRCODE = '22023';
  END IF;
  IF p_group_size IS NULL OR p_group_size < 1 OR p_group_size > 100 THEN
    RAISE EXCEPTION 'email_campaign_claim: group_size_invalid' USING ERRCODE = '22023';
  END IF;

  -- One claim at a time (the daily limit, and a stale group to one run only).
  SELECT st.daily_limit INTO v_limit FROM public.email_settings st WHERE st.id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'email_campaign_claim: settings_missing' USING ERRCODE = 'P0002';
  END IF;

  -- (a1) Stale groups first tried 12 hours or more ago: outcome unknown.
  --      (A stale row without key or first try cannot be handed back: closed too.)
  WITH closed AS (
    UPDATE public.email_campaign_sends s
       SET status = 'failed', unknown_at = p_now
     WHERE s.status = 'sending'
       AND s.claimed_at < p_now - p_stale_after
       AND (s.first_try_at IS NULL OR s.provider_batch_key IS NULL
            OR s.first_try_at <= p_now - interval '12 hours')
    RETURNING s.campaign_id
  )
  SELECT count(*)::integer, coalesce(array_agg(DISTINCT closed.campaign_id), '{}'::uuid[])
    INTO v_n, v_cand
    FROM closed;
  v_closed := v_closed + v_n;
  -- A campaign whose last rows were just closed may be finished.
  PERFORM public.email_campaign_finish(x.id, p_now, false) FROM unnest(v_cand) AS x(id);
  v_cand := NULL;

  -- (a2) The oldest stale group still young enough: handed back as it was.
  LOOP
    SELECT s.provider_batch_key, s.campaign_id INTO v_key, v_campaign
      FROM public.email_campaign_sends s
     WHERE s.status = 'sending'
       AND s.claimed_at < p_now - p_stale_after
     ORDER BY s.first_try_at, s.provider_batch_key
     LIMIT 1;
    EXIT WHEN v_key IS NULL;

    SELECT c.target_list_ids INTO v_lists FROM public.email_campaigns c WHERE c.id = v_campaign;

    -- A person who may no longer be mailed is not handed back (S3); the row
    -- may have gone out with the first try, so its outcome is unknown.
    UPDATE public.email_campaign_sends s
       SET status = 'failed', unknown_at = p_now
     WHERE s.provider_batch_key = v_key
       AND s.status = 'sending'
       AND NOT EXISTS (SELECT 1 FROM public.email_mailable_members mm
                        WHERE mm.contact_id = s.contact_id AND mm.list_id = ANY (v_lists));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_closed := v_closed + v_n;

    UPDATE public.email_campaign_sends s
       SET claimed_at = p_now
     WHERE s.provider_batch_key = v_key
       AND s.status = 'sending';
    GET DIAGNOSTICS v_n = ROW_COUNT;

    IF v_n > 0 THEN
      v_used := public.email_campaign_day_count(p_now);
      SELECT max(s.abtest_version) INTO v_version
        FROM public.email_campaign_sends s WHERE s.provider_batch_key = v_key;
      RETURN jsonb_build_object(
        'outcome', 'group', 'retry', true, 'batch_key', v_key, 'campaign_id', v_campaign,
        'rows', public.email_campaign_group_rows(v_key),
        'skipped', 0, 'closed_unknown', v_closed,
        'daily_limit', v_limit, 'went_today', v_used)
        || CASE WHEN v_version IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('version', v_version) END;
    END IF;
    PERFORM public.email_campaign_finish(v_campaign, p_now, false);
    v_key := NULL;
  END LOOP;

  -- (b) One new group.
  v_used := public.email_campaign_day_count(p_now);
  v_room := v_limit - v_used;

  FOR v_campaign, v_lists, v_abtest IN
    SELECT c.id, c.target_list_ids, c.abtest_on
      FROM public.email_campaigns c
     WHERE c.state = 'sending'
       AND ((NOT c.abtest_on
             AND EXISTS (SELECT 1 FROM public.email_campaign_sends s
                          WHERE s.campaign_id = c.id AND s.status = 'pending'))
         OR (c.abtest_on
             AND EXISTS (SELECT 1 FROM public.email_campaign_sends s
                          WHERE s.campaign_id = c.id AND s.status = 'pending'
                            AND s.abtest_version IS NOT NULL)))
     ORDER BY c.send_started_at, c.id
  LOOP
    v_any_pending := true;
    EXIT WHEN v_room <= 0;
    v_version := NULL;

    LOOP
      v_want := least(p_group_size, v_room) - v_taken;
      EXIT WHEN v_want <= 0;

      IF v_abtest THEN
        -- The group's version: that of the lowest claimable row (chosen
        -- again while nothing is taken, e.g. after every row of one version
        -- was skipped).
        IF v_taken = 0 THEN
          v_version := NULL;
          SELECT s.abtest_version INTO v_version
            FROM public.email_campaign_sends s
           WHERE s.campaign_id = v_campaign
             AND s.status = 'pending'
             AND s.abtest_version IS NOT NULL
           ORDER BY s.id
           LIMIT 1;
          EXIT WHEN v_version IS NULL;
        END IF;
        SELECT array_agg(x.id ORDER BY x.id) INTO v_cand
          FROM (SELECT s.id
                  FROM public.email_campaign_sends s
                 WHERE s.campaign_id = v_campaign
                   AND s.status = 'pending'
                   AND s.abtest_version = v_version
                 ORDER BY s.id
                 LIMIT v_want
                   FOR UPDATE SKIP LOCKED) x;
      ELSE
        SELECT array_agg(x.id ORDER BY x.id) INTO v_cand
          FROM (SELECT s.id
                  FROM public.email_campaign_sends s
                 WHERE s.campaign_id = v_campaign
                   AND s.status = 'pending'
                 ORDER BY s.id
                 LIMIT v_want
                   FOR UPDATE SKIP LOCKED) x;
      END IF;
      EXIT WHEN v_cand IS NULL;

      -- Checked again at the moment of sending (S3).
      UPDATE public.email_campaign_sends s
         SET status = 'skipped',
             skipped_at = p_now,
             skip_reason = coalesce((
               SELECT CASE
                        WHEN c.anonymized_at IS NOT NULL OR c.email IS NULL THEN 'erased'
                        WHEN c.suppressed_at IS NOT NULL
                          OR EXISTS (SELECT 1 FROM public.email_suppression es
                                      WHERE es.email_hash = public.email_address_fingerprint(c.email_normalized))
                          THEN 'blocked'
                        WHEN c.unsubscribed_at IS NOT NULL THEN 'left_all'
                        ELSE 'left_lists'
                      END
                 FROM public.email_contacts c WHERE c.id = s.contact_id), 'erased')
       WHERE s.id = ANY (v_cand)
         AND NOT EXISTS (SELECT 1 FROM public.email_mailable_members mm
                          WHERE mm.contact_id = s.contact_id AND mm.list_id = ANY (v_lists));
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_skipped := v_skipped + v_n;

      -- The rest joins the group at once (and so is no longer pending).
      IF v_key IS NULL THEN
        v_key := 'correos-' || replace(gen_random_uuid()::text, '-', '');
      END IF;
      UPDATE public.email_campaign_sends s
         SET status = 'sending',
             provider_batch_key = v_key,
             claimed_at = p_now,
             first_try_at = p_now
       WHERE s.id = ANY (v_cand)
         AND s.status = 'pending';
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_taken := v_taken + v_n;
    END LOOP;

    EXIT WHEN v_taken > 0;
    -- Everything left of this campaign was skipped: it may be finished.
    PERFORM public.email_campaign_finish(v_campaign, p_now, false);
  END LOOP;

  IF v_taken = 0 THEN
    RETURN jsonb_build_object(
      'outcome', CASE WHEN v_any_pending AND v_room <= 0 THEN 'daily_limit_reached' ELSE 'nothing_pending' END,
      'skipped', v_skipped, 'closed_unknown', v_closed,
      'daily_limit', v_limit, 'went_today', v_used);
  END IF;

  v_rows := public.email_campaign_group_rows(v_key);
  RETURN jsonb_build_object(
    'outcome', 'group', 'retry', false, 'batch_key', v_key, 'campaign_id', v_campaign,
    'rows', v_rows,
    'skipped', v_skipped, 'closed_unknown', v_closed,
    'daily_limit', v_limit, 'went_today', v_used + v_taken)
    || CASE WHEN v_abtest AND v_version IS NOT NULL THEN jsonb_build_object('version', v_version) ELSE '{}'::jsonb END;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_claim(timestamp with time zone, integer, interval)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_claim(timestamp with time zone, integer, interval)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_claim(timestamp with time zone, integer, interval) IS
  'Correos: hands out one group to send. First a stale group (claim older than p_stale_after): closed as unknown when first tried 12 hours or more ago, else handed back unchanged (same rows, same key, retry true; a person no longer mailable is closed as unknown instead). Otherwise a new group of up to p_group_size (1..100) pending rows of the oldest sending campaign that has a claimable row, re-checked (not mailable: skipped with reason), within the daily limit of the Chile day (serialised on the settings row), saved as sending with a fresh random key before returning. Release 4, A/B: rest rows are claimable only once the winner is decided; a group holds one version, named in the answer''s "version" (absent for a campaign without A/B). Nothing due: outcome nothing_pending or daily_limit_reached. Service role only.';


-- =============================================================================
-- New: the automatic decision (the timer calls it on every run)
-- Returns {ok:true, decided:[{campaign_id, winner, how, rest_released}]}
-- (an empty list when nothing was due).
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_abtest_decide(
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id      uuid;
  v_due     timestamp with time zone;
  v_num     jsonb;
  v_sent    bigint;
  v_da      bigint; v_db bigint;
  v_na      bigint; v_nb bigint;
  v_left    bigint; v_right bigint;
  v_winner  text;
  v_how     text;
  v_basis   text;
  v_rest    integer;
  v_out     jsonb := '[]'::jsonb;
BEGIN
  IF p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_abtest_decide: arguments_required' USING ERRCODE = '22023';
  END IF;

  FOR v_id IN
    SELECT c.id FROM public.email_campaigns c
     WHERE c.state = 'sending' AND c.abtest_on AND c.abtest_winner IS NULL
     ORDER BY c.send_started_at, c.id
  LOOP
    -- Locked and read again: another run may be deciding or have decided it,
    -- or "stop the rest" may have stopped it.
    PERFORM 1 FROM public.email_campaigns c
      WHERE c.id = v_id AND c.state = 'sending' AND c.abtest_on AND c.abtest_winner IS NULL
      FOR UPDATE SKIP LOCKED;
    CONTINUE WHEN NOT FOUND;

    v_due := public.email_campaign_abtest_due(v_id);
    CONTINUE WHEN v_due IS NULL OR p_now < v_due;

    v_num  := public.email_campaign_abtest_numbers(v_id);
    v_sent := (v_num->'A'->>'sent')::bigint + (v_num->'B'->>'sent')::bigint;
    v_da   := (v_num->'A'->>'delivered')::bigint;
    v_db   := (v_num->'B'->>'delivered')::bigint;
    v_basis := NULL;

    IF v_sent = 0 OR (v_da = 0 AND v_db = 0) THEN
      v_winner := 'A';
      v_how := 'nothing_to_compare';
    ELSE
      IF (v_num->'A'->>'clicked')::bigint >= 10 OR (v_num->'B'->>'clicked')::bigint >= 10 THEN
        v_basis := 'clicks';
        v_na := (v_num->'A'->>'clicked')::bigint;
        v_nb := (v_num->'B'->>'clicked')::bigint;
      ELSE
        v_basis := 'opens';
        v_na := (v_num->'A'->>'opened')::bigint;
        v_nb := (v_num->'B'->>'opened')::bigint;
      END IF;
      -- share = n / delivered; nothing delivered = share 0. Exact comparison:
      -- nA/dA vs nB/dB as nA*dB vs nB*dA (a side with dX = 0 counts as 0/1).
      v_left  := (CASE WHEN v_da > 0 THEN v_na ELSE 0 END) * (CASE WHEN v_db > 0 THEN v_db ELSE 1 END);
      v_right := (CASE WHEN v_db > 0 THEN v_nb ELSE 0 END) * (CASE WHEN v_da > 0 THEN v_da ELSE 1 END);
      IF v_left = v_right THEN
        v_winner := 'A';
        v_how := 'tie';
      ELSIF v_left > v_right THEN
        v_winner := 'A';
        v_how := v_basis;
      ELSE
        v_winner := 'B';
        v_how := v_basis;
      END IF;
    END IF;

    v_rest := public.email_campaign_abtest_settle(
      v_id, v_winner, v_how, NULL,
      v_num || jsonb_build_object('compared', v_basis), p_now);
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'campaign_id', v_id, 'winner', v_winner, 'how', v_how, 'rest_released', v_rest));
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'decided', v_out);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_abtest_decide(timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_abtest_decide(timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_abtest_decide(timestamp with time zone) IS
  'Correos A/B: the automatic decision, for every A/B campaign in state sending without a winner whose test rows are all final and whose wait (abtest_wait_hours after the last test email sent) has passed at p_now. Over the test rows: 10 clicks or more on a side -> higher clicked/delivered (clicks); else higher opened/delivered (opens); equal -> A (tie); nothing sent or delivered -> A (nothing_to_compare). Stores the decision once, releases the rest rows with the winner''s version, finishes when nothing is left. Two runs at once decide once (row lock, SKIP LOCKED, re-read). Returns {ok, decided:[{campaign_id, winner, how, rest_released}]}. Service role only.';


-- =============================================================================
-- New: the hand pick
-- Returns {ok:true, winner, how:'hand', rest_released, campaign_state} or
-- {ok:false, code}: campaign_not_found, not_abtest, already_decided (with
-- winner and how), not_started, stopped, closed.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_abtest_pick(
  p_campaign_id uuid,
  p_version text,
  p_admin_id uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c    public.email_campaigns%ROWTYPE;
  v_rest integer;
BEGIN
  IF p_campaign_id IS NULL OR p_admin_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_abtest_pick: arguments_required' USING ERRCODE = '22023';
  END IF;
  IF p_version IS NULL OR NOT (p_version = ANY (ARRAY['A'::text, 'B'::text])) THEN
    RAISE EXCEPTION 'email_campaign_abtest_pick: version_invalid' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF NOT v_c.abtest_on THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_abtest');
  END IF;
  IF v_c.abtest_winner IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_decided',
      'winner', v_c.abtest_winner, 'how', v_c.abtest_decided_how);
  END IF;
  IF v_c.state = 'stopped' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'stopped');
  END IF;
  IF v_c.send_started_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_started', 'state', v_c.state);
  END IF;
  IF v_c.state <> 'sending' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'closed', 'state', v_c.state);
  END IF;

  v_rest := public.email_campaign_abtest_settle(
    p_campaign_id, p_version, 'hand', p_admin_id,
    public.email_campaign_abtest_numbers(p_campaign_id) || jsonb_build_object('compared', NULL::text), p_now);
  RETURN jsonb_build_object('ok', true, 'winner', p_version, 'how', 'hand', 'rest_released', v_rest,
    'campaign_state', (SELECT c.state FROM public.email_campaigns c WHERE c.id = p_campaign_id));
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_abtest_pick(uuid, text, uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_abtest_pick(uuid, text, uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_abtest_pick(uuid, text, uuid, timestamp with time zone) IS
  'Correos A/B: an admin picks the winner (A or B) by hand on a started A/B campaign in state sending without a decision, also while test emails are still going out. Stores hand, who (p_admin_id) and when, with the numbers at that moment; the rest rows get that version and are claimable at once. Refused (ok false, nothing changed): campaign_not_found, not_abtest, already_decided, stopped, not_started, closed. Service role only.';


-- =============================================================================
-- Replaced: the report. Every key of release 3 unchanged (the whole
-- campaign). An A/B campaign gains one key, "abtest" (absent otherwise):
--   {share, wait_hours, phase ('testing' | 'waiting' | 'decided' | null),
--    decision_due_at, winner, decided_how, decided_at, decided_by,
--    numbers, slices: {test_a: counts, test_b: counts, rest: counts}}
-- phase: decided once a winner exists; null before the start and for a
-- campaign stopped (or closed) without a decision (none will be taken);
-- otherwise testing while a test row is pending or sending, then waiting.
-- decision_due_at: only while waiting (else null).
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_report(
  p_campaign_id uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c      public.email_campaigns%ROWTYPE;
  v_limit  integer;
  v_counts jsonb;
  v_out    jsonb;
  v_phase  text;
  v_due    timestamp with time zone;
BEGIN
  IF p_campaign_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_report: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  SELECT st.daily_limit INTO v_limit FROM public.email_settings st WHERE st.id;

  SELECT jsonb_build_object(
           'people',            count(*),
           'sent',              count(*) FILTER (WHERE s.state = 'sent'),
           'delivered',         count(*) FILTER (WHERE s.delivered_at IS NOT NULL),
           'opened',            count(*) FILTER (WHERE s.opened_at IS NOT NULL),
           'clicked',           count(*) FILTER (WHERE s.clicked_at IS NOT NULL),
           'bounced',           count(*) FILTER (WHERE s.bounced_at IS NOT NULL),
           'bounced_permanent', count(*) FILTER (WHERE s.bounce_permanent IS TRUE),
           'complained',        count(*) FILTER (WHERE s.complained_at IS NOT NULL),
           'unsubscribed',      count(*) FILTER (WHERE s.unsubscribed_at IS NOT NULL),
           'skipped',           count(*) FILTER (WHERE s.state = 'skipped'),
           'skipped_by_reason', jsonb_build_object(
              'erased',     count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'erased'),
              'blocked',    count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'blocked'),
              'left_all',   count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'left_all'),
              'left_lists', count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'left_lists'),
              'policy',     count(*) FILTER (WHERE s.state = 'skipped' AND s.skip_reason = 'policy')),
           'failed',            count(*) FILTER (WHERE s.state = 'failed'),
           'unknown',           count(*) FILTER (WHERE s.state = 'unknown'),
           'cancelled',         count(*) FILTER (WHERE s.state = 'cancelled'),
           'waiting',           count(*) FILTER (WHERE s.state = 'pending'),
           'in_flight',         count(*) FILTER (WHERE s.state = 'sending'),
           'went_today_campaign', count(*) FILTER (
              WHERE s.status <> 'skipped'
                AND s.first_try_at >= (((p_now AT TIME ZONE 'America/Santiago')::date)::timestamp
                                       AT TIME ZONE 'America/Santiago')
                AND s.first_try_at <  ((((p_now AT TIME ZONE 'America/Santiago')::date + 1))::timestamp
                                       AT TIME ZONE 'America/Santiago'))
         )
    INTO v_counts
    FROM public.email_campaign_sends s
   WHERE s.campaign_id = p_campaign_id;

  v_out := jsonb_build_object(
    'ok', true,
    'campaign_id', v_c.id,
    'state', v_c.state,
    'target_list_ids', to_jsonb(v_c.target_list_ids),
    'scheduled_at', v_c.scheduled_at,
    'send_started_at', v_c.send_started_at,
    'stopped_at', v_c.stopped_at,
    'cancelled_at', v_c.cancelled_at,
    'cancel_reason', v_c.cancel_reason,
    'completed_at', v_c.completed_at,
    'counts', v_counts,
    'went_today', public.email_campaign_day_count(p_now),
    'daily_limit', v_limit);

  IF NOT v_c.abtest_on THEN
    RETURN v_out;
  END IF;

  v_due := NULL;
  IF v_c.abtest_winner IS NOT NULL THEN
    v_phase := 'decided';
  ELSIF v_c.send_started_at IS NULL OR v_c.state <> 'sending' THEN
    v_phase := NULL;
  ELSIF EXISTS (SELECT 1 FROM public.email_campaign_sends s
                 WHERE s.campaign_id = p_campaign_id
                   AND s.abtest_slice = ANY (ARRAY['test_a'::text, 'test_b'::text])
                   AND s.status = ANY (ARRAY['pending'::text, 'sending'::text])) THEN
    v_phase := 'testing';
  ELSE
    v_phase := 'waiting';
    v_due := public.email_campaign_abtest_due(p_campaign_id);
  END IF;

  RETURN v_out || jsonb_build_object('abtest', jsonb_build_object(
    'share', v_c.abtest_share,
    'wait_hours', v_c.abtest_wait_hours,
    'phase', v_phase,
    'decision_due_at', v_due,
    'winner', v_c.abtest_winner,
    'decided_how', v_c.abtest_decided_how,
    'decided_at', v_c.abtest_decided_at,
    'decided_by', v_c.abtest_decided_by,
    'numbers', v_c.abtest_numbers,
    'slices', jsonb_build_object(
      'test_a', public.email_campaign_abtest_counts(p_campaign_id, 'test_a', p_now),
      'test_b', public.email_campaign_abtest_counts(p_campaign_id, 'test_b', p_now),
      'rest',   public.email_campaign_abtest_counts(p_campaign_id, 'rest', p_now))));
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_report(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_report(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_report(uuid, timestamp with time zone) IS
  'Correos: the report and progress of one campaign, every number a count over its send rows (people, sent, delivered, opened, clicked, bounced, bounced_permanent, complained, unsubscribed, skipped and skipped_by_reason, failed, unknown, cancelled, waiting, in_flight, went_today_campaign), plus went_today (all campaigns, Chile day of p_now) and daily_limit; with the campaign''s state, stamps and cancel_reason (by_admin, nobody, or null). Release 4: an A/B campaign adds "abtest" {share, wait_hours, phase, decision_due_at, winner, decided_how, decided_at, decided_by, numbers, slices {test_a, test_b, rest} with the same counts}; absent for a campaign without A/B. Service role only.';
