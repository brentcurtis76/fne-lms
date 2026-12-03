/**
 * Release 5: the proof scripts' shared local-only guard (`scripts/correos/local-only.ts`). Nothing connects;
 * the samples carry no password.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardSelfCheck, localDbParams, localStandOrExit } from '../../scripts/correos/local-only';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the local-only guard of the Correos proof scripts', () => {
  it('the plain local stand address: its explicit fields', () => {
    expect(localDbParams('postgresql://postgres@127.0.0.1:57722/postgres')).toEqual({ host: '127.0.0.1', port: 57722, user: 'postgres', password: '', database: 'postgres' });
  });

  it('a query string, a fragment, another host, port or protocol: refused', () => {
    for (const url of [
      'postgresql://postgres@127.0.0.1:57722/postgres?host=otro.example.invalid&port=5432',
      'postgresql://postgres@127.0.0.1:57722/postgres?',
      'postgresql://postgres@127.0.0.1:57722/postgres#x',
      'postgresql://postgres@otro.example.invalid:57722/postgres',
      'postgresql://postgres@127.0.0.1:5432/postgres',
      'mysql://postgres@127.0.0.1:57722/postgres',
      'postgresql://127.0.0.1:57722/postgres',
      'no es una dirección',
      undefined,
    ]) {
      expect(localDbParams(url)).toBeNull();
    }
  });

  it('the self-check passes without ending the process', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    guardSelfCheck();
    expect(exit).not.toHaveBeenCalled();
  });

  it('the stand check ends the process on any other API or database, and answers the fields on the stand', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(((code: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stand = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:57721', SUPABASE_SERVICE_ROLE_KEY: 'clave-inventada', SUPABASE_DB_URL: 'postgresql://postgres@127.0.0.1:57722/postgres' };
    expect(localStandOrExit(stand).db.port).toBe(57722);
    expect(() => localStandOrExit({ ...stand, SUPABASE_DB_URL: `${stand.SUPABASE_DB_URL}?host=otro.example.invalid` })).toThrow('exit 2');
    expect(() => localStandOrExit({ ...stand, NEXT_PUBLIC_SUPABASE_URL: 'https://otro.example.invalid' })).toThrow('exit 2');
    expect(() => localStandOrExit({ ...stand, SUPABASE_SERVICE_ROLE_KEY: '' })).toThrow('exit 2');
    expect(exit).toHaveBeenCalledTimes(3);
  });
});
