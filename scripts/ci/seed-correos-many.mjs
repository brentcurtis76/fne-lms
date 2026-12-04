#!/usr/bin/env node
/**
 * Correos release 6, size proofs: put N invented platform users into a LOCAL database, fast, and take them out
 * again. Never against anything but a local database.
 *
 * What it writes (all invented, Ley 21.719):
 *   - two invented client schools, ids 990601 «Colegio Inventado Carga Norte» and 990602 «Colegio Inventado Carga
 *     Sur» (tenant_kind 'client');
 *   - N profiles (1 <= N <= 50,000) with ids c0aa0000-0000-4000-8000-<12 hex digits of the number>, addresses
 *     carga-correos-<number>@example.test (RFC 2606 reserved domain), first name from a short list, last name
 *     «Carga <number>», profile school = the role's school;
 *   - one ACTIVE user_roles row each, ids c0aa0001-0000-4000-8000-<same digits>; person number n has the role
 *     number n % 6 of docente, docente, docente, equipo_directivo, lider_comunidad, consultor, and the school
 *     number floor(n / 6) % 2 (Norte, then Sur, six people at a time), so every role is found in both schools
 *     (with the school chosen by n % 2, as before, school and role never mixed: a role sat in one school only).
 *     A database seeded before this change keeps its old schools (ON CONFLICT DO NOTHING): run --remove first.
 * Three bulk INSERT … SELECT FROM generate_series statements in one transaction; nothing is written one person at
 * a time. Running it again with the same or a smaller N adds nothing (ON CONFLICT DO NOTHING); with a larger N it
 * adds the missing ones.
 *
 * --remove takes out every profile and role in those two id ranges, and the two schools when nothing else uses
 * them. It does NOT touch Correos' own tables: contacts made by adding these people to a list stay (their
 * addresses all match carga-correos-%@example.test); the script says how many there are.
 *
 * USAGE (the local stack must already be running; this script starts nothing)
 *   node scripts/ci/seed-correos-many.mjs --count 5000
 *   node scripts/ci/seed-correos-many.mjs --remove
 *
 * DATABASE. SUPABASE_DB_URL, else DATABASE_URL, else postgresql://postgres:postgres@127.0.0.1:54322/postgres (the
 * local stack's default). The host must be 127.0.0.1 or localhost, or the script stops before connecting.
 *
 * Exit 0 = done, 1 = refused or failed (a plain message says which and why).
 */
import pg from 'pg';

const { Client } = pg;

const DEFAULT_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const MAX_PEOPLE = 50_000;

const PROFILE_PREFIX = 'c0aa0000-0000-4000-8000-';
const ROLE_PREFIX = 'c0aa0001-0000-4000-8000-';
const SCHOOLS = [
  { id: 990601, name: 'Colegio Inventado Carga Norte' },
  { id: 990602, name: 'Colegio Inventado Carga Sur' },
];
const ROLE_CYCLE = ['docente', 'docente', 'docente', 'equipo_directivo', 'lider_comunidad', 'consultor'];
const FIRST_NAMES = ['Ana', 'Benito', 'Carla', 'Diego', 'Elena', 'Fabián', 'Gloria', 'Héctor', 'Inés', 'Julio'];

function stop(message) {
  console.error(`[seed-correos-many] NO SE HIZO NADA. ${message}`);
  process.exit(1);
}

function readArgs(argv) {
  const remove = argv.includes('--remove');
  const at = argv.indexOf('--count');
  if (remove && at !== -1) stop('Use either --count N or --remove, not both.');
  if (remove) return { remove: true, count: 0 };
  if (at === -1) stop('Say how many people to add: --count N (1 to 50000), or --remove to take them out.');
  const raw = argv[at + 1];
  const count = Number(raw);
  if (!/^\d+$/.test(raw ?? '') || !Number.isSafeInteger(count) || count < 1 || count > MAX_PEOPLE) {
    stop(`--count must be a whole number from 1 to ${MAX_PEOPLE}; it was "${raw ?? ''}".`);
  }
  return { remove: false, count };
}

function localUrl() {
  const url = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || DEFAULT_URL;
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    stop('The database address (SUPABASE_DB_URL / DATABASE_URL) is not a valid URL.');
  }
  if (!LOCAL_HOSTS.has(host)) {
    stop(`The database address points to "${host}". This script only runs against a local database (127.0.0.1 or localhost).`);
  }
  return url;
}

const range = (prefix) => [`${prefix}000000000000`, `${prefix}ffffffffffff`];

async function seed(client, count) {
  await client.query('BEGIN');
  for (const school of SCHOOLS) {
    const { rows } = await client.query('SELECT name FROM public.schools WHERE id = $1', [school.id]);
    if (rows.length > 0 && rows[0].name !== school.name) {
      throw new Error(`school ${school.id} already exists with another name ("${rows[0].name}"); it is not ours, so nothing was changed`);
    }
    if (rows.length === 0) {
      await client.query("INSERT INTO public.schools (id, name, has_generations, tenant_kind) VALUES ($1, $2, false, 'client')", [school.id, school.name]);
    }
  }

  const profiles = await client.query(
    `INSERT INTO public.profiles (id, email, first_name, last_name, name, school_id, approval_status)
     SELECT ($1::text || lpad(to_hex(g), 12, '0'))::uuid,
            'carga-correos-' || lpad(g::text, 5, '0') || '@example.test',
            ($2::text[])[1 + (g % array_length($2::text[], 1))],
            'Carga ' || lpad(g::text, 5, '0'),
            NULL,
            CASE WHEN (g / 6) % 2 = 0 THEN $3::int ELSE $4::int END,
            'approved'
       FROM generate_series(1, $5::int) AS g
     ON CONFLICT (id) DO NOTHING`,
    [PROFILE_PREFIX, FIRST_NAMES, SCHOOLS[0].id, SCHOOLS[1].id, count]
  );

  const roles = await client.query(
    `INSERT INTO public.user_roles (id, user_id, role_type, school_id, is_active)
     SELECT ($1::text || lpad(to_hex(g), 12, '0'))::uuid,
            ($2::text || lpad(to_hex(g), 12, '0'))::uuid,
            (($3::text[])[1 + (g % array_length($3::text[], 1))])::public.user_role_type,
            CASE WHEN (g / 6) % 2 = 0 THEN $4::int ELSE $5::int END,
            true
       FROM generate_series(1, $6::int) AS g
     ON CONFLICT (id) DO NOTHING`,
    [ROLE_PREFIX, PROFILE_PREFIX, ROLE_CYCLE, SCHOOLS[0].id, SCHOOLS[1].id, count]
  );
  await client.query('COMMIT');
  return { profiles: profiles.rowCount, roles: roles.rowCount };
}

async function remove(client) {
  await client.query('BEGIN');
  const [roleLow, roleHigh] = range(ROLE_PREFIX);
  const [profileLow, profileHigh] = range(PROFILE_PREFIX);
  const roles = await client.query('DELETE FROM public.user_roles WHERE id BETWEEN $1::uuid AND $2::uuid', [roleLow, roleHigh]);
  const profiles = await client.query('DELETE FROM public.profiles WHERE id BETWEEN $1::uuid AND $2::uuid', [profileLow, profileHigh]);
  const keptSchools = [];
  let schools = 0;
  for (const school of SCHOOLS) {
    const { rows } = await client.query(
      `SELECT (SELECT count(*) FROM public.user_roles WHERE school_id = $1)::int AS roles,
              (SELECT count(*) FROM public.profiles WHERE school_id = $1)::int AS profiles`,
      [school.id]
    );
    if (rows[0].roles > 0 || rows[0].profiles > 0) {
      keptSchools.push(school.id);
      continue;
    }
    const deleted = await client.query('DELETE FROM public.schools WHERE id = $1 AND name = $2', [school.id, school.name]);
    schools += deleted.rowCount;
  }
  await client.query('COMMIT');
  const { rows } = await client.query("SELECT count(*)::int AS n FROM public.email_contacts WHERE email ILIKE 'carga-correos-%@example.test'");
  return { roles: roles.rowCount, profiles: profiles.rowCount, schools, keptSchools, contactsLeft: rows[0].n };
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const url = localUrl();
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
  } catch (error) {
    stop(`Could not connect to the local database (${error.message}). Is the local stack running?`);
  }
  const started = Date.now();
  try {
    await client.query('SET statement_timeout = 0');
    if (args.remove) {
      const result = await remove(client);
      console.log(`[seed-correos-many] removed ${result.profiles} people, ${result.roles} roles, ${result.schools} schools in ${Date.now() - started} ms.`);
      if (result.keptSchools.length > 0) console.log(`[seed-correos-many] kept school(s) ${result.keptSchools.join(', ')}: something else still uses them.`);
      if (result.contactsLeft > 0) {
        console.log(`[seed-correos-many] ${result.contactsLeft} Correos contact(s) made from these people stay (carga-correos-%@example.test); this script does not touch Correos' tables.`);
      }
    } else {
      const result = await seed(client, args.count);
      console.log(`[seed-correos-many] ${args.count} invented people asked: ${result.profiles} profiles and ${result.roles} roles added (the rest were there already) in ${Date.now() - started} ms.`);
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    stop(`The database refused it, and everything of this run was rolled back: ${error.message}`);
  } finally {
    await client.end().catch(() => {});
  }
}

main();
