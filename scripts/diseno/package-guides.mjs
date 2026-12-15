// Offline release step. Keep the input folder and the production key outside the checkout.
// With DISENO_GUIDES_KEY supplied privately, run node scripts/diseno/package-guides.mjs /path/to/source.
import { createCipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const key = process.env.DISENO_GUIDES_KEY;
if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new Error('Expected a dedicated 256-bit guide key');
const source = resolve(process.argv[2] || '.');
if (source === process.cwd() || source.startsWith(process.cwd() + sep)) throw new Error('Use a private source directory outside this repo');
const dir = join(process.cwd(), 'media', 'diseno');
mkdirSync(dir, { recursive: true });
for (let number = 1; number <= 16; number++) {
  for (const extension of ['mp4', 'webm', 'vtt']) {
    const name = 'D27-' + String(number).padStart(2, '0') + '.' + extension;
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), nonce);
    cipher.setAAD(Buffer.from(name));
    const encrypted = Buffer.concat([cipher.update(readFileSync(join(source, name))), cipher.final()]);
    writeFileSync(join(dir, name + '.gcm'), Buffer.concat([nonce, cipher.getAuthTag(), encrypted]));
  }
}
