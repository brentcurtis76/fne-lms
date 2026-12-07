-- =============================================================================
-- Correos kit migration 0014: the source name of the kit's people screen.
--
-- The kit's own file (no upstream counterpart), release 7. The kit's screen
-- "add the users of your platform" records the people it adds under the
-- source name of the host's people file (lib/correos-host/people.ts). The
-- kit's sample people file uses `host_users`. This migration registers that
-- one name in public.correos_host_sources() (0001), so that a new
-- installation accepts it in the contact rule, the membership rule and
-- email_add_contacts without any statement typed by hand.
--
-- It only adds a name: 0001's body returned no host source, this one returns
-- `host_users` and nothing else. A source name the database does not know is
-- still refused (by email_add_contacts with source_invalid, before anything is
-- written, and by both rules).
--
-- Your own names: replace the body again in a migration of yours, AFTER this
-- one, with the full list of your names (keep `host_users` in it if your people
-- file records under that name, or if rows already carry it), as the kit's
-- database README describes:
--
--   CREATE OR REPLACE FUNCTION public.correos_host_sources()
--   RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
--   AS $f$ SELECT ARRAY['host_users', 'web_leads']::text[] $f$;
--
-- CREATE OR REPLACE keeps the function's grants (service_role only) and its
-- signature; the rules that call it are not re-checked (they only widen).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.correos_host_sources()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  -- The kit's people screen with the sample's people file: host_users. The host may replace this body.
  SELECT ARRAY['host_users']::text[];
$$;

COMMENT ON FUNCTION public.correos_host_sources() IS
  'Correos host hook: the host''s own contact sources, allowed on top of the generic ones by email_contacts_source_check, email_list_members_joined_via_check and email_add_contacts. The kit registers host_users, the source name of its sample people file (migration 0014); the host may replace the body with its own list. Add only, never remove.';
