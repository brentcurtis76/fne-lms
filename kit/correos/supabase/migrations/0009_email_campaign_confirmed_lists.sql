-- =============================================================================
-- Correos kit migration 0009. Derived statement for statement from the
-- upstream migration 20261125200200_email_campaign_confirmed_lists.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261125200200_email_campaign_confirmed_lists.sql — Correos release 3, part 3
--
-- "Send now" and "Schedule" from the admin screen carry the list selection the
-- admin confirmed. These two functions start or schedule a campaign ONLY if
-- the lists the campaign holds are still exactly that set (order and repeats
-- do not matter); otherwise they change nothing and answer
-- {ok:false, code:'lists_changed'}.
--
-- WHY IN THE DATABASE: the comparison and the change of state must not be
-- separable. Each function locks the campaign row (SELECT ... FOR UPDATE),
-- compares, and then calls the existing function in the SAME transaction,
-- which locks the same row again (already held) and makes the change. A save
-- of the draft (one conditional UPDATE) that arrives in between waits for the
-- lock and then finds the campaign in its new state, so it cannot land between
-- the check and the start.
--
-- Add-only: email_campaign_start and email_campaign_schedule are unchanged
-- (the per-minute timer keeps calling email_campaign_start for a campaign that
-- is already scheduled).
--
-- Callable by service_role (EXECUTE for service_role only):
--   email_campaign_start_confirmed(campaign, expected list ids, now)      -> jsonb
--   email_campaign_schedule_confirmed(campaign, expected list ids, at, now) -> jsonb
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Start now, if the stored lists are the confirmed ones
-- A campaign that has started before passes straight to email_campaign_start,
-- which answers already_started and changes nothing; so does one that is no
-- longer startable (its own refusal). Otherwise a set that differs answers
-- lists_changed and nothing is written.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_start_confirmed(
  p_campaign_id uuid,
  p_expected_list_ids uuid[],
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
  IF p_campaign_id IS NULL OR p_expected_list_ids IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_start_confirmed: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.send_started_at IS NULL
     AND v_c.state IN ('draft', 'scheduled')
     AND NOT (v_c.target_list_ids @> p_expected_list_ids AND v_c.target_list_ids <@ p_expected_list_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'lists_changed');
  END IF;
  RETURN public.email_campaign_start(p_campaign_id, p_now);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_start_confirmed(uuid, uuid[], timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_start_confirmed(uuid, uuid[], timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_start_confirmed(uuid, uuid[], timestamp with time zone) IS
  'Correos: "send now" from the admin screen. Locks the campaign row; if it has not started, is a draft or scheduled, and its target_list_ids are not exactly the set p_expected_list_ids (order and repeats aside), answers {ok:false, code:lists_changed} and changes nothing. Otherwise answers what email_campaign_start answers, in the same transaction. Service role only.';


-- -----------------------------------------------------------------------------
-- 2. Schedule, if the stored lists are the confirmed ones
-- A campaign that is not a draft passes straight to email_campaign_schedule,
-- which answers not_draft. A draft whose lists differ answers lists_changed
-- and nothing is written.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_campaign_schedule_confirmed(
  p_campaign_id uuid,
  p_expected_list_ids uuid[],
  p_at timestamp with time zone,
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
  IF p_campaign_id IS NULL OR p_expected_list_ids IS NULL OR p_at IS NULL OR p_now IS NULL THEN
    RAISE EXCEPTION 'email_campaign_schedule_confirmed: arguments_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_c FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'campaign_not_found');
  END IF;
  IF v_c.state = 'draft'
     AND NOT (v_c.target_list_ids @> p_expected_list_ids AND v_c.target_list_ids <@ p_expected_list_ids) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'lists_changed');
  END IF;
  RETURN public.email_campaign_schedule(p_campaign_id, p_at, p_now);
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_schedule_confirmed(uuid, uuid[], timestamp with time zone, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_campaign_schedule_confirmed(uuid, uuid[], timestamp with time zone, timestamp with time zone)
  TO service_role;

COMMENT ON FUNCTION public.email_campaign_schedule_confirmed(uuid, uuid[], timestamp with time zone, timestamp with time zone) IS
  'Correos: "schedule" from the admin screen. Locks the campaign row; if it is a draft and its target_list_ids are not exactly the set p_expected_list_ids (order and repeats aside), answers {ok:false, code:lists_changed} and changes nothing. Otherwise answers what email_campaign_schedule answers, in the same transaction. Service role only.';
