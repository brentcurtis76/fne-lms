-- =============================================================================
-- Correos kit migration 0012. Derived statement for statement from the
-- upstream migration 20261203200000_email_campaign_abtest_columns.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261203200000_email_campaign_abtest_columns.sql — Correos release 4, part 1
--
-- The A/B test: the columns, rules, one index and the two guard triggers that
-- the functions of 20261203200100 work on. No new table, no new campaign
-- state value: an A/B campaign stays `sending` from its start until the rest
-- has gone out; the phase (testing, waiting, decided) is computed by
-- email_campaign_report.
--
-- THE NAMES. Every new column on the two tables starts with `abtest_` or ends
-- with `_b`. No name contains the three characters a, b, underscore in a row,
-- nor "variant" or "split": release 3's structure test
-- (supabase/tests/179-email-campaign-structure-access.sql) asserts that no
-- such column exists, and every release-3 test must pass unchanged.
--
-- email_campaigns (all with a constant default or nullable):
--   abtest_on          boolean, default false  A/B on or off
--   subject_b          text                    subject of version B
--   preheader_b        text                    preview line of version B
--   content_b          jsonb                   body of version B; NULL = the
--                                              same body as A
--   abtest_share       integer, default 10     people per version, whole
--                                              percent of the audience, 1..50
--   abtest_wait_hours  integer, default 4      hours after the last test email
--                                              before the automatic decision,
--                                              1..72
--   abtest_winner      text                    'A' | 'B'
--   abtest_decided_how text                    clicks | opens | tie |
--                                              nothing_to_compare | hand
--   abtest_decided_by  uuid                    the admin who picked by hand
--                                              (no foreign key: deleting a
--                                              profile must not be blocked by,
--                                              nor rewrite, a decision)
--   abtest_numbers     jsonb                   the numbers the decision was
--                                              taken on
--   abtest_decided_at  timestamptz             when it was decided
--
-- email_campaign_sends (nullable; NULL on every row of a campaign without A/B):
--   abtest_slice       text   test_a | test_b | rest
--   abtest_version     text   'A' | 'B': the version the row gets or got; for
--                             a rest row it is set when the winner is decided
--                             (and only to the winner)
--
-- RULES. As in 20261125200000, each new rule is a named column constraint
-- inside the ADD COLUMN of the LAST added column it reads, so every column it
-- reads exists when the publisher counts the rows that would break it; every
-- existing row has the constant default or NULL in each new column and passes
-- every rule. Lists are written `x::text = ANY (ARRAY[...])`, never IN (...),
-- and without the words "not null" (NOT (x IS NULL)).
--
-- GUARDS (triggers, error SQLSTATE 22023):
--   * 'email_campaigns: abtest_locked' — an A/B field (abtest_on, subject_b,
--     preheader_b, content_b, abtest_share, abtest_wait_hours) changes on a
--     campaign whose state is not draft or scheduled.
--   * 'email_campaigns: abtest_decision_final' — a decision field changes on
--     a campaign that already has a winner.
--   * 'email_campaign_sends: abtest_slice_final' — a row's slice changes, or
--     its version changes once set, or a rest row is given a version other
--     than its campaign's winner.
--
-- Additive only: ADD COLUMN (rules inline), CREATE FUNCTION, CREATE TRIGGER,
-- CREATE INDEX, REVOKE, COMMENT. No table rewrite (no stored generated
-- column, no type change; every added column is nullable or has a constant
-- default), no row written, no row removed.
-- =============================================================================


-- =============================================================================
-- 1. email_campaigns
-- =============================================================================
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS subject_b text;

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS preheader_b text;

-- A body of its own is an object like `content`; NULL means A's body.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS content_b jsonb
    CONSTRAINT email_campaigns_content_b_check
    CHECK ((content_b IS NULL) OR (jsonb_typeof(content_b) = 'object'::text));

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_share integer NOT NULL DEFAULT 10
    CONSTRAINT email_campaigns_abtest_share_check
    CHECK ((abtest_share >= 1) AND (abtest_share <= 50));

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_wait_hours integer NOT NULL DEFAULT 4
    CONSTRAINT email_campaigns_abtest_wait_hours_check
    CHECK ((abtest_wait_hours >= 1) AND (abtest_wait_hours <= 72));

-- With A/B on, subject B is not empty.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_on boolean NOT NULL DEFAULT false
    CONSTRAINT email_campaigns_abtest_subject_b_check
    CHECK ((NOT abtest_on) OR (btrim(coalesce(subject_b, ''::text)) <> ''::text));

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_winner text
    CONSTRAINT email_campaigns_abtest_winner_check
    CHECK ((abtest_winner IS NULL) OR (abtest_winner::text = ANY (ARRAY['A'::text, 'B'::text])));

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_decided_how text
    CONSTRAINT email_campaigns_abtest_decided_how_check
    CHECK ((abtest_decided_how IS NULL) OR (abtest_decided_how::text = ANY (ARRAY[
      'clicks'::text, 'opens'::text, 'tie'::text, 'nothing_to_compare'::text, 'hand'::text
    ])));

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_decided_by uuid;

ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_numbers jsonb;

-- A decision is whole or absent: winner, time, how and numbers together, only
-- on an A/B campaign that has started; who picked is given exactly for a hand
-- pick.
ALTER TABLE public.email_campaigns
  ADD COLUMN IF NOT EXISTS abtest_decided_at timestamp with time zone
    CONSTRAINT email_campaigns_abtest_decision_shape_check
    CHECK (
      ((abtest_winner IS NULL) AND (abtest_decided_at IS NULL) AND (abtest_decided_how IS NULL)
        AND (abtest_decided_by IS NULL) AND (abtest_numbers IS NULL))
      OR (abtest_on AND (NOT (abtest_winner IS NULL)) AND (NOT (abtest_decided_at IS NULL))
        AND (NOT (abtest_decided_how IS NULL)) AND (NOT (abtest_numbers IS NULL))
        AND (NOT (send_started_at IS NULL))
        AND ((abtest_decided_how::text = 'hand'::text) = (NOT (abtest_decided_by IS NULL))))
    );


-- =============================================================================
-- 2. email_campaign_sends
-- =============================================================================
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS abtest_slice text
    CONSTRAINT email_campaign_sends_abtest_slice_check
    CHECK ((abtest_slice IS NULL) OR (abtest_slice::text = ANY (ARRAY['test_a'::text, 'test_b'::text, 'rest'::text])));

-- A test row carries its slice's version from the start; a rest row carries
-- none until the decision; a row without a slice carries none. Every branch
-- names which column is empty and which is not, so the rule never yields NULL.
ALTER TABLE public.email_campaign_sends
  ADD COLUMN IF NOT EXISTS abtest_version text
    CONSTRAINT email_campaign_sends_abtest_version_check
    CHECK ((abtest_version IS NULL) OR (abtest_version::text = ANY (ARRAY['A'::text, 'B'::text])))
    CONSTRAINT email_campaign_sends_abtest_shape_check
    CHECK (
      ((abtest_slice IS NULL) AND (abtest_version IS NULL))
      OR ((NOT (abtest_slice IS NULL)) AND (abtest_slice::text = 'test_a'::text)
        AND (NOT (abtest_version IS NULL)) AND (abtest_version::text = 'A'::text))
      OR ((NOT (abtest_slice IS NULL)) AND (abtest_slice::text = 'test_b'::text)
        AND (NOT (abtest_version IS NULL)) AND (abtest_version::text = 'B'::text))
      OR ((NOT (abtest_slice IS NULL)) AND (abtest_slice::text = 'rest'::text))
    );

-- The claim of an A/B campaign: pending rows that carry a version (test rows,
-- and rest rows once decided), one version at a time, in a stable order. Rows
-- of campaigns without A/B carry no version and are not in this index.
CREATE INDEX IF NOT EXISTS email_campaign_sends_abtest_pending_idx
  ON public.email_campaign_sends USING btree (campaign_id, abtest_version, id)
  WHERE ((status = 'pending'::text) AND (NOT (abtest_version IS NULL)));


-- =============================================================================
-- 3. Guards
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_campaigns_abtest_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT (OLD.state::text = ANY (ARRAY['draft'::text, 'scheduled'::text]))
     AND ROW(NEW.abtest_on, NEW.subject_b, NEW.preheader_b, NEW.content_b, NEW.abtest_share, NEW.abtest_wait_hours)
         IS DISTINCT FROM
         ROW(OLD.abtest_on, OLD.subject_b, OLD.preheader_b, OLD.content_b, OLD.abtest_share, OLD.abtest_wait_hours) THEN
    RAISE EXCEPTION 'email_campaigns: abtest_locked' USING ERRCODE = '22023';
  END IF;
  IF NOT (OLD.abtest_winner IS NULL)
     AND ROW(NEW.abtest_winner, NEW.abtest_decided_at, NEW.abtest_decided_how, NEW.abtest_decided_by, NEW.abtest_numbers)
         IS DISTINCT FROM
         ROW(OLD.abtest_winner, OLD.abtest_decided_at, OLD.abtest_decided_how, OLD.abtest_decided_by, OLD.abtest_numbers) THEN
    RAISE EXCEPTION 'email_campaigns: abtest_decision_final' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

-- KIT: service_role loses EXECUTE too (a trigger function is never called directly).
REVOKE ALL ON FUNCTION public.email_campaigns_abtest_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE TRIGGER trg_email_campaigns_abtest_guard
  BEFORE UPDATE ON public.email_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.email_campaigns_abtest_guard();

CREATE OR REPLACE FUNCTION public.email_campaign_sends_abtest_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  -- A new rest row never carries a version: only the decision and the hand
  -- pick give a rest row its version, by UPDATE.
  IF TG_OP = 'INSERT' THEN
    IF NOT (NEW.abtest_slice IS NULL) AND NEW.abtest_slice::text = 'rest'::text
       AND NOT (NEW.abtest_version IS NULL) THEN
      RAISE EXCEPTION 'email_campaign_sends: abtest_slice_final' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  -- A send row never moves to another campaign.
  IF NEW.campaign_id IS DISTINCT FROM OLD.campaign_id THEN
    RAISE EXCEPTION 'email_campaign_sends: abtest_slice_final' USING ERRCODE = '22023';
  END IF;
  IF NEW.abtest_slice IS DISTINCT FROM OLD.abtest_slice
     OR (NOT (OLD.abtest_version IS NULL) AND NEW.abtest_version IS DISTINCT FROM OLD.abtest_version) THEN
    RAISE EXCEPTION 'email_campaign_sends: abtest_slice_final' USING ERRCODE = '22023';
  END IF;
  IF OLD.abtest_version IS NULL AND NOT (NEW.abtest_version IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.email_campaigns c
                      WHERE c.id = NEW.campaign_id AND c.abtest_winner = NEW.abtest_version) THEN
    RAISE EXCEPTION 'email_campaign_sends: abtest_slice_final' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

-- KIT: service_role loses EXECUTE too (a trigger function is never called directly).
REVOKE ALL ON FUNCTION public.email_campaign_sends_abtest_guard() FROM PUBLIC, anon, authenticated, service_role;

-- Fires for every insert, and for updates that name a slice, a version or the
-- campaign.
CREATE OR REPLACE TRIGGER trg_email_campaign_sends_abtest_guard
  BEFORE INSERT OR UPDATE OF abtest_slice, abtest_version, campaign_id ON public.email_campaign_sends
  FOR EACH ROW EXECUTE FUNCTION public.email_campaign_sends_abtest_guard();


-- =============================================================================
-- 4. Documentation
-- =============================================================================
COMMENT ON COLUMN public.email_campaigns.abtest_on IS
  'Correos release 4: A/B test on (true) or off (false, the default). With it on, subject_b must not be blank. Cannot change once the campaign has started (trigger trg_email_campaigns_abtest_guard).';
COMMENT ON COLUMN public.email_campaigns.subject_b IS
  'Subject of version B (A/B test). Required when abtest_on. Locked once the campaign has started.';
COMMENT ON COLUMN public.email_campaigns.preheader_b IS
  'Preview line of version B (A/B test). Locked once the campaign has started.';
COMMENT ON COLUMN public.email_campaigns.content_b IS
  'Body of version B (A/B test), same shape as content. NULL: version B uses the body of A. Locked once the campaign has started.';
COMMENT ON COLUMN public.email_campaigns.abtest_share IS
  'A/B test: people per test version, whole percent of the audience (1..50, default 10). Each test slice holds greatest(1, floor(N * share / 100)) people. Locked once started.';
COMMENT ON COLUMN public.email_campaigns.abtest_wait_hours IS
  'A/B test: hours to wait after the last test email went out before the automatic decision (1..72, default 4). Locked once started.';
COMMENT ON COLUMN public.email_campaigns.abtest_winner IS
  'A/B test: the winning version, A or B. Set once (email_campaign_abtest_decide or email_campaign_abtest_pick) and never changed.';
COMMENT ON COLUMN public.email_campaigns.abtest_decided_how IS
  'A/B test: how the winner was decided: clicks, opens (each version had fewer than 10 clicks), tie (equal shares: A), nothing_to_compare (nothing delivered or no test email sent: A), hand (picked by an admin).';
COMMENT ON COLUMN public.email_campaigns.abtest_decided_by IS
  'A/B test: the admin (an auth user id, no foreign key) who picked the winner by hand; NULL otherwise.';
COMMENT ON COLUMN public.email_campaigns.abtest_numbers IS
  'A/B test: the numbers over the test rows when the decision was taken: {"A": {sent, delivered, clicked, opened}, "B": {...}, "compared": "clicks" | "opens" | null}.';
COMMENT ON COLUMN public.email_campaigns.abtest_decided_at IS
  'A/B test: when the winner was decided (the p_now of the deciding call).';
COMMENT ON COLUMN public.email_campaign_sends.abtest_slice IS
  'A/B test: test_a, test_b or rest, fixed at the start by a hash of campaign id and contact id; NULL for a campaign without A/B. Never changes.';
COMMENT ON COLUMN public.email_campaign_sends.abtest_version IS
  'A/B test: the version this row gets or got (A or B). Test rows carry it from the start; rest rows get the winner when it is decided and are not claimable before. Never changes once set.';
COMMENT ON FUNCTION public.email_campaigns_abtest_guard() IS
  'Correos (trigger): refuses (22023, email_campaigns: abtest_locked) any change of an A/B field once the campaign is not draft or scheduled, and (email_campaigns: abtest_decision_final) any change of a decision once a winner exists.';
COMMENT ON FUNCTION public.email_campaign_sends_abtest_guard() IS
  'Correos (trigger): refuses (22023, email_campaign_sends: abtest_slice_final) a change of a send row''s slice, a change of its version once set, a version other than the campaign''s winner, a change of a send row''s campaign, and a rest row inserted with a version (only the decision or the hand pick gives a rest row its version).';
