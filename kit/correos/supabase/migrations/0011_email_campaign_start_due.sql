-- =============================================================================
-- Correos kit migration 0011. Derived statement for statement from the
-- upstream migration 20261125200400_email_campaign_start_due.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261125200400_email_campaign_start_due.sql — Correos release 3
--
-- The per-minute timer (lib/correos/engine.ts, step 2) starts due scheduled
-- campaigns through this function only. It starts a campaign ONLY if, at the
-- moment of the start, the campaign is still scheduled and due; a draft is
-- never started by the timer (a draft goes out only through the admin's "send
-- now", email_campaign_start_confirmed).
--
-- WHY IN THE DATABASE: the timer first reads which campaigns are due and then
-- starts each one. A save that changes the lists in between takes the
-- campaign off the schedule (trigger of 20261125200300: it becomes a draft).
-- The check and the start must not be separable, so this function locks the
-- campaign row (SELECT ... FOR UPDATE), checks, and then calls the existing
-- email_campaign_start in the SAME transaction (which locks the same row
-- again, already held). A save that arrives in between waits for the lock and
-- then finds the campaign started; a save that came first leaves a draft,
-- which this function refuses.
--
-- THE RULE (after the lock):
--   * no such campaign                  -> {ok:false, code:'campaign_not_found'}
--                                          (the answer of email_campaign_start)
--   * already started (send_started_at) -> handed to email_campaign_start,
--                                          which answers already_started and
--                                          changes nothing
--   * state scheduled, scheduled_at <= p_now
--                                       -> handed to email_campaign_start; its
--                                          answer is returned unchanged (started,
--                                          no_lists / nobody with cancelled, ...)
--   * state scheduled, not yet due      -> {ok:false, code:'not_due',
--                                          scheduled_at} (the shape of
--                                          email_campaign_start's not_due)
--   * any other state (draft, cancelled, ...)
--                                       -> {ok:false, code:'not_scheduled',
--                                          state}; nothing is written
--
-- Add-only: email_campaign_start, the trigger and the two *_confirmed
-- functions are unchanged. Same grants as email_campaign_start (EXECUTE for
-- service_role only; not PUBLIC, anon or authenticated).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.email_campaign_start_due(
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
    RAISE EXCEPTION 'email_campaign_start_due: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.send_started_at IS NOT NULL THEN
    RETURN public.email_campaign_start(p_campaign_id, p_now);
  END IF;
  IF v_c.state::text <> 'scheduled'::text OR v_c.scheduled_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_scheduled', 'state', v_c.state);
  END IF;
  IF v_c.scheduled_at > p_now THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_due', 'scheduled_at', v_c.scheduled_at);
  END IF;
  RETURN public.email_campaign_start(p_campaign_id, p_now);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_start_due(uuid, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_start_due(uuid, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_start_due(uuid, timestamp with time zone) IS
  'Correos: the timer''s start of a due scheduled campaign. Locks the campaign row; only if it is still in state scheduled with scheduled_at <= p_now (or has already started) answers what email_campaign_start answers, in the same transaction. A scheduled campaign not yet due answers {ok:false, code:not_due}; any other state (a draft included) answers {ok:false, code:not_scheduled, state} and nothing is written; a missing campaign answers campaign_not_found. Service role only.';
