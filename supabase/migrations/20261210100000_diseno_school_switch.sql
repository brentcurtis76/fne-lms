-- =============================================================================
-- 20261210100000_diseno_school_switch.sql — Diseño 2027, release 0.
--
-- Diseño 2027 is a component of the Gestor de Cambio that FNE admins switch on
-- school by school; with the switch off a school sees nothing of it. This
-- migration adds only the table that holds the switch: one row per school, and
-- a missing row means "off". Nothing reads or writes it yet; a later release
-- adds the admin control and the readers.
--
-- Rights: row security on, plus the platform's restrictive
-- forced_password_change_guard (every row-secured table in public carries it).
-- Only an FNE admin (public.auth_is_admin()) may read, add and change a row.
-- No role deletes a row directly: there is no DELETE policy and no DELETE
-- grant; switching off is an UPDATE (enabled = false). A row goes only together
-- with its school (see below). anon and service_role hold no right at all in
-- this release; a later migration adds the server's access and the read rules
-- of other roles.
--
-- Users are referenced as public.profiles(id) ON DELETE SET NULL, so removing a
-- person keeps the row and only forgets who switched it. The school is
-- referenced ON DELETE CASCADE: the switch is only a setting of its school, so
-- it never stops a school from being deleted by whoever may delete it, and it
-- goes with the school.
--
-- Additive only: one new table, its trigger, rules, grants and comments.
-- Nothing that exists is changed.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.diseno_school_switch (
  school_id   integer PRIMARY KEY REFERENCES public.schools(id) ON DELETE CASCADE,
  enabled     boolean NOT NULL DEFAULT false,
  enabled_at  timestamptz,
  enabled_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  disabled_at timestamptz,
  disabled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_diseno_school_switch_updated_at
  BEFORE UPDATE ON public.diseno_school_switch
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.diseno_school_switch ENABLE ROW LEVEL SECURITY;
-- The platform's restrictive guard (every row-secured table in public carries it).
SELECT public.apply_forced_password_change_guard('public', 'diseno_school_switch');

-- A grant-list, never a denylist: everything off, then only what is needed.
-- No DELETE and no TRUNCATE for anybody; nothing for anon or service_role.
REVOKE ALL ON TABLE public.diseno_school_switch FROM PUBLIC;
REVOKE ALL ON TABLE public.diseno_school_switch FROM anon;
REVOKE ALL ON TABLE public.diseno_school_switch FROM authenticated;
REVOKE ALL ON TABLE public.diseno_school_switch FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.diseno_school_switch TO authenticated;

-- The row rules narrow the authenticated grant to FNE admins.
CREATE POLICY diseno_school_switch_admin_select ON public.diseno_school_switch
  FOR SELECT TO authenticated
  USING (public.auth_is_admin());

CREATE POLICY diseno_school_switch_admin_insert ON public.diseno_school_switch
  FOR INSERT TO authenticated
  WITH CHECK (public.auth_is_admin());

CREATE POLICY diseno_school_switch_admin_update ON public.diseno_school_switch
  FOR UPDATE TO authenticated
  USING (public.auth_is_admin())
  WITH CHECK (public.auth_is_admin());

COMMENT ON TABLE public.diseno_school_switch IS
  'Diseño 2027: whether the component is switched on for a school. One row per school; a school without a row is off. Only FNE admins read, add and change rows. No role deletes a row directly (switching off sets enabled to false); a row is removed only together with its school. anon and service_role have no right.';
COMMENT ON COLUMN public.diseno_school_switch.school_id IS
  'The school this switch belongs to. One row per school at most.';
COMMENT ON COLUMN public.diseno_school_switch.enabled IS
  'True when Diseño 2027 is switched on for the school. Starts false.';
COMMENT ON COLUMN public.diseno_school_switch.enabled_at IS
  'When the switch was last turned on. Empty if it never was.';
COMMENT ON COLUMN public.diseno_school_switch.enabled_by IS
  'The person (profile id) who last turned the switch on. Becomes empty if that person is removed; the row stays.';
COMMENT ON COLUMN public.diseno_school_switch.disabled_at IS
  'When the switch was last turned off. Empty if it never was.';
COMMENT ON COLUMN public.diseno_school_switch.disabled_by IS
  'The person (profile id) who last turned the switch off. Becomes empty if that person is removed; the row stays.';
COMMENT ON COLUMN public.diseno_school_switch.created_at IS
  'When the row was first written.';
COMMENT ON COLUMN public.diseno_school_switch.updated_at IS
  'When the row was last changed (kept by the set_updated_at trigger).';
