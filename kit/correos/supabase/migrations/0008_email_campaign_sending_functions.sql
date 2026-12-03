-- =============================================================================
-- Correos kit migration 0008. Derived statement for statement from the
-- upstream migration 20261125200100_email_campaign_sending_functions.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261125200100_email_campaign_sending_functions.sql — Correos release 3, part 1
--
-- The database side of writing, sending and reporting a campaign. The engine
-- (TypeScript, release 3 part 2) calls these and nothing else writes a
-- campaign's send rows. Columns and the view they use: 20261125200000.
--
-- Callable by service_role (EXECUTE for service_role only):
--   email_campaign_audience_count(list ids, now)            -> integer
--   email_campaign_schedule(campaign, at, now)               -> jsonb
--   email_campaign_cancel(campaign, now)                     -> jsonb
--   email_campaign_start(campaign, now)                      -> jsonb
--   email_campaign_claim(now, group size, stale after)       -> jsonb
--   email_campaign_note(batch key, outcome, rows, error, now) -> jsonb
--   email_campaign_stop(campaign, now)                       -> jsonb
--   email_campaign_complete_if_done(campaign, now)           -> jsonb
--   email_campaign_webhook_event(svix id, type, resend id, occurred at,
--                                detail, permanent, now)     -> jsonb
--   email_campaign_note_unsubscribe(send, token, now)        -> jsonb
--   email_campaign_report(campaign, now)                     -> jsonb
--   email_settings_set_daily_limit(limit, now)               -> jsonb
-- Internal (EXECUTE for nobody; called only from the functions above):
--   email_campaign_day_count(now), email_campaign_group_rows(key),
--   email_campaign_finish(campaign, now, wait), email_campaign_apply_event(
--   svix id, send, now), email_campaign_block_contact(contact, reason, now).
--
-- THE CLOCK. Every function takes the time as p_now; none reads now() for a
-- rule, so tests set the clock. (count and the daily-limit setter take p_now
-- for uniformity; no rule of theirs depends on it.)
--
-- THE DAY. The daily limit counts rows whose group's first try lies in the
-- Chile day of p_now: from local midnight of p_now's date in
-- America/Santiago to local midnight of the next date, both computed by
-- PostgreSQL's time-zone rules, so a summer-time change (Chile changes at
-- local midnight) gives a 23- or 25-hour day and never a gap or an overlap.
-- Skipped and cancelled rows do not count; sent, failed, unknown and in-flight
-- rows do.
--
-- SERIALISATION.
--   * email_campaign_claim locks the one email_settings row first (FOR
--     UPDATE), so two runs claim one after the other: the daily limit holds
--     and a stale group is handed to one run only. Pending rows are also
--     locked FOR UPDATE SKIP LOCKED, so a claim never waits for (and never
--     takes) rows another writer such as "stop the rest" is closing.
--   * start, schedule, cancel and stop lock the campaign row.
--   * email_campaign_webhook_event and email_campaign_note (accepted) take a
--     transaction advisory lock per Resend email id (sorted), so an event that
--     arrives while its id is being saved is either seen by the note (and
--     applied there) or sees the saved id (and applies itself): never lost.
--   * A repeated svix id is refused by the primary key of
--     email_webhook_events (ON CONFLICT DO NOTHING waits for a concurrent
--     insert of the same id and then does nothing): one call applies, the
--     other is a repeat.
--   These rely on READ COMMITTED (the PostgREST default): each statement after
--   a lock sees what the previous holder committed.
--
-- NO ROW STAYS CLAIMED FOR EVER. A `sending` row ends as sent, failed,
-- unknown or skipped (policy): by a note, or by a later claim (its group is
-- handed back while younger than 12 hours, then closed as unknown).
--
-- Nothing here deletes a row. No parameter has a default. Errors in the
-- arguments raise SQLSTATE 22023 with the message '<function>: <code>';
-- ordinary refusals are returned as { "ok": false, "code": "<code>" } and
-- change nothing, with one exception: email_campaign_start on a scheduled
-- campaign that has come due with nobody to mail or no list left cancels it
-- (cancelled = true in the answer, cancel_reason nobody). Addresses never enter a log, an error or a stored detail.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Internal: rows that count against the daily limit in the Chile day of p_now
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_day_count(p_now timestamp with time zone)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::integer
    FROM public.email_campaign_sends s
   WHERE s.first_try_at >= (((p_now AT TIME ZONE 'America/Santiago')::date)::timestamp
                            AT TIME ZONE 'America/Santiago')
     AND s.first_try_at <  ((((p_now AT TIME ZONE 'America/Santiago')::date + 1))::timestamp
                            AT TIME ZONE 'America/Santiago')
     AND s.status <> 'skipped'::text;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_day_count(timestamp with time zone)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_day_count(timestamp with time zone) IS
  'Internal (Correos): how many campaign rows count against the daily limit in the Chile (America/Santiago) day of p_now: rows whose first try lies in that day, not skipped or cancelled. Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: the rows of a group still in flight, as the engine needs them
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_group_rows(p_batch_key text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'send_id', s.id,
           'contact_id', s.contact_id,
           'address', c.email,
           'unsubscribe_token', c.unsubscribe_token
         ) ORDER BY s.id), '[]'::jsonb)
    FROM public.email_campaign_sends s
    JOIN public.email_contacts c ON c.id = s.contact_id
   WHERE s.provider_batch_key = p_batch_key
     AND s.status = 'sending'::text;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_group_rows(text)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_group_rows(text) IS
  'Internal (Correos): the in-flight rows of one group (send_id, contact_id, address, unsubscribe_token, by send id), joined from the contact: nothing personal is copied into the send row. Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: a campaign with nothing left to send is finished
--   sending, no pending and no sending row -> sent, or sent_with_errors when a
--                                             row is failed or unknown;
--                                             completed_at = p_now
--   stopped, no sending row                -> completed_at = p_now (stays
--                                             stopped)
-- p_wait false: a campaign row locked by someone else is left for later.
-- -----------------------------------------------------------------------------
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
  v_state text;
  v_done  timestamp with time zone;
BEGIN
  IF p_wait THEN
    SELECT c.state, c.completed_at INTO v_state, v_done
      FROM public.email_campaigns c WHERE c.id = p_campaign_id FOR UPDATE;
  ELSE
    SELECT c.state, c.completed_at INTO v_state, v_done
      FROM public.email_campaigns c WHERE c.id = p_campaign_id FOR UPDATE SKIP LOCKED;
  END IF;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_state = 'sending' THEN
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
  'Internal (Correos): finishes a campaign with nothing left: sending with no pending/sending row becomes sent (or sent_with_errors when a row is failed or unknown), completed_at = p_now; stopped with no sending row gets completed_at. Returns the state. Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: block a contact's address the way release 1 blocks (fingerprint in
-- email_suppression with the reason; the contact's suppression stamp). Nothing
-- is lifted: an existing block keeps its reason, an existing stamp its time.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_block_contact(
  p_contact_id uuid,
  p_reason text,
  p_now timestamp with time zone
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_norm text;
BEGIN
  SELECT c.email_normalized INTO v_norm FROM public.email_contacts c WHERE c.id = p_contact_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_norm IS NOT NULL THEN
    INSERT INTO public.email_suppression (email_hash, reason, created_at)
    VALUES (public.email_address_fingerprint(v_norm), p_reason, p_now)
    ON CONFLICT (email_hash) DO NOTHING;
  END IF;
  UPDATE public.email_contacts
     SET suppressed_at = coalesce(suppressed_at, p_now),
         suppression_reason = coalesce(suppression_reason, p_reason)
   WHERE id = p_contact_id
     AND suppressed_at IS NULL;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_block_contact(uuid, text, timestamp with time zone)
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_campaign_block_contact(uuid, text, timestamp with time zone) IS
  'Internal (Correos): blocks a contact''s address: fingerprint into email_suppression with the reason (bounce or complaint; an existing block is kept as it is) and the contact''s suppressed_at / suppression_reason stamped when not set. Lifts nothing, deletes nothing. Executable by no role.';


-- -----------------------------------------------------------------------------
-- Internal: apply one stored event to one send row (once)
--   delivered -> delivered_at; opened -> opened_at; clicked -> clicked_at;
--   bounced   -> bounced_at, bounce_permanent; a permanent bounce (or one whose
--                permanence was not given) blocks the address (reason bounce);
--   complained -> complained_at and blocks (reason complaint).
-- Every stamp keeps the earliest time. Returns whether the address was blocked.
-- -----------------------------------------------------------------------------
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
    UPDATE public.email_campaign_sends
       SET clicked_at = CASE WHEN clicked_at IS NULL OR v_at < clicked_at THEN v_at ELSE clicked_at END
     WHERE id = p_send_id;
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
  'Internal (Correos): applies one stored webhook event to one send row, once (stamps keep the earliest time; a permanent or unspecified bounce and a complaint block the address), and marks the event applied. Executable by no role.';


-- =============================================================================
-- 1. How many people would be mailed now (W4)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_audience_count(
  p_list_ids uuid[],
  p_now timestamp with time zone
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT count(DISTINCT mm.contact_id)::integer
    FROM public.email_mailable_members mm
   WHERE mm.list_id = ANY (coalesce(p_list_ids, '{}'::uuid[]));
$$;

REVOKE ALL ON FUNCTION public.email_campaign_audience_count(uuid[], timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_audience_count(uuid[], timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_audience_count(uuid[], timestamp with time zone) IS
  'Correos: how many people would be mailed now through any of these lists, each person once (the view email_mailable_members, the same rule email_campaign_start uses). No list or unknown lists: 0. Service role only.';


-- =============================================================================
-- 2. Schedule a draft
-- Returns {ok:true, state:'scheduled', scheduled_at, people} or
-- {ok:false, code}: campaign_not_found, not_draft, time_not_in_future,
-- no_subject, no_lists, nobody.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_schedule(
  p_campaign_id uuid,
  p_at timestamp with time zone,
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
BEGIN
  IF p_campaign_id IS NULL OR p_at IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_schedule: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.state <> 'draft' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_draft', 'state', v_c.state);
  END IF;
  IF p_at <= p_now THEN
    RETURN jsonb_build_object('ok', false, 'code', 'time_not_in_future');
  END IF;
  IF btrim(coalesce(v_c.subject, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_subject');
  END IF;
  IF cardinality(v_c.target_list_ids) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'no_lists');
  END IF;
  v_people := public.email_campaign_audience_count(v_c.target_list_ids, p_now);
  IF v_people = 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'nobody');
  END IF;

  UPDATE public.email_campaigns SET scheduled_at = p_at WHERE id = p_campaign_id;
  RETURN jsonb_build_object('ok', true, 'state', 'scheduled', 'scheduled_at', p_at, 'people', v_people);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_schedule(uuid, timestamp with time zone, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_schedule(uuid, timestamp with time zone, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_schedule(uuid, timestamp with time zone, timestamp with time zone) IS
  'Correos: marks a draft as scheduled for p_at (state scheduled). Refused (ok false, nothing changed) unless the campaign is a draft, p_at is after p_now, the subject is not blank, lists are chosen and somebody would be mailed. Who gets it is fixed later, when it starts. Service role only.';


-- =============================================================================
-- 3. Cancel a scheduled campaign that has not started
-- Sets cancelled_at = p_now and cancel_reason = 'by_admin'.
-- Returns {ok:true, state:'cancelled', already:bool} or {ok:false, code}:
-- campaign_not_found, not_scheduled. A campaign cancelled earlier (by the
-- admin or by email_campaign_start) answers already = true; its reason stays.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_cancel(
  p_campaign_id uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c public.email_campaigns%ROWTYPE;
BEGIN
  IF p_campaign_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_cancel: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.state = 'cancelled' THEN
    RETURN jsonb_build_object('ok', true, 'state', 'cancelled', 'already', true);
  END IF;
  IF v_c.state <> 'scheduled' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_scheduled', 'state', v_c.state);
  END IF;
  UPDATE public.email_campaigns SET cancelled_at = p_now, cancel_reason = 'by_admin' WHERE id = p_campaign_id;
  RETURN jsonb_build_object('ok', true, 'state', 'cancelled', 'already', false);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_cancel(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_cancel(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_cancel(uuid, timestamp with time zone) IS
  'Correos: cancels a scheduled campaign that has not started (cancelled_at = p_now, cancel_reason by_admin; final, it never sends). A second call, or a call on a campaign cancelled by email_campaign_start, answers already = true and changes nothing. Anything but scheduled is refused. Service role only.';


-- =============================================================================
-- 4. Start: fix who gets it
-- A draft starts at once; a scheduled campaign only when scheduled_at <= p_now.
-- One pending row per person (the view email_mailable_members over
-- target_list_ids, each person once); state sending; send_started_at = p_now.
-- All or nothing.
-- Returns {ok:true, started:true, people} | {ok:true, started:false,
-- already_started:true, state, people} | {ok:false, code}: campaign_not_found,
-- not_startable (cancelled), not_due, no_subject, no_lists, nobody.
-- A DUE SCHEDULED CAMPAIGN WITH NOBODY DOES NOT WAIT: when the campaign is
-- scheduled, scheduled_at <= p_now, and it has no list left or nobody would
-- be mailed, it is cancelled (cancelled_at = p_now, cancel_reason 'nobody';
-- final) and the answer is {ok:false, code:'no_lists'|'nobody',
-- cancelled:true}; no send row is made. Otherwise a person joining a list
-- later would start it at a time nobody chose. A later call answers
-- not_startable (state cancelled), as for any cancelled campaign. A draft
-- ("send now") with no list or nobody is only refused and stays a draft.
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
  IF v_c.state NOT IN ('draft', 'scheduled') THEN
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

  INSERT INTO public.email_campaign_sends (campaign_id, contact_id, status, created_at)
  SELECT p_campaign_id, a.contact_id, 'pending', p_now
    FROM (SELECT DISTINCT mm.contact_id
            FROM public.email_mailable_members mm
           WHERE mm.list_id = ANY (v_c.target_list_ids)) a
  ON CONFLICT (campaign_id, contact_id) DO NOTHING;
  GET DIAGNOSTICS v_people = ROW_COUNT;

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
  RETURN jsonb_build_object('ok', true, 'started', true, 'people', v_people);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_start(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_start(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_start(uuid, timestamp with time zone) IS
  'Correos: starts a draft now, or a scheduled campaign once scheduled_at <= p_now: one pending send row per person who would be mailed through target_list_ids (view email_mailable_members, each person once), state sending, send_started_at = p_now; all or nothing. A started campaign answers already_started and changes nothing. Refused (ok false) when cancelled, not due, without subject, without lists, or with nobody; a scheduled campaign that has come due without lists or with nobody is also cancelled (cancelled_at = p_now, cancel_reason nobody, cancelled true in the answer), a draft stays a draft. Service role only.';


-- =============================================================================
-- 5. Claim one group (each timer run)
-- (a) Stale groups (rows still sending, claim older than p_stale_after):
--     first try 12 hours or more before p_now -> rows closed as unknown;
--     otherwise the SAME group is handed back (same rows, same key) with
--     claimed_at = p_now, retry = true. A row of that group whose person may
--     no longer be mailed (scenario S3) is not handed back: it is closed as
--     unknown (it may have been sent by the first try), never regrouped.
-- (b) Otherwise ONE new group of one campaign: campaigns in state sending,
--     oldest send_started_at first; up to least(p_group_size, room under the
--     daily limit) pending rows, locked FOR UPDATE SKIP LOCKED; each checked
--     again (S3): not mailable any more -> skipped with its reason (erased,
--     blocked, left_all, left_lists), not counted. The group gets a fresh
--     random key; status sending, claimed_at and first_try_at = p_now are
--     saved before the function returns.
-- Returns {outcome:'group', retry, batch_key, campaign_id, rows:[{send_id,
-- contact_id, address, unsubscribe_token}], skipped, closed_unknown,
-- daily_limit, went_today} or {outcome:'nothing_pending' |
-- 'daily_limit_reached', skipped, closed_unknown, daily_limit, went_today}.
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
      RETURN jsonb_build_object(
        'outcome', 'group', 'retry', true, 'batch_key', v_key, 'campaign_id', v_campaign,
        'rows', public.email_campaign_group_rows(v_key),
        'skipped', 0, 'closed_unknown', v_closed,
        'daily_limit', v_limit, 'went_today', v_used);
    END IF;
    PERFORM public.email_campaign_finish(v_campaign, p_now, false);
    v_key := NULL;
  END LOOP;

  -- (b) One new group.
  v_used := public.email_campaign_day_count(p_now);
  v_room := v_limit - v_used;

  FOR v_campaign, v_lists IN
    SELECT c.id, c.target_list_ids
      FROM public.email_campaigns c
     WHERE c.state = 'sending'
       AND EXISTS (SELECT 1 FROM public.email_campaign_sends s
                    WHERE s.campaign_id = c.id AND s.status = 'pending')
     ORDER BY c.send_started_at, c.id
  LOOP
    v_any_pending := true;
    EXIT WHEN v_room <= 0;

    LOOP
      v_want := least(p_group_size, v_room) - v_taken;
      EXIT WHEN v_want <= 0;

      SELECT array_agg(x.id ORDER BY x.id) INTO v_cand
        FROM (SELECT s.id
                FROM public.email_campaign_sends s
               WHERE s.campaign_id = v_campaign
                 AND s.status = 'pending'
               ORDER BY s.id
               LIMIT v_want
                 FOR UPDATE SKIP LOCKED) x;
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
    'daily_limit', v_limit, 'went_today', v_used + v_taken);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_claim(timestamp with time zone, integer, interval)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_claim(timestamp with time zone, integer, interval)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_claim(timestamp with time zone, integer, interval) IS
  'Correos: hands out one group to send. First a stale group (claim older than p_stale_after): closed as unknown when first tried 12 hours or more ago, else handed back unchanged (same rows, same key, retry true; a person no longer mailable is closed as unknown instead). Otherwise a new group of up to p_group_size (1..100) pending rows of the oldest sending campaign, re-checked (not mailable: skipped with reason), within the daily limit of the Chile day (serialised on the settings row), saved as sending with a fresh random key before returning. Nothing due: outcome nothing_pending or daily_limit_reached. Service role only.';


-- =============================================================================
-- 6. Note the outcome of a group, by its key
--   p_outcome 'accepted': p_rows = [{"send_id": uuid, "resend_email_id": text}]
--       each listed in-flight row of the group -> sent, resend_email_id,
--       sent_at = p_now; kept early events for those ids applied here.
--   p_outcome 'refused': Resend definitely refused the group. Every in-flight
--       row -> failed, error = p_error with anything address-like removed,
--       at most 200 characters (p_rows ignored).
--   p_outcome 'policy': p_rows = [{"send_id": uuid}] the host's outbound
--       policy refused (before the call) -> skipped, reason policy; not
--       counted against the limit.
--   p_outcome 'unknown': the sender cannot tell what happened (for example a
--       conflict on the idempotency key). Every in-flight row -> unknown.
-- Only rows of THIS group still in flight change; noting again changes
-- nothing. Afterwards the campaign is finished when nothing is left.
-- Returns {ok:true, outcome, changed, unchanged, events_applied, campaign_state}
-- or {ok:false, code:'group_not_found'}.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_note(
  p_batch_key text,
  p_outcome text,
  p_rows jsonb,
  p_error text,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_campaign uuid;
  v_changed  integer := 0;
  v_listed   integer := 0;
  v_events   integer := 0;
  v_id       text;
  v_ev       record;
  v_error    text;
  v_state    text;
BEGIN
  IF p_batch_key IS NULL OR btrim(p_batch_key) = '' OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_note: arguments_required' USING ERRCODE = '22023';
  END IF;
  IF p_outcome IS NULL OR NOT (p_outcome = ANY (ARRAY['accepted', 'refused', 'policy', 'unknown'])) THEN
    RAISE EXCEPTION 'email_campaign_note: outcome_invalid' USING ERRCODE = '22023';
  END IF;
  IF p_outcome = ANY (ARRAY['accepted', 'policy']) THEN
    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_rows) r(val)
          WHERE jsonb_typeof(r.val) <> 'object'
             OR coalesce(r.val->>'send_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             OR (p_outcome = 'accepted' AND btrim(coalesce(r.val->>'resend_email_id', '')) = '')) THEN
      RAISE EXCEPTION 'email_campaign_note: rows_invalid' USING ERRCODE = '22023';
    END IF;
    v_listed := jsonb_array_length(p_rows);
  END IF;

  SELECT s.campaign_id INTO v_campaign
    FROM public.email_campaign_sends s WHERE s.provider_batch_key = p_batch_key LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'group_not_found');
  END IF;

  IF p_outcome = 'accepted' THEN
    -- Serialise with webhook events for these ids (sorted: no deadlock).
    FOR v_id IN
      SELECT DISTINCT btrim(r.val->>'resend_email_id') AS id
        FROM jsonb_array_elements(p_rows) r(val) ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('email_campaign_event:' || v_id, 0));
    END LOOP;

    UPDATE public.email_campaign_sends s
       SET status = 'sent',
           resend_email_id = r.resend_email_id,
           sent_at = p_now
      FROM (SELECT (val->>'send_id')::uuid AS send_id, btrim(val->>'resend_email_id') AS resend_email_id
              FROM jsonb_array_elements(p_rows) val) r
     WHERE s.id = r.send_id
       AND s.provider_batch_key = p_batch_key
       AND s.status = 'sending';
    GET DIAGNOSTICS v_changed = ROW_COUNT;

    -- Early events for the ids just saved.
    FOR v_ev IN
      SELECT e.svix_id, s.id AS send_id
        FROM public.email_webhook_events e
        JOIN public.email_campaign_sends s ON s.resend_email_id = e.resend_email_id
       WHERE e.applied_at IS NULL
         AND s.provider_batch_key = p_batch_key
         AND s.status = 'sent'
       ORDER BY e.occurred_at NULLS LAST, e.svix_id
    LOOP
      PERFORM public.email_campaign_apply_event(v_ev.svix_id, v_ev.send_id, p_now);
      v_events := v_events + 1;
    END LOOP;

  ELSIF p_outcome = 'refused' THEN
    v_error := left(regexp_replace(coalesce(nullif(btrim(p_error), ''), 'refused'),
                                   '[^[:space:]<>()",;:]+@[^[:space:]<>()",;:]+', '[address]', 'g'), 200);
    UPDATE public.email_campaign_sends s
       SET status = 'failed', error = v_error
     WHERE s.provider_batch_key = p_batch_key
       AND s.status = 'sending';
    GET DIAGNOSTICS v_changed = ROW_COUNT;

  ELSIF p_outcome = 'policy' THEN
    UPDATE public.email_campaign_sends s
       SET status = 'skipped', skip_reason = 'policy', skipped_at = p_now
     WHERE s.provider_batch_key = p_batch_key
       AND s.status = 'sending'
       AND s.id IN (SELECT (val->>'send_id')::uuid FROM jsonb_array_elements(p_rows) val);
    GET DIAGNOSTICS v_changed = ROW_COUNT;

  ELSE -- unknown
    UPDATE public.email_campaign_sends s
       SET status = 'failed', unknown_at = p_now
     WHERE s.provider_batch_key = p_batch_key
       AND s.status = 'sending';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
  END IF;

  v_state := public.email_campaign_finish(v_campaign, p_now, false);
  IF v_state IS NULL THEN
    SELECT c.state INTO v_state FROM public.email_campaigns c WHERE c.id = v_campaign;
  END IF;

  RETURN jsonb_build_object(
    'ok', true, 'outcome', p_outcome, 'campaign_id', v_campaign,
    'changed', v_changed,
    'unchanged', CASE WHEN p_outcome = ANY (ARRAY['accepted', 'policy']) THEN v_listed - v_changed END,
    'events_applied', v_events,
    'still_in_flight', (SELECT count(*)::integer FROM public.email_campaign_sends s
                         WHERE s.provider_batch_key = p_batch_key AND s.status = 'sending'),
    'campaign_state', v_state);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_note(text, text, jsonb, text, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_note(text, text, jsonb, text, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_note(text, text, jsonb, text, timestamp with time zone) IS
  'Correos: notes the outcome of a group by its key. accepted: rows [{send_id, resend_email_id}] become sent with their id (kept early events for those ids applied in the same transaction); refused: every in-flight row failed with a short error with addresses removed; policy: rows [{send_id}] skipped, reason policy (given back before the call; not counted); unknown: every in-flight row unknown. Only in-flight rows of that group change, so noting twice changes nothing. Then finishes the campaign when nothing is left. Service role only.';


-- =============================================================================
-- 7. Stop the rest (final)
-- Returns {ok:true, state:'stopped', cancelled, in_flight, already} or
-- {ok:false, code}: campaign_not_found, not_sending.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_stop(
  p_campaign_id uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c         public.email_campaigns%ROWTYPE;
  v_cancelled integer;
BEGIN
  IF p_campaign_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_stop: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.state = 'stopped' THEN
    RETURN jsonb_build_object('ok', true, 'state', 'stopped', 'already', true, 'cancelled', 0,
      'in_flight', (SELECT count(*)::integer FROM public.email_campaign_sends s
                     WHERE s.campaign_id = p_campaign_id AND s.status = 'sending'));
  END IF;
  IF v_c.state <> 'sending' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_sending', 'state', v_c.state);
  END IF;

  UPDATE public.email_campaigns SET stopped_at = p_now WHERE id = p_campaign_id;

  -- Every row not yet handed out is closed; groups already claimed keep their fate.
  UPDATE public.email_campaign_sends s
     SET status = 'skipped', cancelled_at = p_now
   WHERE s.campaign_id = p_campaign_id
     AND s.status = 'pending';
  GET DIAGNOSTICS v_cancelled = ROW_COUNT;

  PERFORM public.email_campaign_finish(p_campaign_id, p_now, true);

  RETURN jsonb_build_object('ok', true, 'state', 'stopped', 'already', false, 'cancelled', v_cancelled,
    'in_flight', (SELECT count(*)::integer FROM public.email_campaign_sends s
                   WHERE s.campaign_id = p_campaign_id AND s.status = 'sending'));
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_stop(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_stop(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_stop(uuid, timestamp with time zone) IS
  'Correos: "stop the rest". A sending campaign becomes stopped (stopped_at = p_now; final) and every pending row cancelled; rows of a group already claimed keep their group''s fate. A second call answers already = true. Service role only.';


-- =============================================================================
-- 8. Complete if done
-- Returns {ok:true, state} or {ok:false, code:'campaign_not_found'}.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_complete_if_done(
  p_campaign_id uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_state text;
BEGIN
  IF p_campaign_id IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_complete_if_done: arguments_required' USING ERRCODE = '22023';
  END IF;
  v_state := public.email_campaign_finish(p_campaign_id, p_now, true);
  IF v_state IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'state', v_state);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_complete_if_done(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_complete_if_done(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_complete_if_done(uuid, timestamp with time zone) IS
  'Correos: a sending campaign with no pending and no sending row becomes sent, or sent_with_errors when a row is failed or unknown (completed_at = p_now); a stopped one gets completed_at once nothing is in flight. Returns the state. Service role only.';


-- =============================================================================
-- 9. A webhook event for campaign mail
-- p_type: delivered | opened | clicked | bounced | complained (stored as
-- 'email.<type>'). p_detail: a small object WITHOUT any address; an object
-- holding '@' anywhere is not stored (replaced by {"dropped": true}).
-- p_permanent: for a bounce, whether Resend called it permanent (NULL: treated
-- as permanent, the stricter reading).
-- Stored by svix id and applied together. A repeated svix id changes nothing.
-- No send row with that Resend id yet: kept (applied_at NULL) and applied by
-- email_campaign_note when the id is saved.
-- Returns {ok:true, outcome:'applied'|'kept'|'repeat', send_id, blocked}.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_webhook_event(
  p_svix_id text,
  p_type text,
  p_resend_email_id text,
  p_occurred_at timestamp with time zone,
  p_detail jsonb,
  p_permanent boolean,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_resend  text := btrim(p_resend_email_id);
  v_detail  jsonb;
  v_n       integer;
  v_send    uuid;
  v_blocked boolean;
BEGIN
  IF p_svix_id IS NULL OR btrim(p_svix_id) = '' OR v_resend IS NULL OR v_resend = '' OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_webhook_event: arguments_required' USING ERRCODE = '22023';
  END IF;
  IF p_type IS NULL OR NOT (p_type = ANY (ARRAY['delivered', 'opened', 'clicked', 'bounced', 'complained'])) THEN
    RAISE EXCEPTION 'email_campaign_webhook_event: type_invalid' USING ERRCODE = '22023';
  END IF;

  v_detail := CASE
    WHEN p_detail IS NULL OR jsonb_typeof(p_detail) <> 'object' THEN '{}'::jsonb
    WHEN position('@' IN p_detail::text) > 0 THEN '{"dropped": true}'::jsonb
    ELSE p_detail
  END;

  -- Serialise with the note that saves this Resend id.
  PERFORM pg_advisory_xact_lock(hashtextextended('email_campaign_event:' || v_resend, 0));

  INSERT INTO public.email_webhook_events
    (svix_id, event_type, resend_email_id, occurred_at, received_at, detail, bounce_permanent)
  VALUES
    (p_svix_id, 'email.' || p_type, v_resend, p_occurred_at, p_now, v_detail,
     CASE WHEN p_type = 'bounced' THEN p_permanent END)
  ON CONFLICT (svix_id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    RETURN jsonb_build_object('ok', true, 'outcome', 'repeat');
  END IF;

  SELECT s.id INTO v_send FROM public.email_campaign_sends s WHERE s.resend_email_id = v_resend;
  IF v_send IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'outcome', 'kept');
  END IF;

  v_blocked := public.email_campaign_apply_event(p_svix_id, v_send, p_now);
  RETURN jsonb_build_object('ok', true, 'outcome', 'applied', 'send_id', v_send, 'blocked', v_blocked);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_webhook_event(text, text, text, timestamp with time zone, jsonb, boolean, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_webhook_event(text, text, text, timestamp with time zone, jsonb, boolean, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_webhook_event(text, text, text, timestamp with time zone, jsonb, boolean, timestamp with time zone) IS
  'Correos: stores a campaign-mail webhook event by its svix id and applies it in the same transaction (stamps keep the earliest time; a permanent or unspecified bounce and a complaint block the address; a temporary bounce only stamps). A repeated svix id changes nothing (outcome repeat). No send row with that Resend id yet: kept, and applied by email_campaign_note when the id is saved. Detail holding an @ is not stored. Service role only.';


-- =============================================================================
-- 10. Unsubscribe through a campaign email (for release 2's endpoint)
-- Stamps unsubscribed_at on the send row when the token is that row's
-- person's token. Returns {ok:true, stamped:bool} (false: already stamped) or
-- {ok:false, code:'not_found'} (unknown row, or the token does not match).
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaign_note_unsubscribe(
  p_send_id uuid,
  p_unsubscribe_token uuid,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_found boolean;
  v_n     integer;
BEGIN
  IF p_send_id IS NULL OR p_unsubscribe_token IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_note_unsubscribe: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT true INTO v_found
    FROM public.email_campaign_sends s
    JOIN public.email_contacts c ON c.id = s.contact_id
   WHERE s.id = p_send_id AND c.unsubscribe_token = p_unsubscribe_token;
  IF v_found IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  UPDATE public.email_campaign_sends
     SET unsubscribed_at = p_now
   WHERE id = p_send_id AND unsubscribed_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'stamped', v_n > 0);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_note_unsubscribe(uuid, uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_note_unsubscribe(uuid, uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_note_unsubscribe(uuid, uuid, timestamp with time zone) IS
  'Correos: stamps unsubscribed_at (once) on a campaign send row when the person leaves through that email; the unsubscribe token must be that row''s contact''s token. It does not unsubscribe anyone (release 2''s endpoint does). Service role only.';


-- =============================================================================
-- 11. The report of one campaign (counts over the rows; nothing kept twice)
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

  RETURN jsonb_build_object(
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
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_report(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_report(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_report(uuid, timestamp with time zone) IS
  'Correos: the report and progress of one campaign, every number a count over its send rows (people, sent, delivered, opened, clicked, bounced, bounced_permanent, complained, unsubscribed, skipped and skipped_by_reason, failed, unknown, cancelled, waiting, in_flight, went_today_campaign), plus went_today (all campaigns, Chile day of p_now) and daily_limit; with the campaign''s state, stamps and cancel_reason (by_admin, nobody, or null). Service role only.';


-- =============================================================================
-- 12. Change the daily limit (the one settings row)
-- A positive whole number; anything else raises daily_limit_invalid.
-- Returns {ok:true, daily_limit}.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_settings_set_daily_limit(
  p_daily_limit integer,
  p_now timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer;
BEGIN
  IF p_daily_limit IS NULL OR p_daily_limit < 1 THEN
    RAISE EXCEPTION 'email_settings_set_daily_limit: daily_limit_invalid' USING ERRCODE = '22023';
  END IF;
  UPDATE public.email_settings SET daily_limit = p_daily_limit WHERE id RETURNING daily_limit INTO v_limit;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'email_settings_set_daily_limit: settings_missing' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('ok', true, 'daily_limit', v_limit);
END;
$$;

REVOKE ALL ON FUNCTION public.email_settings_set_daily_limit(integer, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_settings_set_daily_limit(integer, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_settings_set_daily_limit(integer, timestamp with time zone) IS
  'Correos: sets email_settings.daily_limit (the one row). A positive whole number; NULL, zero or negative raises daily_limit_invalid and changes nothing. Service role only.';
