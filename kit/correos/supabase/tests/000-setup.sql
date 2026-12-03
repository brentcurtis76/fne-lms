-- =============================================================================
-- 000-setup.sql: pgTAP and the one test helper the Correos kit tests use.
--
-- Runs first (alphabetical order) under `supabase test db`. NO rollback here:
-- the helper must persist for every later test file in this directory.
--
-- tests.rls_enabled(schema, table) has the signature of basejump's
-- supabase-test-helpers; if the host already installs those helpers, this file
-- replaces the function with an equivalent one.
-- =============================================================================

create extension if not exists pgtap;

create schema if not exists tests;

-- ---------------------------------------------------------------------------
-- tests.rls_enabled(schema, table): TAP assertion, one table has RLS on
-- ---------------------------------------------------------------------------
create or replace function tests.rls_enabled(testing_schema text, testing_table text)
returns text as $$
  select is(
    (select count(*)::integer
       from pg_class pc
       join pg_namespace pn on pn.oid = pc.relnamespace
      where pn.nspname = rls_enabled.testing_schema
        and pc.relname = rls_enabled.testing_table
        and pc.relkind in ('r', 'p')  -- ordinary and partitioned tables
        and pc.relrowsecurity),
    1,
    'Row level security is enabled on ' || testing_schema || '.' || testing_table
  );
$$ language sql;

-- Self-verification of the setup itself (valid TAP output, no rollback)
select plan(2);
select has_extension('pgtap', 'pgTAP is installed');
select has_schema('tests', 'the test helper schema is present');
select * from finish();
