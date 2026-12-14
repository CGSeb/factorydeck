import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';

export type SecretKey =
  { status: 'ok'; key: Buffer } | { status: 'missing' } | { status: 'invalid' };

const STANDARD_BASE64 =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function secretKey(value: string | undefined): SecretKey {
  const trimmed = value?.trim() ?? '';
  if (trimmed === '') return { status: 'missing' };
  if (!STANDARD_BASE64.test(trimmed)) return { status: 'invalid' };
  const key = Buffer.from(trimmed, 'base64');
  return key.length === KEY_BYTES
    ? { status: 'ok', key }
    : { status: 'invalid' };
}

export type GithubAppSecret = 'key' | 'secret';

/**
 * What a secret belongs to. Its associated data binds each ciphertext to that
 * owner, so a value stored for one scope never decrypts under another.
 */
export type SecretScope =
  | { kind: 'project'; projectId: number }
  | { kind: 'default'; host: string }
  | { kind: 'connection'; connectionId: number }
  | { kind: 'github-app'; secret: GithubAppSecret }
  | { kind: 'project-tracker'; projectId: number }
  | { kind: 'notification-webhook'; projectId: number };

/**
 * The AES-GCM associated data of a scope. Every stored secret depends on these
 * exact strings: changing one makes the secrets of that scope unreadable.
 */
function associatedData(scope: SecretScope): string {
  switch (scope.kind) {
    case 'project':
      return `project:${String(scope.projectId)}`;
    case 'default':
      return `default:${scope.host}`;
    case 'connection':
      return `connection:${String(scope.connectionId)}`;
    case 'github-app':
      return `github-app:github.com:${scope.secret}`;
    case 'project-tracker':
      return `project-tracker:${String(scope.projectId)}`;
    case 'notification-webhook':
      return `notification-webhook:${String(scope.projectId)}`;
  }
}

export function encryptSecret(
  key: Buffer,
  scope: SecretScope,
  value: string,
): string {
  return encrypt(key, associatedData(scope), value);
}

export function decryptSecret(
  key: Buffer,
  scope: SecretScope,
  stored: string,
): string | undefined {
  return decrypt(key, associatedData(scope), stored);
}

function encrypt(key: Buffer, data: string, token: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(data, 'utf8'));
  const ciphertext = Buffer.concat([
    cipher.update(token, 'utf8'),
    cipher.final(),
  ]);
  return [
    VERSION,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

const BASE64URL = /^[A-Za-z0-9_-]*$/;

function decrypt(
  key: Buffer,
  data: string,
  stored: string,
): string | undefined {
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) return undefined;
  const [, ivText = '', tagText = '', ciphertextText = ''] = parts;
  if (
    ![ivText, tagText, ciphertextText].every((part) => BASE64URL.test(part))
  ) {
    return undefined;
  }
  const iv = Buffer.from(ivText, 'base64url');
  const tag = Buffer.from(tagText, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) return undefined;
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(data, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return undefined;
  }
}
