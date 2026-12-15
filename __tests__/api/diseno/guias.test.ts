// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCipheriv, randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createMocks } from 'node-mocks-http';
import type { NextApiRequest, NextApiResponse } from 'next';
import handler from '@/pages/api/diseno/guias/[asset]';
import { guides, guideGroups } from '@/components/gestor-nuevo/diseno/guias/catalogo';

const read = vi.hoisted(() => vi.fn());
vi.mock('node:fs/promises', async (original) => ({ ...await original<typeof import('node:fs/promises')>(), readFile: read }));
const key = randomBytes(32);
const content = randomBytes(2048);
function sealed(name: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(name));
  const body = Buffer.concat([cipher.update(content), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}

const auth = vi.hoisted(() => ({
  requireVerifiedCaller: vi.fn(),
  createApiSupabaseClient: vi.fn(),
  createServiceRoleClient: vi.fn(),
  checkLegadosAccess: vi.fn(),
  readDisenoMenu: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => auth);
vi.mock('@/lib/diseno/legados', () => auth);
vi.mock('@/lib/diseno/inicio/reader', () => auth);

async function request(asset: string | string[], method = 'HEAD', range?: string) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    query: { asset }, method: method as 'GET' | 'HEAD', headers: range ? { range } : {},
  });
  await handler(req, res);
  return res;
}

describe('Private Diseño tutorial media', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('DISENO_GUIDES_KEY', key.toString('hex'));
    read.mockImplementation(async (file: string) => sealed(basename(file, '.gcm')));
    auth.requireVerifiedCaller.mockResolvedValue({ user: { id: 'viewer' } });
    auth.createApiSupabaseClient.mockResolvedValue({ session: 'local' });
    auth.readDisenoMenu.mockResolvedValue({ diseno: true, colegio: false, comunidad: false });
    auth.checkLegadosAccess.mockResolvedValue({ kind: 'none' });
  });

  afterEach(() => { vi.unstubAllEnvs(); });

  it('refuses missing keys, tampered data and a valid file substituted for another guide', async () => {
    vi.stubEnv('DISENO_GUIDES_KEY', '');
    expect((await request('05.mp4', 'GET')).statusCode).toBe(404);
    expect(read).not.toHaveBeenCalled();
    vi.stubEnv('DISENO_GUIDES_KEY', key.toString('hex'));
    const bad = sealed('D27-05.mp4');
    bad[30] ^= 1;
    read.mockResolvedValueOnce(bad).mockResolvedValueOnce(sealed('D27-06.mp4'));
    for (let i = 0; i < 2; i++) {
      expect((await request('05.mp4', 'GET', 'bytes=0-3')).statusCode).toBe(404);
    }
    const good = await request('05.mp4', 'GET', 'bytes=1-3');
    expect(good.statusCode).toBe(206);
    expect(good._getBuffer()).toEqual(content.subarray(1, 4));
  });

  it('keeps every file outside public and serves all 16 examples in both formats with Spanish text', async () => {
    const ids = guideGroups.flatMap(g => g.ids);
    expect(readdirSync('media/diseno')).toHaveLength(48);
    expect(ids).toHaveLength(16);
    expect(new Set(ids).size).toBe(16);
    for (const id of ids) {
      expect(guides[id].duration).toMatch(/^0:[0-5]\d$/);
      for (const ext of ['mp4', 'webm', 'vtt']) {
        const filename = id.slice(1) + '.' + ext;
        expect(existsSync('public/media/diseno/D27-' + filename)).toBe(false);
        expect(statSync('media/diseno/D27-' + filename + '.gcm').size).toBeGreaterThan(500);
        const res = await request(filename);
        expect(res.statusCode).toBe(200);
        expect(Number(res.getHeader('content-length'))).toBeGreaterThan(500);
        expect(res.getHeader('cache-control')).toBe('private, no-store');
        expect(res.getHeader('content-type')).toContain(ext === 'vtt' ? 'text/vtt' : 'video/' + ext);
      }
    }
    expect(auth.checkLegadosAccess).not.toHaveBeenCalled();
  });

  it('rejects requests before looking up media if the viewer has no session or no access', async () => {
    auth.requireVerifiedCaller.mockResolvedValueOnce({ user: null });
    expect((await request('05.mp4')).statusCode).toBe(404);
    expect(auth.readDisenoMenu).not.toHaveBeenCalled();
    auth.readDisenoMenu.mockResolvedValue({ diseno: false, colegio: false, comunidad: false });
    expect((await request('05.vtt')).statusCode).toBe(404);
    auth.checkLegadosAccess.mockResolvedValue({ kind: 'consultor', schoolIds: [1] });
    expect((await request('04.webm')).statusCode).toBe(200);
    auth.readDisenoMenu.mockResolvedValue(null);
    expect((await request('04.webm')).statusCode).toBe(404);
  });

  it('limits file names, methods and ranges', async () => {
    for (const asset of ['00.mp4', '17.mp4', '01.js', '../01.vtt', ['01.vtt']]) {
      expect((await request(asset)).statusCode).toBe(404);
    }
    expect((await request('01.mp4', 'POST')).statusCode).toBe(404);
    expect(auth.requireVerifiedCaller).not.toHaveBeenCalled();
    for (const range of ['bytes=6-1', 'bytes=0-1,3-5', 'bytes=-0', 'bytes=99999999-']) {
      const res = await request('01.mp4', 'GET', range);
      expect(res.statusCode).toBe(416);
      expect(res.getHeader('content-range')).toMatch(/^bytes \*\/\d+$/);
    }
  });
});
