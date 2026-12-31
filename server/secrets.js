import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { keyText } from './apple.js';

/** The secret that a phone keeps after signing in, and the only form of it that the database may hold. */
export const newSecret = () => randomBytes(32).toString('base64url');
export const hash = (secret) => createHash('sha256').update(secret).digest('hex');

// Made from the Apple key, which is only in Vercel's settings. If the Apple key is ever replaced,
// tokens saved before that can't be read any more. Accounts can still be deleted then, but not unlinked at Apple.
const encryptionKey = () => Buffer.from(hkdfSync('sha256', keyText(process.env.APPLE_PRIVATE_KEY), '', 'nadrah apple token', 32));

export function encrypt(text) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function decrypt(saved) {
  const bytes = Buffer.from(saved, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12)).setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
}
