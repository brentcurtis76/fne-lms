-- =============================================================================
-- Correos kit migration 0001: the three things the kit asks of its host.
--
-- The kit's own file (no upstream counterpart). It runs first, because the
-- tables, rules and policies of 0002 onwards call these functions.
--
--   public.correos_is_admin(uid uuid) -> boolean
--       "Is this signed-in user an email admin?" Every row-security policy of
--       the kit asks it (one SELECT-only rule per email table). The kit's body
--       answers FALSE for everyone: no default opens access. THE HOST REPLACES
--       THE BODY with its own rule, keeping the signature, for example
--
--         CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
--         RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
--         SET search_path = public, pg_temp
--         AS $f$ SELECT EXISTS (SELECT 1 FROM public.my_admins a
--                                WHERE a.user_id = uid AND a.active) $f$;
--
--       (CREATE OR REPLACE keeps the grants below.) A NULL uid must give
--       FALSE.
--
--   public.correos_host_sources() -> text[]
--       The host's own sources of contacts (where a person came from), on top
--       of the kit's generic ones (manual, csv_import; plus other on a contact
--       and signup_form on a membership). The rules email_contacts_source_check
--       and email_list_members_joined_via_check and the function
--       email_add_contacts all read it, so adding a source is ONE statement:
--
--         CREATE OR REPLACE FUNCTION public.correos_host_sources()
--         RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
--         AS $f$ SELECT ARRAY['crm_sync']::text[] $f$;
--
--       Add only, never remove: rows already stored keep their source, and a
--       rule is not re-checked when this function changes. The kit's body
--       returns an empty list.
--
--   public.email_set_updated_at() -> trigger
--       Stamps updated_at = now() on every update of an email table that has
--       the column. The kit's own copy, so it never replaces a host function
--       of the same purpose.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. The admin check (the host replaces the body)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  -- The kit's default: nobody is an admin. The host replaces this body.
  SELECT false;
$$;

REVOKE ALL ON FUNCTION public.correos_is_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correos_is_admin(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.correos_is_admin(uuid) IS
  'Correos host hook: is this user an email admin? Asked by every row-security policy of the email tables. The kit''s body answers FALSE for everyone (no default opens access); the host replaces the body with its own rule and keeps the signature. A NULL uid must give FALSE.';


-- -----------------------------------------------------------------------------
-- 2. The host's own contact sources (the host replaces the body)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correos_host_sources()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  -- The kit's default: no host source. The host replaces this body.
  SELECT '{}'::text[];
$$;

REVOKE ALL ON FUNCTION public.correos_host_sources() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correos_host_sources() TO service_role;

COMMENT ON FUNCTION public.correos_host_sources() IS
  'Correos host hook: the host''s own contact sources, allowed on top of the generic ones by email_contacts_source_check, email_list_members_joined_via_check and email_add_contacts. The kit''s body returns an empty list. Add only, never remove.';


-- -----------------------------------------------------------------------------
-- 3. updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- A trigger function is never called directly.
REVOKE ALL ON FUNCTION public.email_set_updated_at() FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION public.email_set_updated_at() IS
  'Correos (trigger): stamps updated_at with now() on every update of an email table that has the column.';
