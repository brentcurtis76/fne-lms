-- =============================================================================
-- 20261211100000_diseno_foundation.sql — Diseño 2027, release 1, part 1 of 4.
--
-- WHAT
--   The ground every later part of Diseño 2027 stands on:
--   * public.diseno_setting: the FNE team's open choices as typed rows, checked
--     by public.diseno_setting_valid (a CHECK of the table and the setter both
--     call it), seeded with the nine defaults;
--   * public.diseno_job_run: a plain log of the hourly job's runs;
--   * two trigger functions that later tables attach: diseno_guard_history
--     (append-only rows) and diseno_guard_identity (rows whose keys never
--     change); both let through exactly the database's own clean-up when a
--     school or a person is deleted, and refuse every other change or deletion;
--   * the switch readers: diseno_switch_enabled (unrestricted, service role
--     only) and diseno_school_is_on (true only for a school the caller is tied
--     to);
--   * the person helpers, each twice: an internal form for any person
--     (diseno_has_school_tie_for, diseno_is_overseer_for; no API role may call
--     them) and a caller form that answers only about auth.uid() and only for a
--     switched-on school (diseno_has_school_tie, diseno_is_overseer);
--   * diseno_person_name (a person's name at the time, never empty);
--   * diseno_setting_get / diseno_setting_set, diseno_design_year (2027),
--     diseno_job_log, and diseno_sweep (returns 0 in this release; a later
--     release gives it work).
--
-- WHY
--   Release 1 of Diseño 2027 (the 2027 version of the contexto transversal and
--   the switch-on notice) needs these before its ledger (part 2), its year
--   tables (part 3) and its switch writer (part 4).
--
-- RIGHTS
--   Every table: row security on, the forced-password-change guard, everything
--   revoked from PUBLIC, anon, authenticated and service_role, then only what
--   is named. diseno_setting: SELECT to authenticated, narrowed to FNE admins
--   by its row rule. diseno_job_run: no grant at all (written only by
--   diseno_job_log). Every function: fixed search path, everything revoked
--   from PUBLIC, anon, authenticated and service_role, then only the EXECUTE
--   grants named beside it.
--
-- TEST
--   supabase/tests/192-diseno-foundation.sql
--
-- Additive only: new tables, functions, rules, grants and comments. Nothing
-- that exists is changed, and nothing that exists calls what is added here.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Settings: the validator first (the table's CHECK calls it)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_setting_valid(p_key text, p_value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    CASE p_key
      WHEN 'cargo_change_passes_promesas' THEN jsonb_typeof(p_value) = 'boolean'
      WHEN 'leaver_reads_before_delivery' THEN jsonb_typeof(p_value) = 'boolean'
      WHEN 'allow_sustain_consolidado'    THEN jsonb_typeof(p_value) = 'boolean'
      WHEN 'audience_reconocimientos'     THEN jsonb_typeof(p_value) = 'boolean'
      WHEN 'ruta_level_readers' THEN
        CASE WHEN jsonb_typeof(p_value) = 'string'
             THEN (p_value #>> '{}') IN ('legado_readers', 'a_cargo_only')
             ELSE false END
      WHEN 'collaborator_scope' THEN
        CASE WHEN jsonb_typeof(p_value) = 'string'
             THEN (p_value #>> '{}') IN ('school', 'community')
             ELSE false END
      WHEN 'single_directivo_contraparte' THEN
        CASE WHEN jsonb_typeof(p_value) = 'string'
             THEN (p_value #>> '{}') IN ('fne_named')
             ELSE false END
      WHEN 'combined_min_registros' THEN
        CASE WHEN jsonb_typeof(p_value) = 'number'
             THEN (p_value #>> '{}')::numeric = trunc((p_value #>> '{}')::numeric)
                  AND (p_value #>> '{}')::numeric BETWEEN 3 AND 50
             ELSE false END
      WHEN 'combined_min_people' THEN
        CASE WHEN jsonb_typeof(p_value) = 'number'
             THEN (p_value #>> '{}')::numeric = trunc((p_value #>> '{}')::numeric)
                  AND (p_value #>> '{}')::numeric BETWEEN 3 AND 50
             ELSE false END
      ELSE false
    END,
    false)
$$;

COMMENT ON FUNCTION public.diseno_setting_valid(text, jsonb) IS
  'Diseño 2027: true exactly when the key is one of the nine settings and the value has its JSON type and lies in its list or range (the two counts: whole numbers from 3 to 50, the rule of three being the floor). False for every other key or value. A later version may only add keys or values, never remove one.';

REVOKE ALL ON FUNCTION public.diseno_setting_valid(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.diseno_setting (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z0-9_]{1,60}$'),
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT diseno_setting_value_valid CHECK (public.diseno_setting_valid(key, value))
);

ALTER TABLE public.diseno_setting ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_setting');

REVOKE ALL ON TABLE public.diseno_setting FROM PUBLIC;
REVOKE ALL ON TABLE public.diseno_setting FROM anon;
REVOKE ALL ON TABLE public.diseno_setting FROM authenticated;
REVOKE ALL ON TABLE public.diseno_setting FROM service_role;
GRANT SELECT ON TABLE public.diseno_setting TO authenticated;

CREATE POLICY diseno_setting_read ON public.diseno_setting
  FOR SELECT TO authenticated
  USING (public.auth_is_admin());

COMMENT ON TABLE public.diseno_setting IS
  'Diseño 2027: the FNE team''s open choices, one row per setting. Only FNE admins read them; they change a value only through diseno_setting_set. Every value must pass diseno_setting_valid, whoever writes it. No role adds or removes a row.';
COMMENT ON COLUMN public.diseno_setting.key IS 'The name of the setting.';
COMMENT ON COLUMN public.diseno_setting.value IS 'Its value, of the type and within the range the setting allows.';
COMMENT ON COLUMN public.diseno_setting.updated_by IS 'The admin who last changed it. Empty for the seeded default, or if that person is removed.';
COMMENT ON COLUMN public.diseno_setting.updated_at IS 'When it was last changed.';

INSERT INTO public.diseno_setting (key, value) VALUES
  ('cargo_change_passes_promesas', 'true'::jsonb),
  ('ruta_level_readers',           '"legado_readers"'::jsonb),
  ('leaver_reads_before_delivery', 'true'::jsonb),
  ('allow_sustain_consolidado',    'false'::jsonb),
  ('collaborator_scope',           '"school"'::jsonb),
  ('audience_reconocimientos',     'true'::jsonb),
  ('single_directivo_contraparte', '"fne_named"'::jsonb),
  ('combined_min_registros',       '3'::jsonb),
  ('combined_min_people',          '3'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. The design year (a constant; it names the switch-on notice of a year)
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_design_year()
RETURNS smallint
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT 2027::smallint
$$;

COMMENT ON FUNCTION public.diseno_design_year() IS
  'Diseño 2027: the year being prepared (2027). Changed only by a migration that opens a later year.';

REVOKE ALL ON FUNCTION public.diseno_design_year() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_design_year() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. The job log
-- -----------------------------------------------------------------------------
CREATE TABLE public.diseno_job_run (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job         text NOT NULL CHECK (job ~ '^[a-z0-9_]{1,60}$'),
  started_at  timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  counts      jsonb NOT NULL DEFAULT '{}'::jsonb
              CHECK (jsonb_typeof(counts) = 'object' AND octet_length(counts::text) <= 4096),
  outcome     text NOT NULL CHECK (outcome IN ('ok', 'partial', 'failed'))
);

ALTER TABLE public.diseno_job_run ENABLE ROW LEVEL SECURITY;
SELECT public.apply_forced_password_change_guard('public', 'diseno_job_run');

REVOKE ALL ON TABLE public.diseno_job_run FROM PUBLIC;
REVOKE ALL ON TABLE public.diseno_job_run FROM anon;
REVOKE ALL ON TABLE public.diseno_job_run FROM authenticated;
REVOKE ALL ON TABLE public.diseno_job_run FROM service_role;
REVOKE ALL ON SEQUENCE public.diseno_job_run_id_seq FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON TABLE public.diseno_job_run IS
  'Diseño 2027: one row per run of the hourly job, for reading by people who look at the database. Never read to decide whether to work. Written only by diseno_job_log; no API role reads or writes it.';
COMMENT ON COLUMN public.diseno_job_run.job IS 'Which job ran.';
COMMENT ON COLUMN public.diseno_job_run.started_at IS 'When the run started.';
COMMENT ON COLUMN public.diseno_job_run.finished_at IS 'When the run was logged.';
COMMENT ON COLUMN public.diseno_job_run.counts IS 'How much each step did (numbers only).';
COMMENT ON COLUMN public.diseno_job_run.outcome IS 'ok, partial (time ran out) or failed.';

CREATE FUNCTION public.diseno_job_log(p_job text, p_started_at timestamptz, p_counts jsonb, p_outcome text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_job IS NULL OR p_job !~ '^[a-z0-9_]{1,60}$'
     OR p_started_at IS NULL
     OR p_outcome IS NULL OR p_outcome NOT IN ('ok', 'partial', 'failed')
     OR (p_counts IS NOT NULL AND jsonb_typeof(p_counts) <> 'object') THEN
    RAISE EXCEPTION 'bad_job_log' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.diseno_job_run (job, started_at, counts, outcome)
  VALUES (p_job, p_started_at, COALESCE(p_counts, '{}'::jsonb), p_outcome);
END;
$$;

COMMENT ON FUNCTION public.diseno_job_log(text, timestamptz, jsonb, text) IS
  'Diseño 2027: writes one row of diseno_job_run. Called by the hourly job through the service role.';

REVOKE ALL ON FUNCTION public.diseno_job_log(text, timestamptz, jsonb, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_job_log(text, timestamptz, jsonb, text) TO service_role;

CREATE FUNCTION public.diseno_sweep(p_limit integer)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN 0;
END;
$$;

COMMENT ON FUNCTION public.diseno_sweep(integer) IS
  'Diseño 2027: the hourly catch-up step. Does at most p_limit units of work in one transaction and returns how many it did. In release 1 there is no work, so it returns 0; a later release replaces the body with the same signature.';

REVOKE ALL ON FUNCTION public.diseno_sweep(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_sweep(integer) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. The two guards later tables attach
-- -----------------------------------------------------------------------------
-- Append-only rows. TG_ARGV names the person columns (ON DELETE SET NULL).
-- A DELETE passes only when the row's school no longer exists (the cascade of
-- a school deletion). An UPDATE passes only when every other column is
-- unchanged and each changed person column became empty because its profile
-- no longer exists (the SET NULL of a person deletion).
CREATE FUNCTION public.diseno_guard_history()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_col text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.schools s WHERE s.id = OLD.school_id) THEN
      RAISE EXCEPTION 'append_only' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);
  IF (v_old - TG_ARGV) IS DISTINCT FROM (v_new - TG_ARGV) THEN
    RAISE EXCEPTION 'append_only' USING ERRCODE = '55000';
  END IF;
  FOREACH v_col IN ARRAY TG_ARGV LOOP
    IF (v_new -> v_col) IS DISTINCT FROM (v_old -> v_col) THEN
      IF jsonb_typeof(v_new -> v_col) <> 'null'
         OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (v_old ->> v_col)::uuid) THEN
        RAISE EXCEPTION 'append_only' USING ERRCODE = '55000';
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.diseno_guard_history() IS
  'Diseño 2027 trigger: keeps a table append-only. Lets through only the removal of a row whose school no longer exists, and the emptying of a person column (named in the trigger arguments) whose profile no longer exists. Refuses everything else with 55000 append_only, the table owner included.';

REVOKE ALL ON FUNCTION public.diseno_guard_history() FROM PUBLIC, anon, authenticated, service_role;

-- Rows with an identity. Arguments: one 'frozen=<col>,<col>,...' (columns that
-- never change) and one '<live column>:<referenced table>' per nullable live
-- link to a row whose primary key is id. A frozen column never changes; a live
-- link changes only to empty, and only when the referenced row no longer
-- exists; a DELETE passes only when the row's school no longer exists. Other
-- columns change freely (through the functions that own the table).
CREATE FUNCTION public.diseno_guard_identity()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old    jsonb;
  v_new    jsonb;
  v_arg    text;
  v_col    text;
  v_table  text;
  v_exists boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.schools s WHERE s.id = OLD.school_id) THEN
      RAISE EXCEPTION 'identity_delete' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);
  FOREACH v_arg IN ARRAY TG_ARGV LOOP
    IF v_arg LIKE 'frozen=%' THEN
      FOREACH v_col IN ARRAY string_to_array(substr(v_arg, 8), ',') LOOP
        IF NOT (v_old ? v_col) THEN
          RAISE EXCEPTION 'identity_guard_column:%', v_col USING ERRCODE = '42703';
        END IF;
        IF (v_new -> v_col) IS DISTINCT FROM (v_old -> v_col) THEN
          RAISE EXCEPTION 'identity_frozen' USING ERRCODE = '55000';
        END IF;
      END LOOP;
    ELSE
      v_col := split_part(v_arg, ':', 1);
      v_table := split_part(v_arg, ':', 2);
      IF NOT (v_old ? v_col) OR v_table = '' THEN
        RAISE EXCEPTION 'identity_guard_column:%', v_arg USING ERRCODE = '42703';
      END IF;
      IF (v_new -> v_col) IS DISTINCT FROM (v_old -> v_col) THEN
        IF jsonb_typeof(v_new -> v_col) <> 'null' THEN
          RAISE EXCEPTION 'identity_link' USING ERRCODE = '55000';
        END IF;
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I t WHERE t.id = $1)', v_table)
          INTO v_exists
          USING (v_old ->> v_col)::uuid;
        IF v_exists THEN
          RAISE EXCEPTION 'identity_link' USING ERRCODE = '55000';
        END IF;
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.diseno_guard_identity() IS
  'Diseño 2027 trigger: keeps the identity of a row. Refuses a change of a frozen column (55000 identity_frozen), a change of a live link other than emptying it after the referenced row is gone (55000 identity_link), and the removal of a row whose school still exists (55000 identity_delete), the table owner included.';

REVOKE ALL ON FUNCTION public.diseno_guard_identity() FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. A person's name at the time
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_person_name(p_person uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT COALESCE(NULLIF(btrim(p.name), ''),
                     NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''))
       FROM public.profiles p
      WHERE p.id = p_person),
    'Unknown')
$$;

COMMENT ON FUNCTION public.diseno_person_name(uuid) IS
  'Diseño 2027: the name of a person as stored now (profiles.name, else first and last name), or ''Unknown''. Never empty. Used to keep a name beside a key when the profile may later be removed. Called only from other Diseño 2027 functions.';

REVOKE ALL ON FUNCTION public.diseno_person_name(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. The switch readers and the person helpers
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_switch_enabled(p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE((SELECT s.enabled FROM public.diseno_school_switch s WHERE s.school_id = p_school_id), false)
$$;

COMMENT ON FUNCTION public.diseno_switch_enabled(integer) IS
  'Diseño 2027: true when the school is switched on; a school without a switch row is off. Unrestricted, so only the server (service role) and other Diseño 2027 functions may call it; a browser uses diseno_school_is_on.';

REVOKE ALL ON FUNCTION public.diseno_switch_enabled(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_switch_enabled(integer) TO service_role;

-- A tie to a school: an active admin anywhere; an assigned consultor of the
-- school (the predicate of auth_is_assigned_consultor, for any person); or an
-- active role at that very school among the roles a course accepts.
CREATE FUNCTION public.diseno_has_school_tie_for(p_person uuid, p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND p_school_id IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.user_roles ur
                WHERE ur.user_id = p_person
                  AND ur.role_type = 'admin'::public.user_role_type
                  AND ur.is_active IS TRUE)
    OR (EXISTS (SELECT 1 FROM public.user_roles ur
                 WHERE ur.user_id = p_person
                   AND ur.role_type = 'consultor'::public.user_role_type
                   AND ur.is_active IS TRUE)
        AND EXISTS (SELECT 1 FROM public.consultant_assignments ca
                     WHERE ca.consultant_id = p_person
                       AND ca.school_id = p_school_id
                       AND ca.is_active IS TRUE
                       AND (ca.ends_at IS NULL OR ca.ends_at > now())))
    OR EXISTS (SELECT 1 FROM public.user_roles ur
                WHERE ur.user_id = p_person
                  AND ur.school_id = p_school_id
                  AND ur.is_active IS TRUE
                  AND ur.role_type IN ('docente'::public.user_role_type, 'admin'::public.user_role_type,
                                       'consultor'::public.user_role_type, 'equipo_directivo'::public.user_role_type,
                                       'lider_generacion'::public.user_role_type, 'lider_comunidad'::public.user_role_type)))
$$;

COMMENT ON FUNCTION public.diseno_has_school_tie_for(uuid, integer) IS
  'Diseño 2027, internal: whether a given person is tied to a school now (active admin; assigned consultor of the school; or an active role at the school among docente, admin, consultor, equipo_directivo, lider_generacion, lider_comunidad). Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_has_school_tie_for(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

-- An overseer of a school: an active admin, an active equipo directivo of
-- that very school, or an assigned consultor of it.
CREATE FUNCTION public.diseno_is_overseer_for(p_person uuid, p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_person IS NOT NULL AND p_school_id IS NOT NULL AND (
       EXISTS (SELECT 1 FROM public.user_roles ur
                WHERE ur.user_id = p_person
                  AND ur.role_type = 'admin'::public.user_role_type
                  AND ur.is_active IS TRUE)
    OR EXISTS (SELECT 1 FROM public.user_roles ur
                WHERE ur.user_id = p_person
                  AND ur.role_type = 'equipo_directivo'::public.user_role_type
                  AND ur.school_id = p_school_id
                  AND ur.is_active IS TRUE)
    OR (EXISTS (SELECT 1 FROM public.user_roles ur
                 WHERE ur.user_id = p_person
                   AND ur.role_type = 'consultor'::public.user_role_type
                   AND ur.is_active IS TRUE)
        AND EXISTS (SELECT 1 FROM public.consultant_assignments ca
                     WHERE ca.consultant_id = p_person
                       AND ca.school_id = p_school_id
                       AND ca.is_active IS TRUE
                       AND (ca.ends_at IS NULL OR ca.ends_at > now()))))
$$;

COMMENT ON FUNCTION public.diseno_is_overseer_for(uuid, integer) IS
  'Diseño 2027, internal: whether a given person oversees a school now (active admin; active equipo_directivo of the school; assigned consultor of the school). Does not look at the switch. No API role may call it.';

REVOKE ALL ON FUNCTION public.diseno_is_overseer_for(uuid, integer) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.diseno_school_is_on(p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_switch_enabled(p_school_id)
     AND public.diseno_has_school_tie_for(auth.uid(), p_school_id)
$$;

COMMENT ON FUNCTION public.diseno_school_is_on(integer) IS
  'Diseño 2027: true when the school is switched on AND the caller is tied to it. False alike for "off" and for "not your school". The only switch reader a browser may call.';

REVOKE ALL ON FUNCTION public.diseno_school_is_on(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_school_is_on(integer) TO authenticated;

CREATE FUNCTION public.diseno_has_school_tie(p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_switch_enabled(p_school_id)
     AND public.diseno_has_school_tie_for(auth.uid(), p_school_id)
$$;

COMMENT ON FUNCTION public.diseno_has_school_tie(integer) IS
  'Diseño 2027: whether the caller is tied to a switched-on school. Answers only about the caller, and false for a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_has_school_tie(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_has_school_tie(integer) TO authenticated;

CREATE FUNCTION public.diseno_is_overseer(p_school_id integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.diseno_switch_enabled(p_school_id)
     AND public.diseno_is_overseer_for(auth.uid(), p_school_id)
$$;

COMMENT ON FUNCTION public.diseno_is_overseer(integer) IS
  'Diseño 2027: whether the caller oversees a switched-on school (active admin, its equipo directivo, or its assigned consultor). Answers only about the caller, and false for a school that is off.';

REVOKE ALL ON FUNCTION public.diseno_is_overseer(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_is_overseer(integer) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Reading and changing a setting
-- -----------------------------------------------------------------------------
CREATE FUNCTION public.diseno_setting_get(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_value jsonb;
BEGIN
  SELECT s.value INTO v_value FROM public.diseno_setting s WHERE s.key = p_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_setting' USING ERRCODE = '22023';
  END IF;
  RETURN v_value;
END;
$$;

COMMENT ON FUNCTION public.diseno_setting_get(text) IS
  'Diseño 2027: the value of a setting; 22023 unknown_setting for a key with no row. For the server (service role) and other Diseño 2027 functions.';

REVOKE ALL ON FUNCTION public.diseno_setting_get(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_setting_get(text) TO service_role;

CREATE FUNCTION public.diseno_setting_set(p_key text, p_value jsonb)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT COALESCE(public.auth_is_admin(), false) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.diseno_setting s WHERE s.key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_setting' USING ERRCODE = '22023';
  END IF;
  IF NOT COALESCE(public.diseno_setting_valid(p_key, p_value), false) THEN
    RAISE EXCEPTION 'invalid_setting_value' USING ERRCODE = '22023';
  END IF;
  UPDATE public.diseno_setting s
     SET value = p_value,
         updated_by = auth.uid(),
         updated_at = now()
   WHERE s.key = p_key;
END;
$$;

COMMENT ON FUNCTION public.diseno_setting_set(text, jsonb) IS
  'Diseño 2027: an FNE admin changes the value of an existing setting. Anyone else: P0002 not_found. An unknown key: 22023 unknown_setting. A value of the wrong type or outside its range: 22023 invalid_setting_value, nothing written.';

REVOKE ALL ON FUNCTION public.diseno_setting_set(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_setting_set(text, jsonb) TO authenticated;
