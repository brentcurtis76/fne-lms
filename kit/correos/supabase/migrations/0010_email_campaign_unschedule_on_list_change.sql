-- =============================================================================
-- Correos kit migration 0010. Derived statement for statement from the
-- upstream migration 20261125200300_email_campaign_unschedule_on_list_change.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261125200300_email_campaign_unschedule_on_list_change.sql — Correos release 3
--
-- A scheduled campaign goes out only to the lists an admin confirmed when it
-- was scheduled. When a write gives a scheduled campaign a different SET of
-- target lists, the same write takes it off the schedule: scheduled_at is
-- emptied, so its state (kept by a trigger, 20261125200000) is draft again. It must be
-- scheduled or sent again, through the confirmation, to go out.
--
-- WHY IN THE DATABASE: every writer is covered at once (the campaign save of
-- the admin screen, its PATCH route, any later path). The timer
-- (lib/correos/engine.ts) and email_campaign_start are unchanged: the timer
-- only starts campaigns whose state is scheduled, and a campaign taken off the
-- schedule is a draft.
--
-- THE RULE (BEFORE UPDATE on email_campaigns, each row):
--   the row was scheduled before the write (OLD.state = 'scheduled'), the
--   write leaves it shaped as scheduled (stored status still draft, a
--   scheduled time, not cancelled, not stopped, not started), and the target
--   lists before and after are not the same set
--     -> NEW.scheduled_at := NULL (state draft).
--   "Same set": order and repeats do not matter; NULL and empty are both the
--   empty set. A list array holding a NULL element is never the same set as
--   anything (array containment never matches NULL), so such a write also
--   takes the campaign off the schedule: in doubt, it is not sent.
--
-- WHAT IT LEAVES ALONE
--   * Writes that change the state themselves: email_campaign_start (status
--     sending), email_campaign_cancel (cancelled_at), email_campaign_stop
--     (stopped_at) and email_campaign_schedule (works on drafts only, so the
--     row was not scheduled before it). None of them changes the lists either.
--   * The same set in another order or with repeats.
--   * Any other state (draft, sending, sent, sent_with_errors, stopped,
--     cancelled).
--   * Subject, preview line and content: only the lists decide who is mailed;
--     the plan lets a scheduled campaign be edited. Such a change keeps the
--     schedule.
--   * A write that moves the scheduled time AND changes the lists is still
--     taken off the schedule (the stricter reading: a new time is not a
--     confirmation of new lists).
--
-- The column `state` of NEW is not computed yet when this trigger fires: it is
-- set by trg_email_campaigns_zz_state (20261125200000), the last BEFORE
-- trigger of the table by name, which so sees the emptied scheduled_at. The
-- function therefore reads OLD.state and NEW's other columns only, and the
-- trigger's WHEN condition does not name `state`.
--
-- Additive only: CREATE FUNCTION, CREATE TRIGGER, REVOKE, COMMENT.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.email_campaign_unschedule_on_list_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old uuid[] := coalesce(OLD.target_list_ids, '{}'::uuid[]);
  v_new uuid[] := coalesce(NEW.target_list_ids, '{}'::uuid[]);
BEGIN
  IF OLD.state::text = 'scheduled'::text
     AND NEW.status::text = 'draft'::text
     AND NEW.scheduled_at IS NOT NULL
     AND NEW.cancelled_at IS NULL
     AND NEW.stopped_at IS NULL
     AND NEW.send_started_at IS NULL
     AND NOT (v_old @> v_new AND v_old <@ v_new) THEN
    NEW.scheduled_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_unschedule_on_list_change() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.email_campaign_unschedule_on_list_change() IS
  'Correos (trigger): when a write gives a scheduled campaign a different set of target lists (order and repeats aside; NULL and empty alike) and leaves it otherwise scheduled, the same write empties scheduled_at, so the campaign is a draft again and must be scheduled or sent again. Writes that change the state themselves, the same set, other columns and other states are left alone.';

CREATE OR REPLACE TRIGGER trg_email_campaigns_unschedule_on_list_change
  BEFORE UPDATE ON public.email_campaigns
  FOR EACH ROW
  WHEN (OLD.target_list_ids IS DISTINCT FROM NEW.target_list_ids)
  EXECUTE FUNCTION public.email_campaign_unschedule_on_list_change();

COMMENT ON TRIGGER trg_email_campaigns_unschedule_on_list_change ON public.email_campaigns IS
  'Correos: a scheduled campaign whose target lists become a different set is taken off the schedule in the same write (scheduled_at emptied, state draft). See email_campaign_unschedule_on_list_change.';
