import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** The 32-byte key from GMAIL_TOKEN_KEY, or null when it is missing or the wrong length. */
export function tokenKey(): Buffer | null {
  const raw = (process.env.GMAIL_TOKEN_KEY || '').trim();
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  return key.length === 32 ? key : null;
}

/** AES-256-GCM. `context` (such as the user id) must be the same to open it, so a value cannot be moved to another user. */
export function seal(text: string, context: string): string {
  const key = tokenKey();
  if (!key) throw new Error('GMAIL_TOKEN_KEY is missing or is not 32 bytes in base64.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(context, 'utf8'));
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')}`;
}

/** The original text, or null when the value was changed, belongs to someone else or used another key. */
export function open(sealed: string, context: string): string | null {
  const key = tokenKey();
  if (!key || !sealed.startsWith('v1.')) return null;
  const raw = Buffer.from(sealed.slice(3), 'base64url');
  if (raw.length < 28) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
