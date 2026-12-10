-- =============================================================================
-- 191-diseno-school-switch.sql — Diseño 2027, release 0: migration
-- 20261210100000_diseno_school_switch.sql.
--
-- The table public.diseno_school_switch holds, per school, whether FNE admins
-- have switched Diseño 2027 on. Only an FNE admin reads, adds and changes a
-- row; no role deletes one directly, a row goes only with its school; anon and
-- service_role hold no right.
--
--   0. catalog: the table, its columns, types and nullability, primary key,
--      the default of enabled, the foreign keys (school ON DELETE CASCADE,
--      people ON DELETE SET NULL), RLS on, its policies, direct grants,
--      effective privileges of anon, authenticated and service_role, trigger
--   1. anon: cannot read, add, change or delete a row
--   2. a docente and an equipo directivo of that very school: read nothing,
--      cannot add a row (for another school, nor for their own school while it
--      has none), change or delete one
--   3. an FNE admin: reads, adds (enabled starts false), changes; a change
--      moves updated_at (the trigger); a second row for the same school is
--      refused; deleting is refused
--   4. an FNE admin deletes a school that has a switch row, as the admin page
--      does, and the switch row goes with it
--
-- Invented people and data only. Synthetic/local state only. Rolls back.
-- DO NOT run against production.
-- =============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(41);

CREATE TEMP TABLE ids (p text PRIMARY KEY, id uuid) ON COMMIT DROP;
GRANT SELECT ON ids TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.uid(name text) RETURNS uuid AS $$
  SELECT id FROM ids WHERE p = name;
$$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.reset_auth() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p text) RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.authenticate_as('d27s_' || p);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.set_anon() RETURNS void AS $$
BEGIN
  RESET ROLE;
  PERFORM tests.clear_authentication();
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.exec_count(q text) RETURNS int AS $$
DECLARE n int;
BEGIN
  EXECUTE q;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.rows_seen() RETURNS int AS $$
  SELECT count(*)::int FROM public.diseno_school_switch WHERE school_id IN (919101, 919102, 919103);
$$ LANGUAGE sql;
-- The privileges a role really holds on the table (inherited ones included).
CREATE OR REPLACE FUNCTION pg_temp.effective_privileges(r name) RETURNS text[] AS $$
  SELECT coalesce(array_agg(op ORDER BY op), '{}'::text[])
    FROM unnest(ARRAY['DELETE', 'INSERT', 'SELECT', 'TRUNCATE', 'UPDATE']) op
   WHERE has_table_privilege(r, 'public.diseno_school_switch', op);
$$ LANGUAGE sql;

-- The five checks of one signed-in person who is not an admin.
CREATE OR REPLACE FUNCTION pg_temp.refused_checks(p text) RETURNS SETOF text AS $$
BEGIN
  RETURN NEXT is(pg_temp.rows_seen(), 0, format('%s: reads no switch row, not even of its own school', p));
  RETURN NEXT throws_ok(
    'INSERT INTO public.diseno_school_switch (school_id) VALUES (919102)',
    '42501', NULL, format('%s: cannot add a switch row for another school', p));
  RETURN NEXT throws_ok(
    'INSERT INTO public.diseno_school_switch (school_id) VALUES (919103)',
    '42501', NULL, format('%s: cannot add a switch row for its own school while it has none', p));
  RETURN NEXT is(
    pg_temp.exec_count('UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919101'),
    0, format('%s: changes no switch row', p));
  RETURN NEXT throws_ok(
    'DELETE FROM public.diseno_school_switch WHERE school_id = 919101',
    '42501', NULL, format('%s: cannot delete a switch row', p));
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres). School S1 (919101) is switched on, its row last
-- changed on 1 Dec 2026; school S2 (919102) has no row yet; school S3 (919103)
-- has no row. People: admin (FNE admin), docente and directivo
-- (equipo_directivo), both of S1 and of S3.
-- ---------------------------------------------------------------------------
INSERT INTO ids SELECT p, tests.create_supabase_user('d27s_' || p, 'd27s-' || p || '@example.test')
FROM unnest(ARRAY['admin', 'docente', 'directivo']) p;
INSERT INTO public.profiles (id) SELECT id FROM ids ON CONFLICT (id) DO NOTHING;
INSERT INTO public.schools (id, name) VALUES
  (919101, 'D27S Colegio Uno (pgTAP 191)'),
  (919102, 'D27S Colegio Dos (pgTAP 191)'),
  (919103, 'D27S Colegio Tres (pgTAP 191)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role_type, school_id, is_active)
SELECT pg_temp.uid(p), r::user_role_type, s, true FROM (VALUES
  ('admin', 'admin', NULL::integer),
  ('docente', 'docente', 919101),
  ('directivo', 'equipo_directivo', 919101),
  ('docente', 'docente', 919103),
  ('directivo', 'equipo_directivo', 919103)) v(p, r, s);
INSERT INTO public.diseno_school_switch (school_id, enabled, enabled_at, enabled_by, created_at, updated_at)
VALUES (919101, true, '2026-12-01 12:00:00+00', pg_temp.uid('admin'),
        '2026-12-01 12:00:00+00', '2026-12-01 12:00:00+00');

-- ---------------------------------------------------------------------------
-- 0. Catalog
-- ---------------------------------------------------------------------------
SELECT has_table('public', 'diseno_school_switch', 'the table diseno_school_switch exists');
SELECT is(
  (SELECT array_agg(format('%s %s %s', attname, format_type(atttypid, atttypmod),
                           CASE WHEN attnotnull THEN 'not null' ELSE 'null' END) ORDER BY attnum)
     FROM pg_attribute
    WHERE attrelid = 'public.diseno_school_switch'::regclass AND attnum > 0 AND NOT attisdropped),
  ARRAY['school_id integer not null', 'enabled boolean not null',
        'enabled_at timestamp with time zone null', 'enabled_by uuid null',
        'disabled_at timestamp with time zone null', 'disabled_by uuid null',
        'created_at timestamp with time zone not null', 'updated_at timestamp with time zone not null'],
  'it has exactly its eight columns, with their types and nullability');
SELECT col_is_pk('public', 'diseno_school_switch', 'school_id', 'school_id is the primary key');
SELECT col_default_is('public', 'diseno_school_switch', 'enabled', 'false', 'enabled defaults to false');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_constraint
   WHERE conrelid = 'public.diseno_school_switch'::regclass AND contype = 'f'
     AND confrelid = 'public.schools'::regclass AND confdeltype = 'c'),
  'school_id references schools ON DELETE CASCADE');
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
    WHERE conrelid = 'public.diseno_school_switch'::regclass AND contype = 'f'
      AND confrelid = 'public.profiles'::regclass AND confdeltype = 'n'),
  2, 'enabled_by and disabled_by reference profiles ON DELETE SET NULL');
SELECT tests.rls_enabled('public', 'diseno_school_switch');
SELECT is(
  (SELECT array_agg(format('%s:%s:%s:%s', polname, polcmd, polpermissive, polroles::regrole[]::text) ORDER BY polname)
     FROM pg_policy WHERE polrelid = 'public.diseno_school_switch'::regclass),
  ARRAY['diseno_school_switch_admin_insert:a:t:{authenticated}',
        'diseno_school_switch_admin_select:r:t:{authenticated}',
        'diseno_school_switch_admin_update:w:t:{authenticated}',
        'forced_password_change_guard:*:f:{authenticated}'],
  'policies: admin SELECT, INSERT and UPDATE for authenticated, no DELETE, and the restrictive forced-password-change guard');
SELECT is(
  (SELECT array_agg(x ORDER BY x) FROM (
     SELECT format('%s:%s', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, a.privilege_type) AS x
       FROM pg_class c, aclexplode(c.relacl) a
      WHERE c.oid = 'public.diseno_school_switch'::regclass
        AND a.grantee IN (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)) g),
  ARRAY['authenticated:INSERT', 'authenticated:SELECT', 'authenticated:UPDATE'],
  'grants: authenticated SELECT, INSERT, UPDATE only; nothing for PUBLIC, anon or service_role; no DELETE or TRUNCATE');
SELECT is(pg_temp.effective_privileges('anon'), '{}'::text[],
  'effective privileges: anon holds none of SELECT, INSERT, UPDATE, DELETE, TRUNCATE');
SELECT is(pg_temp.effective_privileges('authenticated'), ARRAY['INSERT', 'SELECT', 'UPDATE'],
  'effective privileges: authenticated holds SELECT, INSERT, UPDATE only (no DELETE, no TRUNCATE)');
SELECT is(pg_temp.effective_privileges('service_role'), '{}'::text[],
  'effective privileges: service_role holds none of SELECT, INSERT, UPDATE, DELETE, TRUNCATE');
SELECT has_trigger('public', 'diseno_school_switch', 'trg_diseno_school_switch_updated_at',
  'the updated_at trigger is installed');

-- ---------------------------------------------------------------------------
-- 1. anon
-- ---------------------------------------------------------------------------
SELECT pg_temp.set_anon();
SELECT throws_ok('SELECT count(*) FROM public.diseno_school_switch', '42501', NULL,
  'anon: reading the switch is refused (no grant)');
SELECT throws_ok('INSERT INTO public.diseno_school_switch (school_id) VALUES (919102)', '42501', NULL,
  'anon: adding a switch row is refused (no grant)');
SELECT throws_ok('UPDATE public.diseno_school_switch SET enabled = false WHERE school_id = 919101', '42501', NULL,
  'anon: changing a switch row is refused (no grant)');
SELECT throws_ok('DELETE FROM public.diseno_school_switch WHERE school_id = 919101', '42501', NULL,
  'anon: deleting a switch row is refused (no grant)');
SELECT pg_temp.reset_auth();

-- ---------------------------------------------------------------------------
-- 2. A docente and an equipo directivo of the school itself
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('docente');
SELECT * FROM pg_temp.refused_checks('docente');
SELECT pg_temp.as_user('directivo');
SELECT * FROM pg_temp.refused_checks('equipo directivo');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT count(*) = 1 AND bool_and(school_id = 919101 AND enabled AND enabled_by = pg_temp.uid('admin'))
             FROM public.diseno_school_switch WHERE school_id IN (919101, 919102, 919103)),
  'after the refused writes the stored row is unchanged and no row was added');

-- ---------------------------------------------------------------------------
-- 3. An FNE admin
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('admin');
SELECT is(pg_temp.rows_seen(), 1, 'admin: reads the switch row');
SELECT is(pg_temp.exec_count('INSERT INTO public.diseno_school_switch (school_id) VALUES (919102)'),
  1, 'admin: adds a switch row');
SELECT is((SELECT enabled FROM public.diseno_school_switch WHERE school_id = 919102), false,
  'admin: a row added without a value starts switched off');
SELECT is(
  pg_temp.exec_count(format(
    'UPDATE public.diseno_school_switch SET enabled = true, enabled_at = now(), enabled_by = %L WHERE school_id = 919102',
    pg_temp.uid('admin'))),
  1, 'admin: switches a school on');
SELECT ok((SELECT enabled AND enabled_by = pg_temp.uid('admin') FROM public.diseno_school_switch WHERE school_id = 919102),
  'admin: reads back the change');
-- set_updated_at() sets updated_at to now(), the start of this transaction,
-- whatever the writer sends; S1's row was last written on 1 Dec 2026.
SELECT is((SELECT updated_at FROM public.diseno_school_switch WHERE school_id = 919101),
  '2026-12-01 12:00:00+00'::timestamptz, 'admin: S1 row carries its older updated_at before the change');
SELECT is(
  pg_temp.exec_count(format(
    'UPDATE public.diseno_school_switch SET enabled = false, disabled_at = now(), disabled_by = %L, updated_at = %L WHERE school_id = 919101',
    pg_temp.uid('admin'), '2026-12-01 12:00:00+00')),
  1, 'admin: switches S1 off');
SELECT ok((SELECT updated_at = now() AND created_at = '2026-12-01 12:00:00+00'::timestamptz
             FROM public.diseno_school_switch WHERE school_id = 919101),
  'admin: the change moved updated_at to now() (the trigger overrides the value sent) and left created_at');
SELECT throws_ok('INSERT INTO public.diseno_school_switch (school_id) VALUES (919101)', '23505', NULL,
  'admin: a second row for the same school is refused by the primary key');
SELECT throws_ok('DELETE FROM public.diseno_school_switch WHERE school_id = 919102', '42501', NULL,
  'admin: cannot delete a switch row');
SELECT pg_temp.reset_auth();
SELECT is((SELECT count(*)::int FROM public.diseno_school_switch WHERE school_id IN (919101, 919102)),
  2, 'after the refused delete both rows remain');

-- ---------------------------------------------------------------------------
-- 4. A school with a switch row can still be deleted, and the row goes with it
--    (as the FNE admin, through the schools row rules, as the admin page does)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('admin');
SELECT is(pg_temp.exec_count('DELETE FROM public.schools WHERE id = 919102'),
  1, 'admin: deletes a school that has a switch row');
SELECT pg_temp.reset_auth();
SELECT ok((SELECT array_agg(school_id ORDER BY school_id) = ARRAY[919101]
             FROM public.diseno_school_switch WHERE school_id IN (919101, 919102, 919103)),
  'the deleted school''s switch row is gone with it; the other school''s row remains');

SELECT * FROM finish();
ROLLBACK;
