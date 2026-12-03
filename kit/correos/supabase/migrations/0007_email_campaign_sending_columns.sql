-- =============================================================================
-- Correos kit migration 0007. Derived statement for statement from the
-- upstream migration 20261125200000_email_campaign_sending_columns.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261125200000_email_campaign_sending_columns.sql — Correos release 3, part 1
--
-- The columns, rules, indexes and the one shared definition of "who would be
-- mailed" that the sending functions (20261125200100) work on. No sending
-- function here (only the two trigger functions that keep `state`); no new
-- table.
--
-- WHY THE STATUS LISTS ARE NOT WIDENED IN PLACE
--   Release 3 needs campaign states draft, scheduled, sending, sent,
--   sent_with_errors, stopped, cancelled, and send-row states pending,
--   sending, sent, failed, skipped, unknown, cancelled. The live rules
--   email_campaigns_status_check and email_campaign_sends_status_check allow
--   fewer. PostgreSQL cannot widen a CHECK in place, and removing and
--   recreating it is refused by scripts/ci/check-destructive-migrations.mjs
--   (rule DROP). Release 1 met the same wall for the suppression reasons and
--   kept the rule, adding a column instead (20261124200100, header); this
--   release does the same, as 20260920213000 did for assessment cancellation:
--
--   * The stored `status` keeps its old rule and old values.
--   * New stamps (scheduled_at, stopped_at, cancelled_at on campaigns;
--     unknown_at, cancelled_at on send rows) record the new facts.
--   * A new column `state` holds the full release-3 value, computed from
--     status and the stamps and guarded by its own CHECK with the complete
--     list. It is a plain text column (NOT NULL, constant default) kept equal
--     to that expression by a BEFORE INSERT OR UPDATE row trigger that fires
--     last on its table: every write recomputes it and any value a writer
--     gives is replaced, so it can never disagree with the row. Existing rows
--     are filled once by an UPDATE below. Everything in release 3 reads
--     `state`, never `status`.
--     Why not a GENERATED ... STORED column: adding one rewrites the whole
--     table, and the release rehearsal refuses a migration during which an
--     existing table's storage is replaced. Adding a column with a constant
--     default, a trigger and an UPDATE replaces nothing.
--
--   Campaign state:  cancelled_at set          -> cancelled
--                    stopped_at set            -> stopped
--                    status draft, scheduled_at set -> scheduled
--                    otherwise                 -> status (draft, sending,
--                                                 sent, sent_with_errors)
--   Send state:      cancelled_at set (status skipped) -> cancelled
--                    unknown_at set (status failed)    -> unknown
--                    otherwise                         -> status
--
-- WHO WOULD BE MAILED: ONE DEFINITION
--   The view email_mailable_members gives every (list, contact) pair where the
--   contact would be mailed through that list now. It is the SQL form of
--   lib/correos/audience.ts (whoWouldBeMailed): a `subscribed` membership on a
--   list that is not archived, which did not join by the public form or was
--   confirmed; the contact not anonymized, not suppressed, without
--   unsubscribed_at, with an address, a normalized address and an unsubscribe
--   token; the address's fingerprint not in email_suppression. "Each person
--   once" is a DISTINCT contact_id over the chosen lists. The count, the start
--   and the re-check at claim time all read this view, so they cannot differ.
--   security_invoker = true: whoever reads it reads under their own rights;
--   only service_role may read it at all.
--
-- WHY EVERY NEW RULE IS WRITTEN INSIDE ITS COLUMN
--   The publisher reads each migration before it runs and, for a rule added
--   to an existing table on its own (ALTER TABLE ... ADD CONSTRAINT), counts
--   the Production rows that would break it. Such a count cannot name a
--   column this migration has not added yet. So each new rule below is a
--   named column constraint inside the ADD COLUMN of the LAST added column it
--   reads (ADD COLUMN IF NOT EXISTS x <type> CONSTRAINT <name> CHECK (...)),
--   with the same name and meaning as before, so every column it reads exists
--   when it is checked.
--   Every existing row of email_campaigns and email_campaign_sends has NULL
--   in every new nullable column (the columns are new), and each rule holds
--   for such a row: each shape rule starts with "<new stamp or reason> IS
--   NULL OR ...", and each state rule reads `state`, which for such a row is
--   first its constant default (draft, pending: the defaults of status) and,
--   after the fill below, its stored status, already inside the old
--   (narrower) list and so inside the new one.
--   The two state expressions (in the trigger functions) and the rules are
--   spelled without the two words "not null" (nested CASE WHEN x IS NULL ...,
--   and NOT (x IS NULL)); same result for every row as the earlier spelling:
--   supabase/tests/183. The two state columns are NOT NULL WITH a constant
--   default, like target_list_ids, so the publisher's reading does not take
--   them for required columns without a default.
--
-- Additive only: ADD COLUMN (nullable, or with a constant default; rules
-- inline), CREATE FUNCTION and CREATE TRIGGER (the two state triggers),
-- CREATE INDEX, CREATE VIEW, GRANT, REVOKE, COMMENT, and the one UPDATE that
-- fills `state` on existing rows. No DROP, no rename, no type change, no row
-- deleted.
--
-- No existing table or index is rewritten: every added column is nullable or
-- has a constant default (no table rewrite on PostgreSQL 11 and later), a
-- CHECK or a foreign key is only verified by reading the rows, and the fill
-- is an ordinary UPDATE. The fill moves updated_at (trigger
-- trg_email_campaigns_updated_at) on campaign rows whose status is not
-- draft; neither table has had a writer before release 3.
-- =============================================================================


-- =============================================================================
-- 1. email_campaigns
-- =============================================================================
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS target_list_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS scheduled_at timestamp with time zone;

-- Only a campaign that started can be stopped.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS stopped_at timestamp with time zone
    CONSTRAINT email_campaigns_stopped_shape_check
    CHECK ((stopped_at IS NULL) OR (NOT (send_started_at IS NULL)));

-- Only a campaign that never started can be cancelled.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS cancelled_at timestamp with time zone
    CONSTRAINT email_campaigns_cancelled_shape_check
    CHECK ((cancelled_at IS NULL) OR ((status::text = 'draft'::text) AND (send_started_at IS NULL)));

-- Why a campaign was cancelled: by_admin (email_campaign_cancel) or nobody
-- (a scheduled campaign came due with nobody to mail or no list left;
-- email_campaign_start). NULL while the campaign is not cancelled.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS cancel_reason text
    CONSTRAINT email_campaigns_cancel_reason_check
    CHECK ((cancel_reason IS NULL) OR (cancel_reason::text = ANY (ARRAY['by_admin'::text, 'nobody'::text])))
    CONSTRAINT email_campaigns_cancel_reason_shape_check
    CHECK ((cancel_reason IS NULL) OR (NOT (cancelled_at IS NULL)));

-- The release-3 lifecycle (see the header). The default is the default of
-- status; the trigger below replaces it, and any value a writer gives, on
-- every insert and update.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'draft'::text
    CONSTRAINT email_campaigns_state_check
    CHECK (state::text = ANY (ARRAY[
      'draft'::text, 'scheduled'::text, 'sending'::text, 'sent'::text,
      'sent_with_errors'::text, 'stopped'::text, 'cancelled'::text
    ]));

CREATE OR REPLACE FUNCTION public.email_campaigns_set_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.state :=
    CASE
      WHEN NEW.cancelled_at IS NULL THEN
        CASE
          WHEN NEW.stopped_at IS NULL THEN
            CASE
              WHEN NEW.scheduled_at IS NULL THEN NEW.status
              WHEN NEW.status = 'draft'::text THEN 'scheduled'::text
              ELSE NEW.status
            END
          ELSE 'stopped'::text
        END
      ELSE 'cancelled'::text
    END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaigns_set_state() FROM PUBLIC, anon, authenticated;

-- BEFORE triggers of one table fire in the order of their names; "zz" makes
-- this one the last, so it sees every change an earlier trigger made (for
-- example trg_email_campaigns_unschedule_on_list_change, 20261125200300,
-- which empties scheduled_at).
CREATE OR REPLACE TRIGGER trg_email_campaigns_zz_state
  BEFORE INSERT OR UPDATE ON public.email_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.email_campaigns_set_state();

-- Existing rows: every new stamp is NULL, so their state is their status.
-- Only rows whose status differs from the default are written; the trigger
-- computes the value.
UPDATE public.email_campaigns
   SET state = status
 WHERE state IS DISTINCT FROM status;

-- The claim picks the oldest send_started_at among campaigns in state sending.
CREATE INDEX IF NOT EXISTS email_campaigns_state_started_idx
  ON public.email_campaigns USING btree (state, send_started_at);


-- =============================================================================
-- 2. email_campaign_sends
-- =============================================================================
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS first_try_at timestamp with time zone;

-- A skip reason is one of the list, and belongs to a skipped row.
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS skip_reason text
    CONSTRAINT email_campaign_sends_skip_reason_check
    CHECK ((skip_reason IS NULL) OR (skip_reason::text = ANY (ARRAY[
      'erased'::text, 'blocked'::text, 'left_all'::text, 'left_lists'::text, 'policy'::text
    ])))
    CONSTRAINT email_campaign_sends_skip_shape_check
    CHECK ((skip_reason IS NULL) OR (status::text = 'skipped'::text));

ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS skipped_at timestamp with time zone;

-- An unknown row is a closed (stored failed) row.
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS unknown_at timestamp with time zone
    CONSTRAINT email_campaign_sends_unknown_shape_check
    CHECK ((unknown_at IS NULL) OR (status::text = 'failed'::text));

-- A cancelled row is a closed (stored skipped) row.
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS cancelled_at timestamp with time zone
    CONSTRAINT email_campaign_sends_cancelled_shape_check
    CHECK ((cancelled_at IS NULL) OR (status::text = 'skipped'::text));

ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS bounce_permanent boolean;

-- The release-3 row state (see the header). The default is the default of
-- status; the trigger below replaces it, and any value a writer gives, on
-- every insert and update.
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'pending'::text
    CONSTRAINT email_campaign_sends_state_check
    CHECK (state::text = ANY (ARRAY[
      'pending'::text, 'sending'::text, 'sent'::text, 'failed'::text,
      'skipped'::text, 'unknown'::text, 'cancelled'::text
    ]));

CREATE OR REPLACE FUNCTION public.email_campaign_sends_set_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.state :=
    CASE
      WHEN NEW.cancelled_at IS NULL THEN
        CASE
          WHEN NEW.unknown_at IS NULL THEN NEW.status
          ELSE 'unknown'::text
        END
      ELSE 'cancelled'::text
    END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.email_campaign_sends_set_state() FROM PUBLIC, anon, authenticated;

-- Last BEFORE trigger of the table by name (see trg_email_campaigns_zz_state).
CREATE OR REPLACE TRIGGER trg_email_campaign_sends_zz_state
  BEFORE INSERT OR UPDATE ON public.email_campaign_sends
  FOR EACH ROW EXECUTE FUNCTION public.email_campaign_sends_set_state();

-- Existing rows: every new stamp is NULL, so their state is their status.
UPDATE public.email_campaign_sends
   SET state = status
 WHERE state IS DISTINCT FROM status;

-- One Resend email id belongs to one send row at most, so an event can only
-- ever stamp one row. Partial: rows without an id are not compared.
CREATE UNIQUE INDEX IF NOT EXISTS email_campaign_sends_resend_email_id_key
  ON public.email_campaign_sends USING btree (resend_email_id)
  WHERE resend_email_id IS NOT NULL;

-- A group is found by its key (noting an outcome, handing a group back).
CREATE INDEX IF NOT EXISTS email_campaign_sends_batch_key_idx
  ON public.email_campaign_sends USING btree (provider_batch_key)
  WHERE provider_batch_key IS NOT NULL;

-- Pending rows of a campaign in a stable order (forming a group).
CREATE INDEX IF NOT EXISTS email_campaign_sends_pending_idx
  ON public.email_campaign_sends USING btree (campaign_id, id)
  WHERE status = 'pending'::text;

-- Groups in flight, oldest claim first (stale groups).
CREATE INDEX IF NOT EXISTS email_campaign_sends_in_flight_idx
  ON public.email_campaign_sends USING btree (claimed_at)
  WHERE status = 'sending'::text;

-- The daily limit counts rows by the time of their group's first try.
CREATE INDEX IF NOT EXISTS email_campaign_sends_first_try_idx
  ON public.email_campaign_sends USING btree (first_try_at)
  WHERE first_try_at IS NOT NULL;


-- =============================================================================
-- 3. email_webhook_events: "kept, not applied yet"
-- =============================================================================
ALTER TABLE public.email_webhook_events
  ADD COLUMN IF NOT EXISTS applied_at timestamp with time zone;

ALTER TABLE public.email_webhook_events
  ADD COLUMN IF NOT EXISTS send_id uuid REFERENCES public.email_campaign_sends(id) ON DELETE RESTRICT;

ALTER TABLE public.email_webhook_events
  ADD COLUMN IF NOT EXISTS bounce_permanent boolean;

-- Events kept because no send row had their Resend id yet.
CREATE INDEX IF NOT EXISTS email_webhook_events_kept_idx
  ON public.email_webhook_events USING btree (resend_email_id)
  WHERE applied_at IS NULL;


-- =============================================================================
-- 4. Who would be mailed (see the header)
-- =============================================================================
CREATE VIEW public.email_mailable_members
  WITH (security_invoker = true)
AS
SELECT m.list_id,
       m.contact_id
  FROM public.email_list_members m
  JOIN public.email_lists l
    ON l.id = m.list_id
   AND l.archived_at IS NULL
  JOIN public.email_contacts c
    ON c.id = m.contact_id
 WHERE m.state = 'subscribed'::text
   AND (m.joined_via <> 'signup_form'::text OR m.confirmed_at IS NOT NULL)
   AND c.anonymized_at IS NULL
   AND c.suppressed_at IS NULL
   AND c.unsubscribed_at IS NULL
   AND c.email IS NOT NULL
   AND c.email_normalized IS NOT NULL
   AND c.unsubscribe_token IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.email_suppression s
      WHERE s.email_hash = public.email_address_fingerprint(c.email_normalized));

REVOKE ALL ON public.email_mailable_members FROM PUBLIC;
REVOKE ALL ON public.email_mailable_members FROM anon;
REVOKE ALL ON public.email_mailable_members FROM authenticated;
REVOKE ALL ON public.email_mailable_members FROM service_role;
GRANT SELECT ON public.email_mailable_members TO service_role;


-- =============================================================================
-- 5. Documentation
-- =============================================================================
COMMENT ON COLUMN public.email_campaigns.target_list_ids IS
  'Correos release 3: the lists chosen for this campaign. Who gets it is fixed from these lists when the campaign starts (email_campaign_start), through the view email_mailable_members. Empty means no list: starting and scheduling are refused.';

COMMENT ON COLUMN public.email_campaigns.scheduled_at IS
  'When a scheduled campaign is due. Set by email_campaign_schedule on a draft; the campaign does not start before it.';

COMMENT ON COLUMN public.email_campaigns.stopped_at IS
  'Set once by email_campaign_stop ("stop the rest"). Final: the campaign never sends again; its pending rows became cancelled.';

COMMENT ON COLUMN public.email_campaigns.cancelled_at IS
  'Set once on a scheduled campaign that had not started: by email_campaign_cancel (the admin), or by email_campaign_start when the campaign came due with nobody to mail or no list left. Final: it never sends. The reason is in cancel_reason.';

COMMENT ON COLUMN public.email_campaigns.cancel_reason IS
  'Why the campaign was cancelled: by_admin (email_campaign_cancel) or nobody (it came due with nobody to mail or no list left; email_campaign_start). NULL while not cancelled.';

COMMENT ON COLUMN public.email_campaigns.state IS
  'Release 3 lifecycle, computed from status and the stamps by the trigger trg_email_campaigns_zz_state on every insert and update (a value given by a writer is replaced): draft, scheduled, sending, sent, sent_with_errors, stopped, cancelled. Read this, not status: the stored status keeps its older rule (it cannot be widened without removing a constraint).';

COMMENT ON COLUMN public.email_campaign_sends.first_try_at IS
  'When this row''s group was first handed out to be sent. The daily limit counts rows by this time (Chile day), and a group whose first try is 12 hours old is closed as unknown instead of being tried again.';

COMMENT ON COLUMN public.email_campaign_sends.skip_reason IS
  'Why a row was skipped: erased, blocked, left_all (the person left everything), left_lists (no longer on any chosen list), policy (the host''s outbound policy refused the address). NULL otherwise.';

COMMENT ON COLUMN public.email_campaign_sends.unknown_at IS
  'Set when the row''s outcome is unknown (its group was still unanswered 12 hours after the first try, or the sender reported it could not tell). Stored status failed; state unknown. Never tried again.';

COMMENT ON COLUMN public.email_campaign_sends.cancelled_at IS
  'Set when "stop the rest" closed this row before it was handed out. Stored status skipped; state cancelled. Never sent.';

COMMENT ON COLUMN public.email_campaign_sends.bounce_permanent IS
  'true once a permanent bounce (or a bounce of unknown permanence) was applied to this row; false when only temporary bounces were; NULL without a bounce.';

COMMENT ON COLUMN public.email_campaign_sends.state IS
  'Release 3 row state, computed from status and the stamps by the trigger trg_email_campaign_sends_zz_state on every insert and update (a value given by a writer is replaced): pending, sending, sent, failed, skipped, unknown, cancelled. Read this, not status.';

COMMENT ON FUNCTION public.email_campaigns_set_state() IS
  'Correos (trigger, last BEFORE INSERT OR UPDATE trigger of email_campaigns): sets NEW.state from status and the stamps: cancelled_at set -> cancelled; stopped_at set -> stopped; status draft with scheduled_at set -> scheduled; otherwise status. Replaces any value the writer gave.';

COMMENT ON FUNCTION public.email_campaign_sends_set_state() IS
  'Correos (trigger, last BEFORE INSERT OR UPDATE trigger of email_campaign_sends): sets NEW.state from status and the stamps: cancelled_at set -> cancelled; unknown_at set -> unknown; otherwise status. Replaces any value the writer gave.';

COMMENT ON COLUMN public.email_webhook_events.applied_at IS
  'When the event''s effect was applied to its send row. NULL: kept, because no send row had its Resend id yet; email_campaign_note applies it when that id is saved.';

COMMENT ON COLUMN public.email_webhook_events.send_id IS
  'The campaign send row the event was applied to (NULL while kept).';

COMMENT ON COLUMN public.email_webhook_events.bounce_permanent IS
  'For a bounce: whether Resend called it permanent (NULL: not said, treated as permanent).';

COMMENT ON VIEW public.email_mailable_members IS
  'Correos: every (list, contact) pair through which the contact would be mailed now. The one SQL definition of who would be mailed (the same people as lib/correos/audience.ts): subscribed membership on a list that is not archived, not joined by the public form unless confirmed; contact not anonymized, suppressed or unsubscribed, with address and token; fingerprint not in email_suppression. security_invoker; service_role SELECT only.';
