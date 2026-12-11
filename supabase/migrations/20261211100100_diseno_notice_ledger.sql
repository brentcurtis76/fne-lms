-- =============================================================================
-- 20261211100100_diseno_notice_ledger.sql — Diseño 2027, release 1, part 2 of 4.
--
-- WHAT
--   public.diseno_notice, the delivery ledger of Diseño 2027's notices: one row
--   per event, occurrence and recipient, with the state of the row and an
--   outcome for each channel (the bell, and the email where the event sends
--   one), and nine functions that are the only way to write it:
--     diseno_notice_enqueue   writes a row inside the act that causes the event
--                             (or, for the switch-on notice only, gives back to
--                             'pending' every channel that provably never left)
--     diseno_notice_check     is this person still entitled, now?
--     diseno_notice_claim     the dispatcher takes a lease on due rows
--     diseno_notice_freeze    the first rendering of text and key is kept
--     diseno_notice_bell_begin / _bell_done    immediately before / after the
--                             bell; rechecks entitlement and preference first
--     diseno_notice_email_begin / _email_done  immediately before / after the
--                             one email; rechecks first, seals the complete
--                             message before the provider is called
--     diseno_notice_release   gives the lease back; closes or reschedules
--
-- ONE EMAIL CALL, AT MOST
--   An email gets at most one provider call: on the move from 'pending' to
--   'sealed'. The message is stored complete (sender, address, subject, body)
--   and committed before that call. The answer is recorded by
--   diseno_notice_email_done, and every answer is final: accepted, rejected,
--   'unknown' when the answer does not say clearly whether the message was
--   taken (a conflict included), or 'cancelled_after_ambiguous' when the
--   message was stopped before it left. A sealed email whose answer was never
--   recorded becomes 'unknown' the next time a run looks at it, without
--   another call. The stored message is cleared when the email is final, and
--   an email that was sealed is never made pending again. So an email is sent
--   once or not at all; it is never sent twice. The table holds this too:
--   email_attempts is 0 or 1.
--
-- TIME LIMITS
--   A channel that never left waits at most 14 days from the row's activation
--   (active_since), then expires. Every rescheduling is capped at that
--   deadline, and next_attempt_at is never empty. The lease is 300 seconds; a
--   _begin starts no outward effect with less than 120 seconds of it left.
--
-- RIGHTS
--   Row security on, the forced-password-change guard, no policy and no grant
--   to any API role (not even SELECT): everything goes through the functions.
--   diseno_notice_enqueue and diseno_notice_check: EXECUTE to nobody (called
--   from other definer functions). The other seven: EXECUTE to service_role
--   only (the dispatcher).
--
-- TEST
--   supabase/tests/193-diseno-notice-ledger.sql
--
-- Additive only: one new table, its index, functions, grants and comments.
-- Nothing that exists is changed; the platform's notification functions are
-- neither replaced nor called.
-- =============================================================================

CREATE TABLE public.diseno_notice (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                 integer NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  event_no                  smallint NOT NULL CHECK (event_no BETWEEN 1 AND 24),
  event_type                text NOT NULL CHECK (event_type ~ '^diseno_[a-z0-9_]{1,43}$'),
  occurrence                text NOT NULL CHECK (char_length(occurrence) BETWEEN 1 AND 200),
  recipient_id              uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel                   text NOT NULL CHECK (channel IN ('notice', 'notice_email')),
  entitlement               text NOT NULL CHECK (entitlement ~ '^[a-z_]{1,40}$'),
  entitlement_ref           text NOT NULL CHECK (char_length(entitlement_ref) BETWEEN 1 AND 80),
  payload                   jsonb NOT NULL
                            CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 4096),
  status                    text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'deferred', 'closed')),
  active_since              timestamptz NOT NULL DEFAULT now(),
  reactivations             smallint NOT NULL DEFAULT 0 CHECK (reactivations >= 0),
  next_attempt_at           timestamptz NOT NULL DEFAULT now(),
  lease_owner               text CHECK (char_length(lease_owner) BETWEEN 1 AND 200),
  lease_until               timestamptz,
  last_verdict              text CHECK (last_verdict = 'send'
                                        OR last_verdict ~ '^defer:[a-z_]{1,40}$'
                                        OR last_verdict ~ '^lost:[a-z_]{1,40}$'),
  title                     text CHECK (char_length(title) BETWEEN 1 AND 255),
  description               text CHECK (char_length(description) <= 4000),
  related_url               text CHECK (char_length(related_url) BETWEEN 1 AND 500
                                        AND related_url LIKE '/%' AND related_url NOT LIKE '//%'),
  idempotency_key           text CHECK (char_length(idempotency_key) BETWEEN 1 AND 255),
  bell_status               text NOT NULL DEFAULT 'pending'
                            CHECK (bell_status IN ('pending', 'created', 'duplicate', 'skipped_pref', 'dropped', 'expired')),
  bell_code                 text CHECK (char_length(bell_code) <= 200),
  bell_at                   timestamptz,
  bell_notification_id      uuid,
  email_status              text NOT NULL
                            CHECK (email_status IN ('not_applicable', 'pending', 'sealed', 'accepted', 'rejected',
                                                    'unknown', 'cancelled_after_ambiguous', 'skipped_pref',
                                                    'refused', 'dropped', 'expired')),
  email_code                text CHECK (char_length(email_code) <= 200),
  email_attempts            smallint NOT NULL DEFAULT 0 CHECK (email_attempts IN (0, 1)),
  email_attempted_at        timestamptz,
  email_provider_message_id text CHECK (char_length(email_provider_message_id) <= 200),
  email_snapshot            jsonb,
  created_at                timestamptz NOT NULL DEFAULT now(),
  closed_at                 timestamptz,

  CONSTRAINT diseno_notice_once UNIQUE (event_type, occurrence, recipient_id),
  CONSTRAINT diseno_notice_channel_email CHECK ((channel = 'notice') = (email_status = 'not_applicable')),
  CONSTRAINT diseno_notice_email_attempts CHECK (
    (email_attempts = 0) = (email_status IN ('not_applicable', 'pending', 'skipped_pref', 'refused', 'dropped', 'expired'))),
  CONSTRAINT diseno_notice_email_attempted_at CHECK ((email_attempts = 0) = (email_attempted_at IS NULL)),
  CONSTRAINT diseno_notice_snapshot_only_sealed CHECK ((email_snapshot IS NOT NULL) = (email_status = 'sealed')),
  CONSTRAINT diseno_notice_snapshot_shape CHECK (
    email_snapshot IS NULL
    OR (jsonb_typeof(email_snapshot) = 'object'
        AND email_snapshot ?& ARRAY['from', 'to', 'subject', 'html']
        AND (email_snapshot - ARRAY['from', 'to', 'subject', 'html']) = '{}'::jsonb
        AND jsonb_typeof(email_snapshot -> 'from') = 'string'
        AND jsonb_typeof(email_snapshot -> 'to') = 'string'
        AND jsonb_typeof(email_snapshot -> 'subject') = 'string'
        AND jsonb_typeof(email_snapshot -> 'html') = 'string'
        AND octet_length(email_snapshot::text) <= 262144)),
  CONSTRAINT diseno_notice_text_with_key CHECK ((title IS NULL) = (idempotency_key IS NULL)),
  CONSTRAINT diseno_notice_lease_pair CHECK ((lease_owner IS NULL) = (lease_until IS NULL)),
  CONSTRAINT diseno_notice_closed_at CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
  CONSTRAINT diseno_notice_closed_is_final CHECK (
    status <> 'closed'
    OR (bell_status <> 'pending' AND email_status NOT IN ('pending', 'sealed') AND lease_owner IS NULL))
);

CREATE INDEX diseno_notice_due_idx ON public.diseno_notice (next_attempt_at, id) WHERE status <> 'closed';
CREATE INDEX diseno_notice_school_idx ON public.diseno_notice (school_id);
CREATE INDEX diseno_notice_recipient_idx ON public.diseno_notice (recipient_id);

ALTER TABLE public.diseno_notice ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_notice');

REVOKE ALL ON TABLE public.diseno_notice FROM PUBLIC;
REVOKE ALL ON TABLE public.diseno_notice FROM anon;
REVOKE ALL ON TABLE public.diseno_notice FROM authenticated;
REVOKE ALL ON TABLE public.diseno_notice FROM service_role;

COMMENT ON TABLE public.diseno_notice IS
  'Diseño 2027: the delivery ledger of its notices. One row per event, occurrence and recipient (written once), with what the bell and the email did. An email is called at most once and is never sent twice. No API role reads or writes it directly; only the diseno_notice_* functions do. Rows go with their school and with their recipient.';
COMMENT ON COLUMN public.diseno_notice.school_id IS 'The school the notice is about; the switch is checked on it before each channel''s effect.';
COMMENT ON COLUMN public.diseno_notice.event_no IS 'The number of the event in the product description (1 to 24).';
COMMENT ON COLUMN public.diseno_notice.event_type IS 'The event type (diseno_...). The dispatcher only takes the types its deployed code can word.';
COMMENT ON COLUMN public.diseno_notice.occurrence IS 'Which occurrence of the event; with the type and the recipient, it makes the row unique.';
COMMENT ON COLUMN public.diseno_notice.recipient_id IS 'The person told.';
COMMENT ON COLUMN public.diseno_notice.channel IS 'notice (bell only) or notice_email (bell and email).';
COMMENT ON COLUMN public.diseno_notice.entitlement IS 'What makes this person a recipient; checked again immediately before each channel''s effect.';
COMMENT ON COLUMN public.diseno_notice.entitlement_ref IS 'The row the entitlement is checked against (for the switch-on notice, the school id).';
COMMENT ON COLUMN public.diseno_notice.payload IS 'Values the text is made from (names, a course label, a path). Never a level, a score or legado text.';
COMMENT ON COLUMN public.diseno_notice.status IS 'pending (due at next_attempt_at), deferred (waiting: school off or no tie), or closed (both channels final).';
COMMENT ON COLUMN public.diseno_notice.active_since IS 'Start of the current activation. A channel that never left expires 14 days after it. Moved only when the switch-on notice is reactivated.';
COMMENT ON COLUMN public.diseno_notice.reactivations IS 'How many times the row was reactivated.';
COMMENT ON COLUMN public.diseno_notice.next_attempt_at IS 'When the row is next due. Never empty, never later than 14 days after active_since.';
COMMENT ON COLUMN public.diseno_notice.lease_owner IS 'The dispatcher run that holds the row, from its claim to its release.';
COMMENT ON COLUMN public.diseno_notice.lease_until IS 'When that run''s lease ends (300 seconds after the claim).';
COMMENT ON COLUMN public.diseno_notice.last_verdict IS 'The latest answer of diseno_notice_check: send, defer:<why> or lost:<entitlement>.';
COMMENT ON COLUMN public.diseno_notice.title IS 'The frozen title: the first rendering is kept for every later attempt.';
COMMENT ON COLUMN public.diseno_notice.description IS 'The frozen description.';
COMMENT ON COLUMN public.diseno_notice.related_url IS 'The frozen same-origin path the notice opens.';
COMMENT ON COLUMN public.diseno_notice.idempotency_key IS 'The frozen key used for the bell and the email.';
COMMENT ON COLUMN public.diseno_notice.bell_status IS 'pending, or final: created, duplicate (the platform already had it), skipped_pref (in-app off), dropped (entitlement lost), expired.';
COMMENT ON COLUMN public.diseno_notice.bell_code IS 'A short code explaining the bell''s state.';
COMMENT ON COLUMN public.diseno_notice.bell_at IS 'When the bell reached its final state.';
COMMENT ON COLUMN public.diseno_notice.bell_notification_id IS 'The platform''s notification row, for audit (no link).';
COMMENT ON COLUMN public.diseno_notice.email_status IS 'not_applicable (bell-only row); pending; sealed (the message is stored and its one provider call may have happened); or final: accepted, rejected, unknown, cancelled_after_ambiguous, skipped_pref, refused, dropped, expired.';
COMMENT ON COLUMN public.diseno_notice.email_code IS 'A short code explaining the email''s state.';
COMMENT ON COLUMN public.diseno_notice.email_attempts IS '1 once the email was sealed (its one provider call may have happened), else 0.';
COMMENT ON COLUMN public.diseno_notice.email_attempted_at IS 'When the email was sealed, immediately before its one provider call.';
COMMENT ON COLUMN public.diseno_notice.email_provider_message_id IS 'The provider''s id of an accepted email.';
COMMENT ON COLUMN public.diseno_notice.email_snapshot IS 'The complete message {from, to, subject, html} while the email is sealed; cleared when it becomes final.';
COMMENT ON COLUMN public.diseno_notice.created_at IS 'When the row was written.';
COMMENT ON COLUMN public.diseno_notice.closed_at IS 'When both channels became final.';

-- -----------------------------------------------------------------------------
-- Writing a row (inside the act that causes the event)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_enqueue(
  p_school_id       integer,
  p_event_no        smallint,
  p_event_type      text,
  p_occurrence      text,
  p_recipient_id    uuid,
  p_channel         text,
  p_entitlement     text,
  p_entitlement_ref text,
  p_payload         jsonb,
  p_reactivate      boolean
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  -- Nobody is told of their own act, and a person without a profile is not told.
  IF p_recipient_id IS NULL
     OR p_recipient_id IS NOT DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_recipient_id) THEN
    RETURN NULL;
  END IF;

  IF NOT COALESCE(p_reactivate, false) THEN
    INSERT INTO public.diseno_notice AS n
      (school_id, event_no, event_type, occurrence, recipient_id, channel,
       entitlement, entitlement_ref, payload, email_status)
    VALUES
      (p_school_id, p_event_no, p_event_type, p_occurrence, p_recipient_id, p_channel,
       p_entitlement, p_entitlement_ref, p_payload,
       CASE WHEN p_channel = 'notice_email' THEN 'pending' ELSE 'not_applicable' END)
    ON CONFLICT (event_type, occurrence, recipient_id) DO NOTHING
    RETURNING n.id INTO v_id;
    RETURN v_id;
  END IF;

  -- Reactivation: an existing row gets back to 'pending' every channel that
  -- provably never left (a bell never created; an email with no provider
  -- call) and restarts its 14 days. A channel that left, or may have left, is
  -- never touched; a closed row with nothing to give back is not written.
  INSERT INTO public.diseno_notice AS n
    (school_id, event_no, event_type, occurrence, recipient_id, channel,
     entitlement, entitlement_ref, payload, email_status)
  VALUES
    (p_school_id, p_event_no, p_event_type, p_occurrence, p_recipient_id, p_channel,
     p_entitlement, p_entitlement_ref, p_payload,
     CASE WHEN p_channel = 'notice_email' THEN 'pending' ELSE 'not_applicable' END)
  ON CONFLICT (event_type, occurrence, recipient_id) DO UPDATE SET
    bell_status     = CASE WHEN n.bell_status IN ('skipped_pref', 'dropped', 'expired')
                           THEN 'pending' ELSE n.bell_status END,
    bell_code       = CASE WHEN n.bell_status IN ('skipped_pref', 'dropped', 'expired')
                           THEN NULL ELSE n.bell_code END,
    bell_at         = CASE WHEN n.bell_status IN ('skipped_pref', 'dropped', 'expired')
                           THEN NULL ELSE n.bell_at END,
    email_status    = CASE WHEN n.email_attempts = 0
                            AND n.email_status IN ('skipped_pref', 'refused', 'dropped', 'expired')
                           THEN 'pending' ELSE n.email_status END,
    email_code      = CASE WHEN n.email_attempts = 0
                            AND n.email_status IN ('skipped_pref', 'refused', 'dropped', 'expired')
                           THEN NULL ELSE n.email_code END,
    status          = 'pending',
    closed_at       = NULL,
    active_since    = now(),
    next_attempt_at = CASE WHEN n.lease_owner IS NULL THEN now() ELSE n.next_attempt_at END,
    reactivations   = n.reactivations + 1
  WHERE n.status <> 'closed'
     OR n.bell_status IN ('skipped_pref', 'dropped', 'expired')
     OR (n.email_attempts = 0 AND n.email_status IN ('skipped_pref', 'refused', 'dropped', 'expired'))
  RETURNING n.id INTO v_id;
  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_enqueue(integer, smallint, text, text, uuid, text, text, text, jsonb, boolean) IS
  'Diseño 2027, internal: writes one ledger row inside the transaction of the act that causes the event, once per event type, occurrence and recipient. Returns the row id, or NULL when nothing was written (the recipient is the actor or has no profile, or the row exists). With p_reactivate (the switch-on notice only) an existing row gets back every channel that provably never left and restarts its 14 days. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_notice_enqueue(integer, smallint, text, text, uuid, text, text, text, jsonb, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Is the recipient still entitled, now? (pure read)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_check(p_notice_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
BEGIN
  SELECT n.school_id, n.recipient_id, n.entitlement, n.entitlement_ref
    INTO r
    FROM public.diseno_notice n
   WHERE n.id = p_notice_id;
  IF NOT FOUND THEN
    RETURN 'lost:no_row';
  END IF;

  IF NOT public.diseno_switch_enabled(r.school_id) THEN
    RETURN 'defer:off';
  END IF;
  IF NOT public.diseno_has_school_tie_for(r.recipient_id, r.school_id) THEN
    RETURN 'defer:no_tie';
  END IF;

  IF r.entitlement = 'school_directivo' THEN
    IF r.entitlement_ref = r.school_id::text
       AND EXISTS (SELECT 1 FROM public.user_roles ur
                    WHERE ur.user_id = r.recipient_id
                      AND ur.school_id = r.school_id
                      AND ur.role_type = 'equipo_directivo'::public.user_role_type
                      AND ur.is_active IS TRUE) THEN
      RETURN 'send';
    END IF;
    RETURN 'lost:school_directivo';
  END IF;

  RETURN 'lost:unknown_kind';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_check(uuid) IS
  'Diseño 2027, internal: whether a ledger row may be sent now. send; defer:off (school switched off) or defer:no_tie (no tie to the school: the row waits); lost:<entitlement> (the entitlement no longer holds: the channel ends). Release 1 knows the entitlement school_directivo; an unknown kind answers lost:unknown_kind. Called only by the two _begin functions.';

REVOKE ALL ON FUNCTION public.diseno_notice_check(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- The claim: the only call that takes a lease
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_claim(p_owner text, p_limit integer, p_event_types text[])
RETURNS TABLE (
  id              uuid,
  event_no        smallint,
  event_type      text,
  occurrence      text,
  recipient_id    uuid,
  channel         text,
  payload         jsonb,
  title           text,
  description     text,
  related_url     text,
  idempotency_key text,
  bell_status     text,
  email_status    text
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
BEGIN
  IF p_owner IS NULL OR char_length(p_owner) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'bad_owner' USING ERRCODE = '22023';
  END IF;
  IF p_event_types IS NULL OR cardinality(p_event_types) = 0 THEN
    RETURN;
  END IF;

  SELECT COALESCE(array_agg(d.id), ARRAY[]::uuid[])
    INTO v_ids
    FROM (SELECT n.id
            FROM public.diseno_notice n
           WHERE n.status IN ('pending', 'deferred')
             AND n.next_attempt_at <= now()
             AND (n.lease_until IS NULL OR n.lease_until <= now())
             AND n.event_type = ANY (p_event_types)
           ORDER BY n.next_attempt_at, n.id
           LIMIT least(greatest(COALESCE(p_limit, 1), 1), 100)
           FOR UPDATE SKIP LOCKED) d;

  UPDATE public.diseno_notice n
     SET lease_owner = p_owner,
         lease_until = now() + interval '300 seconds'
   WHERE n.id = ANY (v_ids);

  RETURN QUERY
    SELECT n.id, n.event_no, n.event_type, n.occurrence, n.recipient_id, n.channel, n.payload,
           n.title, n.description, n.related_url, n.idempotency_key, n.bell_status, n.email_status
      FROM public.diseno_notice n
     WHERE n.id = ANY (v_ids)
     ORDER BY n.next_attempt_at, n.id;
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_claim(text, integer, text[]) IS
  'Diseño 2027 dispatcher: takes a 300-second lease on up to p_limit (1 to 100) due, unleased, open rows of the given event types, changes nothing else and returns them. Checks no entitlement: a claim proves nothing about the moment of sending. Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_claim(text, integer, text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_claim(text, integer, text[]) TO service_role;

-- -----------------------------------------------------------------------------
-- Freezing text and key (the first rendering wins)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_freeze(
  p_id              uuid,
  p_owner           text,
  p_title           text,
  p_description     text,
  p_related_url     text,
  p_idempotency_key text
)
RETURNS TABLE (title text, description text, related_url text, idempotency_key text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r public.diseno_notice%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.diseno_notice n WHERE n.id = p_id FOR UPDATE;
  IF NOT FOUND OR p_owner IS NULL OR r.lease_owner IS DISTINCT FROM p_owner
     OR r.lease_until IS NULL OR r.lease_until <= now() THEN
    RETURN;
  END IF;

  IF r.idempotency_key IS NULL THEN
    IF p_title IS NULL OR btrim(p_title) = '' OR char_length(p_title) > 255
       OR p_idempotency_key IS NULL OR char_length(p_idempotency_key) NOT BETWEEN 1 AND 255
       OR (p_description IS NOT NULL AND char_length(p_description) > 4000)
       OR (p_related_url IS NOT NULL
           AND (char_length(p_related_url) > 500 OR p_related_url NOT LIKE '/%' OR p_related_url LIKE '//%')) THEN
      RAISE EXCEPTION 'bad_text' USING ERRCODE = '22023';
    END IF;
    UPDATE public.diseno_notice n
       SET title = p_title,
           description = p_description,
           related_url = p_related_url,
           idempotency_key = p_idempotency_key
     WHERE n.id = p_id;
  END IF;

  RETURN QUERY
    SELECT n.title, n.description, n.related_url, n.idempotency_key
      FROM public.diseno_notice n
     WHERE n.id = p_id;
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_freeze(uuid, text, text, text, text, text) IS
  'Diseño 2027 dispatcher: stores title, description, path and key the first time and returns what is stored; every later call returns the first rendering unchanged. Writes nothing and returns no row without the caller''s live lease. Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_freeze(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_freeze(uuid, text, text, text, text, text) TO service_role;

-- -----------------------------------------------------------------------------
-- The bell
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_bell_begin(p_id uuid, p_owner text, p_gate text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r          public.diseno_notice%ROWTYPE;
  v_existing uuid;
  v_verdict  text;
BEGIN
  SELECT * INTO r FROM public.diseno_notice n WHERE n.id = p_id FOR UPDATE;
  IF NOT FOUND OR p_owner IS NULL OR r.lease_owner IS DISTINCT FROM p_owner
     OR r.lease_until IS NULL OR r.lease_until < now() + interval '120 seconds'
     OR r.idempotency_key IS NULL THEN
    RETURN 'stop';
  END IF;
  IF p_gate IS NULL OR p_gate NOT IN ('ok', 'skipped_pref') THEN
    RAISE EXCEPTION 'bad_gate' USING ERRCODE = '22023';
  END IF;

  -- 1. Already final.
  IF r.bell_status <> 'pending' THEN
    RETURN 'final';
  END IF;

  -- 2. The platform row with the frozen key exists (an earlier run created it
  --    and stopped before recording it): record it, no second call.
  SELECT u.id INTO v_existing
    FROM public.user_notifications u
   WHERE u.idempotency_key = r.idempotency_key
   LIMIT 1;
  IF v_existing IS NOT NULL THEN
    UPDATE public.diseno_notice n
       SET bell_status = 'created', bell_notification_id = v_existing,
           bell_code = 'found_by_key', bell_at = now()
     WHERE n.id = p_id;
    RETURN 'final';
  END IF;

  -- 3. Waited too long.
  IF now() >= r.active_since + interval '14 days' THEN
    UPDATE public.diseno_notice n
       SET bell_status = 'expired', bell_at = now()
     WHERE n.id = p_id;
    RETURN 'final';
  END IF;

  -- 4. Switch, tie and entitlement, now.
  v_verdict := public.diseno_notice_check(p_id);
  UPDATE public.diseno_notice n SET last_verdict = v_verdict WHERE n.id = p_id;
  IF v_verdict LIKE 'defer:%' THEN
    RETURN 'defer';
  END IF;
  IF v_verdict <> 'send' THEN
    UPDATE public.diseno_notice n
       SET bell_status = 'dropped', bell_code = substr(v_verdict, 6), bell_at = now()
     WHERE n.id = p_id;
    RETURN 'final';
  END IF;

  -- 5. The recipient's in-app preference, read by the worker just before.
  IF p_gate = 'skipped_pref' THEN
    UPDATE public.diseno_notice n
       SET bell_status = 'skipped_pref', bell_at = now()
     WHERE n.id = p_id;
    RETURN 'final';
  END IF;

  -- 6. The worker creates the bell now.
  RETURN 'send';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_bell_begin(uuid, text, text) IS
  'Diseño 2027 dispatcher, immediately before the bell: final (already final; the platform row with the frozen key exists, recorded as created; expired after 14 days; entitlement lost, recorded as dropped; in-app preference off, recorded as skipped_pref), defer (school off or no tie; nothing changes), send (create it now), or stop (no live lease with at least 120 seconds left, or no frozen key; nothing written). p_gate is ok or skipped_pref. Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_bell_begin(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_bell_begin(uuid, text, text) TO service_role;

CREATE FUNCTION public.diseno_notice_bell_done(
  p_id              uuid,
  p_owner           text,
  p_result          text,
  p_code            text,
  p_notification_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.diseno_notice%ROWTYPE;
BEGIN
  IF p_result IS NULL OR p_result NOT IN ('created', 'duplicate', 'error') THEN
    RAISE EXCEPTION 'bad_result' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM public.diseno_notice n WHERE n.id = p_id FOR UPDATE;
  IF NOT FOUND OR p_owner IS NULL OR r.lease_owner IS DISTINCT FROM p_owner
     OR r.lease_until IS NULL OR r.lease_until <= now()
     OR r.bell_status <> 'pending' THEN
    RETURN false;
  END IF;

  IF p_result = 'created' THEN
    UPDATE public.diseno_notice n
       SET bell_status = 'created', bell_notification_id = p_notification_id,
           bell_code = left(p_code, 200), bell_at = now()
     WHERE n.id = p_id;
  ELSIF p_result = 'duplicate' THEN
    UPDATE public.diseno_notice n
       SET bell_status = 'duplicate', bell_code = left(p_code, 200), bell_at = now()
     WHERE n.id = p_id;
  ELSE
    -- An error: the bell stays pending and is tried again later; the
    -- platform's unique key makes a second row impossible.
    UPDATE public.diseno_notice n
       SET bell_code = left(COALESCE(p_code, 'error'), 200)
     WHERE n.id = p_id;
  END IF;
  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_bell_done(uuid, text, text, text, uuid) IS
  'Diseño 2027 dispatcher, after the bell: created (the platform returned its row), duplicate (the platform already had the key), or error (stays pending, tried again later). Returns false and writes nothing without the caller''s live lease or when the bell is not pending. Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_bell_done(uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_bell_done(uuid, text, text, text, uuid) TO service_role;

-- -----------------------------------------------------------------------------
-- The email: one provider call at most
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_email_begin(p_id uuid, p_owner text, p_gate text, p_message jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r         public.diseno_notice%ROWTYPE;
  v_verdict text;
  v_message jsonb;
BEGIN
  SELECT * INTO r FROM public.diseno_notice n WHERE n.id = p_id FOR UPDATE;
  IF NOT FOUND OR p_owner IS NULL OR r.lease_owner IS DISTINCT FROM p_owner
     OR r.lease_until IS NULL OR r.lease_until < now() + interval '120 seconds'
     OR r.idempotency_key IS NULL THEN
    RETURN jsonb_build_object('verdict', 'stop', 'message', NULL);
  END IF;
  IF p_gate IS NULL OR NOT (p_gate = 'ok' OR p_gate ~ '^(skipped_pref|refused):[a-z0-9_]{1,40}$') THEN
    RAISE EXCEPTION 'bad_gate' USING ERRCODE = '22023';
  END IF;

  -- 1. Final already, or a bell-only row.
  IF r.email_status NOT IN ('pending', 'sealed') THEN
    RETURN jsonb_build_object('verdict', 'final', 'message', NULL);
  END IF;

  -- 2. Sealed by an earlier run whose answer was never recorded: the one call
  --    may have happened, so there is no second one. The outcome is unknown.
  IF r.email_status = 'sealed' THEN
    UPDATE public.diseno_notice n
       SET email_status = 'unknown', email_code = 'outcome_not_recorded', email_snapshot = NULL
     WHERE n.id = p_id;
    RETURN jsonb_build_object('verdict', 'final', 'message', NULL);
  END IF;

  -- 3. Pending too long.
  IF now() >= r.active_since + interval '14 days' THEN
    UPDATE public.diseno_notice n SET email_status = 'expired' WHERE n.id = p_id;
    RETURN jsonb_build_object('verdict', 'final', 'message', NULL);
  END IF;

  -- 4. Switch, tie and entitlement, now.
  v_verdict := public.diseno_notice_check(p_id);
  UPDATE public.diseno_notice n SET last_verdict = v_verdict WHERE n.id = p_id;
  IF v_verdict LIKE 'defer:%' THEN
    RETURN jsonb_build_object('verdict', 'defer', 'message', NULL);
  END IF;
  IF v_verdict <> 'send' THEN
    UPDATE public.diseno_notice n
       SET email_status = 'dropped', email_code = substr(v_verdict, 6)
     WHERE n.id = p_id;
    RETURN jsonb_build_object('verdict', 'final', 'message', NULL);
  END IF;

  -- 5. Preference, kill switch, sender, address, authorization: read by the
  --    worker just before this call.
  IF p_gate <> 'ok' THEN
    UPDATE public.diseno_notice n
       SET email_status = split_part(p_gate, ':', 1), email_code = split_part(p_gate, ':', 2)
     WHERE n.id = p_id;
    RETURN jsonb_build_object('verdict', 'final', 'message', NULL);
  END IF;

  -- 6. Seal the complete message, then the worker makes the one call with
  --    exactly what is returned.
  IF NOT COALESCE(
       p_message IS NOT NULL
       AND jsonb_typeof(p_message) = 'object'
       AND p_message ?& ARRAY['from', 'to', 'subject', 'html']
       AND (p_message - ARRAY['from', 'to', 'subject', 'html']) = '{}'::jsonb
       AND jsonb_typeof(p_message -> 'from') = 'string'
       AND jsonb_typeof(p_message -> 'to') = 'string'
       AND jsonb_typeof(p_message -> 'subject') = 'string'
       AND jsonb_typeof(p_message -> 'html') = 'string'
       AND octet_length(p_message::text) <= 262144,
       false) THEN
    RAISE EXCEPTION 'bad_message' USING ERRCODE = '22023';
  END IF;

  UPDATE public.diseno_notice n
     SET email_status = 'sealed',
         email_snapshot = p_message,
         email_attempts = 1,
         email_attempted_at = now(),
         email_code = NULL
   WHERE n.id = p_id
  RETURNING n.email_snapshot INTO v_message;
  RETURN jsonb_build_object('verdict', 'send', 'message', v_message);
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_email_begin(uuid, text, text, jsonb) IS
  'Diseño 2027 dispatcher, immediately before the one email call. Answers {verdict, message}: final (already final or bell-only; sealed earlier with no recorded answer, now unknown, no second call; expired; entitlement lost, dropped; gate not ok, skipped_pref or refused), defer (school off or no tie), send (sealed now: the worker sends exactly the returned message, once), or stop (no live lease with at least 120 seconds left, or no frozen key; nothing written). p_gate is ok, skipped_pref:<code> or refused:<code>; p_message is the complete {from, to, subject, html} (22023 bad_message otherwise). Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_email_begin(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_email_begin(uuid, text, text, jsonb) TO service_role;

CREATE FUNCTION public.diseno_notice_email_done(
  p_id                  uuid,
  p_owner               text,
  p_outcome             text,
  p_code                text,
  p_provider_message_id text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.diseno_notice%ROWTYPE;
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('provider_accepted', 'provider_rejected', 'provider_conflict',
                                            'transport_error', 'not_configured', 'refused', 'suppressed_qa') THEN
    RAISE EXCEPTION 'bad_outcome' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM public.diseno_notice n WHERE n.id = p_id FOR UPDATE;
  IF NOT FOUND OR p_owner IS NULL OR r.lease_owner IS DISTINCT FROM p_owner
     OR r.lease_until IS NULL OR r.lease_until <= now()
     OR r.email_status <> 'sealed' THEN
    RETURN false;
  END IF;

  -- Every answer is final: there is no second call.
  UPDATE public.diseno_notice n
     SET email_status = CASE p_outcome
                          WHEN 'provider_accepted' THEN 'accepted'
                          WHEN 'provider_rejected' THEN 'rejected'
                          WHEN 'provider_conflict' THEN 'unknown'
                          WHEN 'transport_error'   THEN 'unknown'
                          ELSE 'cancelled_after_ambiguous'
                        END,
         email_code = left(COALESCE(p_code, p_outcome), 200),
         email_provider_message_id = CASE WHEN p_outcome = 'provider_accepted'
                                          THEN left(p_provider_message_id, 200) END,
         email_snapshot = NULL
   WHERE n.id = p_id;
  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_email_done(uuid, text, text, text, text) IS
  'Diseño 2027 dispatcher, after the one email call: provider_accepted gives accepted; provider_rejected gives rejected; provider_conflict and transport_error give unknown (the message may have been taken); not_configured, refused and suppressed_qa give cancelled_after_ambiguous. Every outcome is final and clears the stored message. Returns false and writes nothing without the caller''s live lease or when the email is not sealed. Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_email_done(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_email_done(uuid, text, text, text, text) TO service_role;

-- -----------------------------------------------------------------------------
-- The release: the only call that gives a lease back, and the only one that
-- closes a row
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_notice_release(p_id uuid, p_owner text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r          public.diseno_notice%ROWTYPE;
  v_deadline timestamptz;
BEGIN
  SELECT * INTO r FROM public.diseno_notice n WHERE n.id = p_id FOR UPDATE;
  IF NOT FOUND OR p_owner IS NULL OR r.lease_owner IS DISTINCT FROM p_owner THEN
    RETURN 'not_owner';
  END IF;

  IF r.bell_status <> 'pending' AND r.email_status NOT IN ('pending', 'sealed') THEN
    UPDATE public.diseno_notice n
       SET status = 'closed', closed_at = now(), lease_owner = NULL, lease_until = NULL
     WHERE n.id = p_id;
    RETURN 'closed';
  END IF;

  -- Every rescheduling is capped at the 14-day deadline of the activation, so
  -- a channel that never left is looked at again, and expires, on time.
  v_deadline := r.active_since + interval '14 days';
  IF r.last_verdict LIKE 'defer:%' THEN
    UPDATE public.diseno_notice n
       SET status = 'deferred',
           next_attempt_at = least(now() + interval '1 hour', v_deadline),
           lease_owner = NULL, lease_until = NULL
     WHERE n.id = p_id;
    RETURN 'deferred';
  END IF;

  UPDATE public.diseno_notice n
     SET status = 'pending',
         next_attempt_at = least(now() + interval '5 minutes', v_deadline),
         lease_owner = NULL, lease_until = NULL
   WHERE n.id = p_id;
  RETURN 'pending';
END;
$$;

COMMENT ON FUNCTION public.diseno_notice_release(uuid, text) IS
  'Diseño 2027 dispatcher: gives the lease back, even after it ran out, as long as no other run has claimed the row. Both channels final: closed. Last check said wait: deferred, due again in one hour. Otherwise pending, due again in five minutes. The next time is never empty and never later than 14 days after active_since. Another owner: not_owner, nothing written. Service role only.';

REVOKE ALL ON FUNCTION public.diseno_notice_release(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_notice_release(uuid, text) TO service_role;
