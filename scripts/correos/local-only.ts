/**
 * Correos proof scripts: the one local-only guard shared by `prueba-envio.ts` (release 3) and `prueba-abtest.ts`
 * (release 4). Moved here in release 5 from `prueba-abtest.ts`, unchanged; `prueba-envio.ts` had a weaker guard
 * (it compared the host and port of the address string, so a query string could send the client elsewhere).
 *
 * A proof runs only against the local stand "correos" (API http://127.0.0.1:57721, database 127.0.0.1:57722).
 * The database clients are built from the explicit fields `localDbParams` returns, never from the address string.
 * Each script calls `guardSelfCheck()` before it reads or connects to anything, then `localStandOrExit(env, ...)`.
 *
 * Release 5, send-back 1: the same closing as the kit's `compare-schema.sh`. A `%` after the credentials (in the
 * host, port or database) is refused, the database name must be plain (letters, digits, `_`, `-`), and the stand
 * check refuses to go on while `PGHOST`, `PGHOSTADDR` or `PGSERVICE` is set in the process environment (the `pg`
 * client is given the host explicitly and does not read the last two, but a psql or libpq tool started from the
 * same shell would, and a hostaddr wins over the host).
 */

export const ALLOWED_API = 'http://127.0.0.1:57721';
export const ALLOWED_DB_HOST = '127.0.0.1';
export const ALLOWED_DB_PORT = '57722';

export type DbParams = { host: string; port: number; user: string; password: string; database: string };

/**
 * The database URL's connection fields, or null when the URL is not plainly the local stand. A URL that carries a
 * query string or a fragment is refused outright (a query can override the host or the port the client connects
 * to), and the clients are built from these explicit fields, never from the string.
 */
export function localDbParams(url: string | undefined): DbParams | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') return null;
  if (url.includes('?') || url.includes('#') || parsed.search !== '' || parsed.hash !== '') return null;
  // After the credentials (which may hold an encoded password), no percent sign: a plain local address needs none.
  if (url.slice(url.lastIndexOf('@') + 1).includes('%')) return null;
  if (parsed.hostname !== ALLOWED_DB_HOST || parsed.port !== ALLOWED_DB_PORT) return null;
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const user = decodeURIComponent(parsed.username);
  if (!/^[A-Za-z0-9_-]+$/.test(database) || !user) return null;
  return { host: ALLOWED_DB_HOST, port: Number(ALLOWED_DB_PORT), user, password: decodeURIComponent(parsed.password), database };
}

/**
 * The guard's self-check, before anything is read or connected: these must all be refused, or the process ends
 * (exit 2). The samples carry a user but no password (the guard accepts an empty password), so no credential
 * appears in this file.
 */
export function guardSelfCheck(): void {
  const mustRefuse = [
    'postgresql://postgres@127.0.0.1:57722/postgres?host=otro.example.invalid&port=5432',
    'postgresql://postgres@otro.example.invalid:57722/postgres',
    'postgresql://postgres@127.0.0.1:5432/postgres',
    'postgresql://postgres@127.0.0.1:57722/postgres?hostaddr=192.0.2.1',
    'postgresql://postgres@127.0.0.1:57722/postgres?service=otro',
    'postgresql://postgres@127.0.0.1:57722/postgres?%68ost=otro.example.invalid',
    'postgresql://postgres@%31%32%37.0.0.1:57722/postgres',
    'postgresql://postgres@127.0.0.1:57722/postgres%3Fhost%3Dotro.example.invalid',
  ];
  const accepted = mustRefuse.filter((url) => localDbParams(url) !== null);
  const plain = localDbParams('postgresql://postgres@127.0.0.1:57722/postgres');
  if (accepted.length > 0 || !plain || plain.host !== ALLOWED_DB_HOST || plain.port !== Number(ALLOWED_DB_PORT)) {
    console.error(`Guard self-check failed: ${accepted.length} URL(s) that are not the local stand were accepted.`);
    process.exit(2);
  }
  console.log(`Guard self-check: ${mustRefuse.length} URLs that are not plainly the local stand refused (query override, encoded parameter, encoded host or database, other host, other port, hostaddr, service).`);
}

/** Connection settings of the environment that can steer a libpq client away from the host it was given. */
export const PG_OVERRIDES = ['PGHOST', 'PGHOSTADDR', 'PGSERVICE'] as const;

/**
 * The stand's API address, service-role key and database fields from its `ci.env` values; anything that is not
 * plainly the local stand, or a libpq override in the process environment, ends the process (exit 2) before a
 * client is made.
 */
export function localStandOrExit(
  env: Record<string, string | undefined>,
  processEnv: Record<string, string | undefined> = process.env
): { api: string; serviceKey: string; db: DbParams } {
  const override = PG_OVERRIDES.find((name) => processEnv[name] !== undefined);
  if (override) {
    console.error(`Refusing: ${override} is set in the environment; unset it (it can steer a database client to another server).`);
    process.exit(2);
  }
  const api = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const db = localDbParams(env.SUPABASE_DB_URL);
  if (api !== ALLOWED_API || !db || !serviceKey) {
    console.error('Refusing: this proof runs only against the local stand "correos" (127.0.0.1:57721 / :57722).');
    process.exit(2);
  }
  return { api, serviceKey, db };
}
