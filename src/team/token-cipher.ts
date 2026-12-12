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

function projectData(projectId: number): string {
  return `project:${String(projectId)}`;
}

function defaultData(host: string): string {
  return `default:${host}`;
}

export function encryptToken(
  key: Buffer,
  projectId: number,
  token: string,
): string {
  return encrypt(key, projectData(projectId), token);
}

export function encryptDefaultToken(
  key: Buffer,
  host: string,
  token: string,
): string {
  return encrypt(key, defaultData(host), token);
}

export function decryptToken(
  key: Buffer,
  projectId: number,
  stored: string,
): string | undefined {
  return decrypt(key, projectData(projectId), stored);
}

export function decryptDefaultToken(
  key: Buffer,
  host: string,
  stored: string,
): string | undefined {
  return decrypt(key, defaultData(host), stored);
}

function connectionData(connectionId: number): string {
  return `connection:${String(connectionId)}`;
}

export function encryptConnectionToken(
  key: Buffer,
  connectionId: number,
  token: string,
): string {
  return encrypt(key, connectionData(connectionId), token);
}

export function decryptConnectionToken(
  key: Buffer,
  connectionId: number,
  stored: string,
): string | undefined {
  return decrypt(key, connectionData(connectionId), stored);
}

export type GithubAppSecret = 'key' | 'secret';

function githubAppData(secret: GithubAppSecret): string {
  return `github-app:github.com:${secret}`;
}

export function encryptGithubAppSecret(
  key: Buffer,
  secret: GithubAppSecret,
  value: string,
): string {
  return encrypt(key, githubAppData(secret), value);
}

export function decryptGithubAppSecret(
  key: Buffer,
  secret: GithubAppSecret,
  stored: string,
): string | undefined {
  return decrypt(key, githubAppData(secret), stored);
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

function projectTrackerData(projectId: number): string {
  return `project-tracker:${String(projectId)}`;
}

export function encryptProjectTrackerToken(
  key: Buffer,
  projectId: number,
  token: string,
): string {
  return encrypt(key, projectTrackerData(projectId), token);
}

export function decryptProjectTrackerToken(
  key: Buffer,
  projectId: number,
  stored: string,
): string | undefined {
  return decrypt(key, projectTrackerData(projectId), stored);
}

function webhookData(projectId: number): string {
  return `notification-webhook:${String(projectId)}`;
}

export function encryptWebhookUrl(
  key: Buffer,
  projectId: number,
  url: string,
): string {
  return encrypt(key, webhookData(projectId), url);
}

export function decryptWebhookUrl(
  key: Buffer,
  projectId: number,
  stored: string,
): string | undefined {
  return decrypt(key, webhookData(projectId), stored);
}
