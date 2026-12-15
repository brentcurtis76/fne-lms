import type { NextApiRequest, NextApiResponse } from 'next';
import { createDecipheriv } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApiSupabaseClient, createServiceRoleClient, requireVerifiedCaller } from '@/lib/api-auth';
import { readDisenoMenu } from '@/lib/diseno/inicio/reader';
import { checkLegadosAccess } from '@/lib/diseno/legados';
import { sendDisenoNotFound } from '@/lib/diseno/switch';

const types = { mp4: 'video/mp4', webm: 'video/webm', vtt: 'text/vtt; charset=utf-8' };

// Native players (including Safari) request explicit, open-ended and suffix byte ranges.
function range(header: string, size: number) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

// Each file is small (under 4 MiB). Authenticate the whole file before exposing any range.
// The package stores a 12-byte nonce, 16-byte tag and ciphertext, bound to the expected name.
async function readGuide(name: string) {
  const key = process.env.DISENO_GUIDES_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return null;
  const bytes = await readFile(join(process.cwd(), 'media', 'diseno', name + '.gcm'));
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(name));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
}

/** The library contains fictional, shared examples. No classroom IDs, role changes or public asset URLs. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const { asset } = req.query;
  const match = typeof asset === 'string' && /^(0[1-9]|1[0-6])\.(mp4|webm|vtt)$/.exec(asset);
  if (!match || (req.method !== 'GET' && req.method !== 'HEAD')) return sendDisenoNotFound(res);
  try {
    const caller = await requireVerifiedCaller(req, res);
    if (!caller.user) return sendDisenoNotFound(res);
    const sessionClient = await createApiSupabaseClient(req, res);
    const menu = await readDisenoMenu(sessionClient);
    if (!menu) return sendDisenoNotFound(res);
    // Report managers can have access to Legados alone, outside the three Diseño menu entries.
    if (!menu.diseno && !menu.comunidad && !menu.colegio) {
      const access = await checkLegadosAccess({
        userId: caller.user.id,
        sessionClient,
        serviceClient: createServiceRoleClient(),
      });
      if (access.kind === 'none') return sendDisenoNotFound(res);
    }
    const file = await readGuide('D27-' + match[0]);
    if (!file) return sendDisenoNotFound(res);
    const size = file.length;
    const header = req.method === 'GET' ? req.headers.range : undefined;
    const span = header ? range(header, size) : { start: 0, end: size - 1 };
    res.setHeader('Accept-Ranges', 'bytes');
    if (!span) {
      res.setHeader('Content-Range', 'bytes */' + size);
      return res.status(416).end();
    }
    res.setHeader('Content-Type', types[match[2] as keyof typeof types]);
    res.setHeader('Content-Length', span.end - span.start + 1);
    if (header) res.setHeader('Content-Range', 'bytes ' + span.start + '-' + span.end + '/' + size);
    res.status(header ? 206 : 200);
    if (req.method === 'HEAD') return res.end();
    return res.end(file.subarray(span.start, span.end + 1));
  } catch {
    // A missing file or failed authentication must never return partial plaintext.
    if (!res.headersSent && !res.destroyed) sendDisenoNotFound(res);
  }
}
