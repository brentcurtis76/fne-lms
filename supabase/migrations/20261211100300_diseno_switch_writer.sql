-- =============================================================================
-- 20261211100300_diseno_switch_writer.sql — Diseño 2027, release 1, part 4 of 4.
--
-- WHAT
--   * public.diseno_switch_set(school, on/off): the FNE admin's control. Only
--     an FNE admin may call it with effect (anyone else: P0002 not_found,
--     nothing written); an unknown school: 22023 unknown_school. Returns
--     {"enabled": <bool>, "changed": <bool>}.
--   * public.diseno_on_switch_changed(): what follows from switching a school
--     on or off, run by two triggers on the release-0 table
--     public.diseno_school_switch, so a change made through the function and a
--     change an admin makes directly through the release-0 row rules have
--     exactly the same effects:
--       on:  one ground-log row 'switch_on'; the switch-on notice (event 23,
--            diseno_activado, bell and email) to every active equipo directivo
--            of the school except the acting admin, one ledger row per person
--            and design year: switching on again in the same year gives back
--            only the channels that provably never left, never a second row;
--            then the hook diseno_on_ground_change (does nothing in release 1).
--       off: one ground-log row 'switch_off'. Nothing else: pending notices
--            wait (deferred, then expire), and everything prepared stays.
--   The triggers fire only when the bit really changes (or a row is added
--   switched on). The release-0 table keeps its columns, rules and grants
--   exactly as they are; only the two triggers are added to it.
--
-- RIGHTS
--   diseno_switch_set: EXECUTE to authenticated (it checks the admin itself).
--   diseno_on_switch_changed: EXECUTE to nobody (a trigger function).
--
-- TEST
--   supabase/tests/195-diseno-switch-writer.sql
--
-- Additive only: two functions, two triggers on the release-0 table of this
-- component, grants and comments. Nothing else that exists is changed.
-- =============================================================================

CREATE FUNCTION public.diseno_on_switch_changed()
RETURNS trigger
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor      uuid := auth.uid();
  v_actor_name text;
  v_school     text;
  v_occurrence text;
  v_person     uuid;
BEGIN
  v_actor_name := CASE WHEN v_actor IS NOT NULL THEN public.diseno_person_name(v_actor) END;

  IF NEW.enabled THEN
    INSERT INTO public.diseno_ground_log (school_id, act, actor_id, actor_name)
    VALUES (NEW.school_id, 'switch_on', v_actor, v_actor_name);

    SELECT left(s.name, 200) INTO v_school FROM public.schools s WHERE s.id = NEW.school_id;
    v_occurrence := 'switch_on:' || NEW.school_id::text || ':' || public.diseno_design_year()::text;

    FOR v_person IN
      SELECT DISTINCT ur.user_id
        FROM public.user_roles ur
       WHERE ur.school_id = NEW.school_id
         AND ur.role_type = 'equipo_directivo'::public.user_role_type
         AND ur.is_active IS TRUE
       ORDER BY ur.user_id
    LOOP
      PERFORM public.diseno_notice_enqueue(
        NEW.school_id, 23::smallint, 'diseno_activado', v_occurrence, v_person, 'notice_email',
        'school_directivo', NEW.school_id::text,
        jsonb_build_object('school_name', v_school, 'path', '/school/transversal-context'),
        true);
    END LOOP;

    PERFORM public.diseno_on_ground_change(NEW.school_id, NULL::smallint, NULL::uuid, NULL::text, 'switch');
  ELSE
    INSERT INTO public.diseno_ground_log (school_id, act, actor_id, actor_name)
    VALUES (NEW.school_id, 'switch_off', v_actor, v_actor_name);
  END IF;

  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.diseno_on_switch_changed() IS
  'Diseño 2027 trigger on diseno_school_switch: switching a school on logs it, enqueues the switch-on notice to every active equipo directivo of the school except the acting admin (one row per person and design year; switching on again gives back only channels that never left) and calls the ground hook; switching it off logs it and nothing else.';

REVOKE ALL ON FUNCTION public.diseno_on_switch_changed() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER diseno_school_switch_on_insert
  AFTER INSERT ON public.diseno_school_switch
  FOR EACH ROW WHEN (NEW.enabled)
  EXECUTE FUNCTION public.diseno_on_switch_changed();

CREATE TRIGGER diseno_school_switch_on_update
  AFTER UPDATE OF enabled ON public.diseno_school_switch
  FOR EACH ROW WHEN (OLD.enabled IS DISTINCT FROM NEW.enabled)
  EXECUTE FUNCTION public.diseno_on_switch_changed();

CREATE FUNCTION public.diseno_switch_set(p_school_id integer, p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_before  boolean;
BEGIN
  IF NOT COALESCE(public.auth_is_admin(), false) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_school_id IS NULL OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'bad_switch' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.schools s WHERE s.id = p_school_id) THEN
    RAISE EXCEPTION 'unknown_school' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('diseno_switch'), p_school_id);

  SELECT s.enabled INTO v_before FROM public.diseno_school_switch s WHERE s.school_id = p_school_id;

  INSERT INTO public.diseno_school_switch AS s
    (school_id, enabled, enabled_at, enabled_by, disabled_at, disabled_by)
  VALUES
    (p_school_id, p_enabled,
     CASE WHEN p_enabled THEN now() END,     CASE WHEN p_enabled THEN v_actor END,
     CASE WHEN NOT p_enabled THEN now() END, CASE WHEN NOT p_enabled THEN v_actor END)
  ON CONFLICT (school_id) DO UPDATE SET
    enabled     = EXCLUDED.enabled,
    enabled_at  = CASE WHEN EXCLUDED.enabled AND NOT s.enabled THEN now()   ELSE s.enabled_at  END,
    enabled_by  = CASE WHEN EXCLUDED.enabled AND NOT s.enabled THEN v_actor ELSE s.enabled_by  END,
    disabled_at = CASE WHEN NOT EXCLUDED.enabled AND s.enabled THEN now()   ELSE s.disabled_at END,
    disabled_by = CASE WHEN NOT EXCLUDED.enabled AND s.enabled THEN v_actor ELSE s.disabled_by END;

  RETURN jsonb_build_object(
    'enabled', p_enabled,
    'changed', COALESCE(v_before, false) IS DISTINCT FROM p_enabled);
END;
$$;

COMMENT ON FUNCTION public.diseno_switch_set(integer, boolean) IS
  'Diseño 2027: an FNE admin switches the component on or off for a school (P0002 not_found for anyone else, nothing written; 22023 unknown_school). Returns {"enabled", "changed"}. Its effects (log, switch-on notice) come from the triggers on diseno_school_switch, so a direct admin write has the same ones.';

REVOKE ALL ON FUNCTION public.diseno_switch_set(integer, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.diseno_switch_set(integer, boolean) TO authenticated;
