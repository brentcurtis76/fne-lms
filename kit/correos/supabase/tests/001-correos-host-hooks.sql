-- =============================================================================
-- 001-correos-host-hooks.sql: the kit's own test of what it asks of its host
-- (migration 0001). No upstream counterpart.
--
--   H1  correos_is_admin answers FALSE for everyone until the host defines it,
--       so a signed-in user reads no email row, whoever it is.
--   H2  once the host defines it, exactly the users it names read the rows.
--   H3  correos_host_sources holds by default only `host_users`, the source of
--       the kit's people screen (migration 0014): email_add_contacts accepts it
--       with no statement typed by hand, and any other source outside the
--       generic ones is refused by both rules and by email_add_contacts.
--   H4  one CREATE OR REPLACE of correos_host_sources is enough to add a
--       source to all three places.
--   H5  the grants: who may call the hooks, and that email_set_updated_at is
--       callable by nobody.
-- All data is invented; everything is rolled back.
-- =============================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;

SELECT plan(24);

INSERT INTO auth.users (id, email, instance_id, aud, role) VALUES
  ('00000000-0000-0000-0000-0000000001aa', 'admin1@correos-prueba.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000001bb', 'otro1@correos-prueba.invalid',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

INSERT INTO public.email_lists (id, name, is_public)
VALUES ('00100000-0000-4000-8000-0000000000a1', 'Lista Prueba 001', false);

INSERT INTO public.email_contacts (id, email, email_normalized, source, legal_basis, basis_note, basis_recorded_at, subscribed_at)
VALUES ('00100000-0000-4000-8000-0000000000c1', 'sol1@example.test', 'sol1@example.test',
        'manual', 'manual_verified', 'nota de prueba', now(), now());

CREATE OR REPLACE FUNCTION pg_temp.visible_as(uid uuid) RETURNS int AS $$
DECLARE n int;
BEGIN
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  SELECT (SELECT count(*) FROM public.email_contacts) + (SELECT count(*) FROM public.email_lists)
       + (SELECT count(*) FROM public.email_settings)
    INTO n;
  PERFORM set_config('role', 'postgres', true);
  PERFORM set_config('request.jwt.claims', NULL, true);
  RETURN n;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION pg_temp.visible_as(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- H1 The default admin check opens nothing
-- -----------------------------------------------------------------------------
SELECT is(public.correos_is_admin('00000000-0000-0000-0000-0000000001aa'), false, 'H1: the default correos_is_admin says FALSE for a user');
SELECT is(public.correos_is_admin(NULL), false, 'H1: the default correos_is_admin says FALSE for NULL');
SELECT is((SELECT prosrc ~* '^\s*--[^\n]*\n\s*SELECT false;\s*$' FROM pg_proc WHERE oid = 'public.correos_is_admin(uuid)'::regprocedure), true,
  'H1: the default body is exactly "SELECT false"');
SELECT is(pg_temp.visible_as('00000000-0000-0000-0000-0000000001aa'), 0, 'H1: before the host defines the rule, a signed-in user reads no email row');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename LIKE 'email\_%' AND permissive = 'PERMISSIVE'
      AND qual = 'correos_is_admin(auth.uid())'),
  8, 'H1: all eight email tables'' policies ask correos_is_admin(auth.uid()) and nothing else');
SELECT is(
  (SELECT count(*)::int FROM pg_policies
    WHERE schemaname = 'public' AND tablename LIKE 'email\_%' AND permissive = 'PERMISSIVE'),
  8, 'H1: and they are the only permissive policies on the email tables');

-- -----------------------------------------------------------------------------
-- H2 The host's rule decides
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correos_is_admin(uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $f$ SELECT uid IS NOT NULL AND uid = '00000000-0000-0000-0000-0000000001aa'::uuid $f$;

SELECT ok(pg_temp.visible_as('00000000-0000-0000-0000-0000000001aa') >= 3, 'H2: the user the host names reads the email rows');
SELECT is(pg_temp.visible_as('00000000-0000-0000-0000-0000000001bb'), 0, 'H2: another signed-in user still reads none');
SELECT ok(has_function_privilege('authenticated', 'public.correos_is_admin(uuid)', 'EXECUTE'),
  'H2: CREATE OR REPLACE kept the grant to authenticated');
SELECT ok(NOT has_function_privilege('anon', 'public.correos_is_admin(uuid)', 'EXECUTE'),
  'H2: and anon still cannot call it');

-- -----------------------------------------------------------------------------
-- H3 By default only the people screen's source (0014)
-- -----------------------------------------------------------------------------
SELECT is(public.correos_host_sources(), ARRAY['host_users']::text[],
  'H3: by default correos_host_sources holds only host_users, the kit''s people screen''s source (0014)');
SELECT is(
  (public.email_add_contacts('[{"email": "h3d@example.test"}]'::jsonb,
     ARRAY['00100000-0000-4000-8000-0000000000a1'::uuid], 'host_users', 'customer_relationship', 'nota de prueba', now(), NULL,
     '00000000-0000-0000-0000-0000000001aa'::uuid))->>'accepted',
  '1', 'H3: email_add_contacts accepts host_users with no statement typed by hand');
SELECT throws_ok(
  $$INSERT INTO public.email_contacts (email, email_normalized, source, legal_basis, basis_recorded_at)
    VALUES ('h3@example.test', 'h3@example.test', 'crm_sync', 'manual_verified', now())$$,
  '23514', NULL, 'H3: a contact with an unknown source is refused');
SELECT throws_ok(
  $$INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_recorded_at, subscribed_at)
    VALUES ('00100000-0000-4000-8000-0000000000a1', '00100000-0000-4000-8000-0000000000c1', 'subscribed', 'crm_sync',
            'manual_verified', now(), now())$$,
  '23514', NULL, 'H3: a membership joined by an unknown source is refused');
SELECT throws_ok(
  $$SELECT public.email_add_contacts('[{"email": "h3b@example.test"}]'::jsonb,
      ARRAY['00100000-0000-4000-8000-0000000000a1'::uuid], 'crm_sync', 'customer_relationship', NULL, now(), NULL,
      '00000000-0000-0000-0000-0000000001aa'::uuid)$$,
  '22023', 'email_add_contacts: source_invalid', 'H3: email_add_contacts refuses an unknown source');
SELECT lives_ok(
  $$INSERT INTO public.email_contacts (email, email_normalized, source, legal_basis, basis_recorded_at)
    VALUES ('h3c@example.test', 'h3c@example.test', 'other', 'manual_verified', now())$$,
  'H3: the generic source other is accepted on a contact');

-- -----------------------------------------------------------------------------
-- H4 One statement adds a source everywhere
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correos_host_sources()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp
AS $f$ SELECT ARRAY['crm_sync']::text[] $f$;

SELECT lives_ok(
  $$INSERT INTO public.email_contacts (email, email_normalized, source, legal_basis, basis_recorded_at)
    VALUES ('h4@example.test', 'h4@example.test', 'crm_sync', 'manual_verified', now())$$,
  'H4: after the one statement, the contact rule accepts the source');
SELECT lives_ok(
  $$INSERT INTO public.email_list_members (list_id, contact_id, state, joined_via, legal_basis, basis_recorded_at, subscribed_at)
    VALUES ('00100000-0000-4000-8000-0000000000a1', '00100000-0000-4000-8000-0000000000c1', 'subscribed', 'crm_sync',
            'manual_verified', now(), now())$$,
  'H4: the membership rule accepts it');
SELECT is(
  (public.email_add_contacts('[{"email": "h4b@example.test"}]'::jsonb,
     ARRAY['00100000-0000-4000-8000-0000000000a1'::uuid], 'crm_sync', 'customer_relationship', NULL, now(), NULL,
     '00000000-0000-0000-0000-0000000001aa'::uuid))->>'accepted',
  '1', 'H4: email_add_contacts accepts it (no note needed, as for any non-manual source)');
SELECT is((SELECT source || '|' || joined_via FROM public.email_contacts c JOIN public.email_list_members m ON m.contact_id = c.id
            WHERE c.email_normalized = 'h4b@example.test'),
  'crm_sync|crm_sync', 'H4: the contact and its membership carry the host source');
SELECT throws_ok(
  $$INSERT INTO public.email_contacts (email, email_normalized, source, legal_basis, basis_recorded_at)
    VALUES ('h4c@example.test', 'h4c@example.test', 'tienda', 'manual_verified', now())$$,
  '23514', NULL, 'H4: a source the host did not add is still refused');

-- -----------------------------------------------------------------------------
-- H5 Grants
-- -----------------------------------------------------------------------------
SELECT ok(has_function_privilege('service_role', 'public.correos_host_sources()', 'EXECUTE')
          AND NOT has_function_privilege('authenticated', 'public.correos_host_sources()', 'EXECUTE')
          AND NOT has_function_privilege('anon', 'public.correos_host_sources()', 'EXECUTE'),
  'H5: correos_host_sources: service_role only');
SELECT ok(NOT has_function_privilege('anon', 'public.email_set_updated_at()', 'EXECUTE')
          AND NOT has_function_privilege('authenticated', 'public.email_set_updated_at()', 'EXECUTE')
          AND NOT has_function_privilege('service_role', 'public.email_set_updated_at()', 'EXECUTE'),
  'H5: email_set_updated_at: callable by nobody (a trigger function)');
SELECT is(
  (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE NOT t.tgisinternal AND t.tgfoid = 'public.email_set_updated_at()'::regprocedure
      AND c.relname IN ('email_contacts', 'email_campaigns', 'email_lists', 'email_list_members', 'email_settings')),
  5, 'H5: the five email tables with updated_at use the kit''s own trigger function');

SELECT * FROM finish();

ROLLBACK;
