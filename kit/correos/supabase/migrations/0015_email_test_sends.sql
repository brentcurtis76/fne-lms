-- =============================================================================
-- Correos kit migration 0015. Derived statement for statement from the
-- upstream migration 20261208120000_email_test_sends.sql; the end state is the same except where a
-- line marked "KIT:" says otherwise (see ../README.md for the full list).
-- =============================================================================

-- =============================================================================
-- 20261208120000_email_test_sends.sql — Correos release 10
--
-- A test email may now go to an address the admin types, not only to the
-- admin's own account address. The server holds a ceiling of 20 tests per
-- admin in any sixty minutes, counted in the database (a restart, another
-- server instance or a cleared browser does not reset it), and keeps a record
-- of every test that is allowed to go to the mail service. Both live in ONE
-- small table of Correos' own. Add-only: nothing existing is dropped, renamed
-- or altered; no row is deleted; no function here deletes a row.
--
-- New table public.email_test_sends: one row per test that was claimed under
-- the ceiling.
--   id           the entry
--   admin_id     the admin who asked (the same foreign key the other Correos
--                tables use for a person, ON DELETE SET NULL: deleting a
--                person never fails because of a test, and the entry keeps no
--                link to someone who is gone)
--   campaign_id  the campaign whose test this was, or NULL for the sample.
--                DELIBERATELY NO FOREIGN KEY: a campaign can be deleted (a
--                draft), and an entry must neither block that nor disappear
--                with it, because the entry still counts for the ceiling
--   destination  'own_account' (the admin's own account address) or
--                'typed_address' (an address the admin typed). Never the
--                address itself
--   outcome      'claimed' when written, then once: 'sent', 'refused',
--                'not_configured' or 'failed'
--   claimed_at   when the test was claimed (the database's clock)
--   finished_at  when the outcome was written
-- The table holds NO address in any form (no text, no digest) and no content
-- of the email.
--
-- New functions (SECURITY DEFINER, search_path = public, pg_temp, EXECUTE for
-- service_role only; not PUBLIC, anon or authenticated):
--   email_test_send_claim(admin, campaign, destination) -> jsonb
--     Under a transaction advisory lock per admin, counts that admin's
--     entries claimed in the last sixty minutes (every outcome counts, a
--     refused or failed test too, so a retry loop cannot reset the count).
--     Fewer than 20: writes one entry (outcome 'claimed') and answers
--     {ok:true, id}. Otherwise writes nothing and answers {ok:false,
--     code:'over_ceiling', limit:20, retry_at, retry_after_seconds}, where
--     retry_at is the moment the 20th newest counted entry leaves the window
--     (from then on the next claim is granted). Twenty and sixty minutes are
--     fixed here; the caller cannot pass them. The time is the database's own
--     clock (now()), never the caller's, so a caller cannot move the window.
--   email_test_send_outcome(id, outcome) -> boolean
--     Writes the outcome of an entry still in 'claimed', once; answers
--     whether it wrote. A finished entry is never changed again.
-- Argument errors raise SQLSTATE 22023 '<function>: <code>'.
--
-- CONCURRENCY. Two claims of one admin at the same moment: the second waits
-- for the first's lock (pg_advisory_xact_lock, keyed on the admin id and
-- namespaced by the function's name), then counts with the first's entry
-- committed (read committed: each statement sees what was committed before
-- it), so no number of simultaneous requests takes one admin past twenty.
-- Different admins never wait for each other (except on a hash collision,
-- which only serialises them).
--
-- ACCESS. Row security on, with no permissive policy (only the platform's
-- restrictive forced_password_change_guard, which every row-secured table
-- carries): anon and authenticated read and write nothing, and every right
-- on the table is revoked from them. The
-- server role reads the table (SELECT) and writes only through the two
-- functions: it holds no INSERT, UPDATE or DELETE of its own, so the ceiling
-- cannot be bypassed by a direct insert and an entry cannot be removed.
--
-- The index (admin_id, claimed_at) serves the count. No unique index (the
-- primary key is the only one). Rules on text are written as
-- column::text = ANY (ARRAY[...]::text[]).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.email_test_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- KIT: the admin is an auth user (upstream: the host's user table, same delete rule).
  admin_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  campaign_id uuid,
  destination text NOT NULL,
  outcome text NOT NULL DEFAULT 'claimed',
  claimed_at timestamp with time zone NOT NULL DEFAULT now(),
  finished_at timestamp with time zone,
  CONSTRAINT email_test_sends_destination_check
    CHECK (destination::text = ANY (ARRAY['own_account'::text, 'typed_address'::text])),
  CONSTRAINT email_test_sends_outcome_check
    CHECK (outcome::text = ANY (ARRAY['claimed'::text, 'sent'::text, 'refused'::text, 'not_configured'::text, 'failed'::text])),
  CONSTRAINT email_test_sends_finished_check
    CHECK ((outcome::text = 'claimed'::text) = (finished_at IS NULL))
);

CREATE INDEX IF NOT EXISTS email_test_sends_admin_claimed_idx
  ON public.email_test_sends (admin_id, claimed_at);

ALTER TABLE public.email_test_sends ENABLE ROW LEVEL SECURITY;
-- KIT: the upstream host installs its own restrictive password-change guard policy here; the kit does not (see ../README.md, difference 5).

-- A grant-list, never a denylist: everything off, then only what the server
-- role must hold.
REVOKE ALL ON public.email_test_sends FROM PUBLIC;
REVOKE ALL ON public.email_test_sends FROM anon;
REVOKE ALL ON public.email_test_sends FROM authenticated;
REVOKE ALL ON public.email_test_sends FROM service_role;
GRANT SELECT ON public.email_test_sends TO service_role;

COMMENT ON TABLE public.email_test_sends IS
  'Correos: the record of test emails (release 10) and the count of the ceiling of 20 tests per admin per sixty minutes. One row per test claimed under the ceiling: the admin, the campaign (NULL for the sample; no foreign key on purpose), own account or typed address, the outcome. No address in any form and no email content. Row security on with no permissive policy; anon and authenticated have no right; service_role reads, and writes only through email_test_send_claim and email_test_send_outcome.';

-- =============================================================================
-- email_test_send_claim
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_test_send_claim(
  p_admin_id uuid,
  p_campaign_id uuid,
  p_destination text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now   timestamp with time zone;
  v_count integer;
  v_edge  timestamp with time zone;
  v_id    uuid;
BEGIN
  IF p_admin_id IS NULL OR p_destination IS NULL THEN
    RAISE EXCEPTION 'email_test_send_claim: arguments_required' USING ERRCODE = '22023';
  END IF;
  IF NOT (p_destination::text = ANY (ARRAY['own_account'::text, 'typed_address'::text])) THEN
    RAISE EXCEPTION 'email_test_send_claim: destination_invalid' USING ERRCODE = '22023';
  END IF;

  -- One claim per admin at a time; held until this transaction ends.
  PERFORM pg_advisory_xact_lock(hashtext('public.email_test_send_claim'), hashtext(p_admin_id::text));

  v_now := now();
  SELECT count(*)::integer INTO v_count
    FROM public.email_test_sends t
   WHERE t.admin_id = p_admin_id
     AND t.claimed_at > v_now - interval '60 minutes';

  IF v_count >= 20 THEN
    -- The 20th newest counted entry: when it leaves the window, fewer than 20 remain.
    SELECT t.claimed_at INTO v_edge
      FROM public.email_test_sends t
     WHERE t.admin_id = p_admin_id
       AND t.claimed_at > v_now - interval '60 minutes'
     ORDER BY t.claimed_at DESC
     OFFSET 19
     LIMIT 1;
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'over_ceiling',
      'limit', 20,
      'retry_at', v_edge + interval '60 minutes',
      'retry_after_seconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_edge + interval '60 minutes' - v_now))))::integer
    );
  END IF;

  INSERT INTO public.email_test_sends (admin_id, campaign_id, destination, outcome, claimed_at)
  VALUES (p_admin_id, p_campaign_id, p_destination, 'claimed', v_now)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.email_test_send_claim(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_test_send_claim(uuid, uuid, text)
  TO service_role;

COMMENT ON FUNCTION public.email_test_send_claim(uuid, uuid, text) IS
  'Correos: claims one test email under the ceiling of 20 per admin in any sixty minutes (both fixed here). Under a per-admin transaction advisory lock, counts the admin''s entries of the last sixty minutes (every outcome counts); fewer than 20: writes one entry (outcome claimed) and answers {ok:true, id}; otherwise writes nothing and answers {ok:false, code:over_ceiling, limit, retry_at, retry_after_seconds}. Uses the database clock. Service role only.';

-- =============================================================================
-- email_test_send_outcome
-- =============================================================================
CREATE OR REPLACE FUNCTION public.email_test_send_outcome(
  p_id uuid,
  p_outcome text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_id IS NULL OR p_outcome IS NULL THEN
    RAISE EXCEPTION 'email_test_send_outcome: arguments_required' USING ERRCODE = '22023';
  END IF;
  IF NOT (p_outcome::text = ANY (ARRAY['sent'::text, 'refused'::text, 'not_configured'::text, 'failed'::text])) THEN
    RAISE EXCEPTION 'email_test_send_outcome: outcome_invalid' USING ERRCODE = '22023';
  END IF;

  UPDATE public.email_test_sends
     SET outcome = p_outcome,
         finished_at = now()
   WHERE id = p_id
     AND outcome::text = 'claimed'::text;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.email_test_send_outcome(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_test_send_outcome(uuid, text)
  TO service_role;

COMMENT ON FUNCTION public.email_test_send_outcome(uuid, text) IS
  'Correos: writes the outcome (sent, refused, not_configured or failed) of one test entry that is still claimed, once; answers whether it wrote. A finished entry is never changed. Service role only.';
