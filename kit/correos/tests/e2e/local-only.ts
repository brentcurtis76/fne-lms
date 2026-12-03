/**
 * The browser tests' one guard: they write to the database with the service-role key (invented users, contacts, a
 * block), so they run against a LOCAL Supabase only. Never against a hosted project.
 *
 * `localSupabaseOrigin` accepts an address only when it is plainly a local stack: `http:`, host `127.0.0.1` or
 * `localhost`, a port, and nothing else (no user or password part, no path, no query, no fragment: a query or a
 * user part can steer a client elsewhere). The database client is then built from the origin this function
 * returns, never from the string it was given. `guardSelfCheck` proves, before anything connects, that the guard
 * refuses each bad shape below; a guard that cannot be shown to refuse is no guard.
 */

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);

/** The local stack's origin (`http://127.0.0.1:54321`), or null when the address is not plainly a local stack. */
export function localSupabaseOrigin(address: string | undefined): string | null {
  if (typeof address !== 'string' || address.trim() !== address || address === '') return null;
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:') return null;
  if (parsed.username !== '' || parsed.password !== '' || address.includes('@')) return null;
  if (address.includes('?') || address.includes('#') || parsed.search !== '' || parsed.hash !== '') return null;
  if (parsed.pathname !== '/' && parsed.pathname !== '') return null;
  if (!/^https?:\/\/[^/]+\/?$/.test(address)) return null;
  if (!LOCAL_HOSTS.has(parsed.hostname)) return null;
  if (!/^\d{2,5}$/.test(parsed.port)) return null;
  return `http://${parsed.hostname}:${parsed.port}`;
}

/** Each of these must be refused, or nothing runs. */
const MUST_REFUSE = [
  'https://abcdefghijklmnop.supabase.co',
  'http://abcdefghijklmnop.supabase.co',
  'https://127.0.0.1:54321',
  'http://127.0.0.1.example.org:54321',
  'http://localhost.example.org:54321',
  'http://otro.example.org@127.0.0.1:54321',
  'http://127.0.0.1:54321@otro.example.org',
  'http://127.0.0.1:54321?host=otro.example.org',
  'http://127.0.0.1:54321/#otro',
  'http://127.0.0.1:54321/rest/v1',
  'http://127.0.0.1',
  'http://192.0.2.1:54321',
  ' http://127.0.0.1:54321',
  '',
];

/** Throws when the guard accepts any address it must refuse, or refuses the plain local one. */
export function guardSelfCheck(): void {
  const accepted = MUST_REFUSE.filter((address) => localSupabaseOrigin(address) !== null);
  const plain = localSupabaseOrigin('http://127.0.0.1:54321');
  if (accepted.length > 0 || plain !== 'http://127.0.0.1:54321' || localSupabaseOrigin('http://localhost:54321/') !== 'http://localhost:54321') {
    throw new Error(`[correos-e2e] the local-only guard failed its self-check (${accepted.length} bad address(es) accepted).`);
  }
}

/** The local stack's origin from `NEXT_PUBLIC_SUPABASE_URL`; throws (nothing connects) when it is not local. */
export function localSupabaseOrThrow(address: string | undefined): string {
  guardSelfCheck();
  const origin = localSupabaseOrigin(address);
  if (!origin) {
    throw new Error(
      '[correos-e2e] refusing to run: NEXT_PUBLIC_SUPABASE_URL is not a local Supabase (http://127.0.0.1:<port> or http://localhost:<port>). These tests write invented rows with the service-role key; they never run against a hosted project.'
    );
  }
  return origin;
}
