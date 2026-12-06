import { eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { defaultGitHostToken, project } from '../db/schema.ts';
import {
  type DefaultTokenHost,
  defaultTokenHost,
} from './default-git-host-token.ts';
import { NO_SECRET_KEY, hostOf } from './git-host-kind.ts';
import {
  type SecretKey,
  decryptDefaultToken,
  decryptToken,
} from './token-cipher.ts';

export const TOKEN_UNREADABLE = 'Token cannot be decrypted: set it again';
export const DEFAULT_TOKEN_UNREADABLE =
  'Default token cannot be decrypted: set it again';

export type TokenSource = 'project' | 'default';

export type StoredToken =
  | { source: 'project'; projectId: number; ciphertext: string }
  | {
      source: 'default';
      host: DefaultTokenHost;
      ciphertext: string;
      removals: number;
    };

export interface TokenRow {
  id: number;
  remote: string;
  ciphertext: string | null;
  defaultCiphertext: string | null;
  defaultRemovals: number | null;
}

export const remoteHost = sql<string>`split_part(${project.remote}, '/', 1)`;

export const defaultTokenOfProject = eq(defaultGitHostToken.host, remoteHost);

export const defaultTokenColumns = {
  defaultCiphertext: defaultGitHostToken.tokenCiphertext,
  defaultRemovals: defaultGitHostToken.removals,
};

export const hasEffectiveToken = sql<boolean>`(${project.tokenCiphertext} is not null or exists (select 1 from ${defaultGitHostToken} where ${defaultGitHostToken.host} = ${remoteHost} and ${defaultGitHostToken.tokenCiphertext} is not null))`;

export function effectiveToken(row: TokenRow): StoredToken | undefined {
  if (row.ciphertext !== null) {
    return {
      source: 'project',
      projectId: row.id,
      ciphertext: row.ciphertext,
    };
  }
  const host = defaultTokenHost(hostOf(row.remote));
  if (host === undefined || row.defaultCiphertext === null) return undefined;
  return {
    source: 'default',
    host,
    ciphertext: row.defaultCiphertext,
    removals: row.defaultRemovals ?? 0,
  };
}

export type OpenedToken =
  { ok: true; token: string } | { ok: false; error: string };

export function openToken(key: SecretKey, stored: StoredToken): OpenedToken {
  if (key.status !== 'ok') return { ok: false, error: NO_SECRET_KEY };
  const token =
    stored.source === 'project'
      ? decryptToken(key.key, stored.projectId, stored.ciphertext)
      : decryptDefaultToken(key.key, stored.host, stored.ciphertext);
  if (token !== undefined) return { ok: true, token };
  return {
    ok: false,
    error:
      stored.source === 'project' ? TOKEN_UNREADABLE : DEFAULT_TOKEN_UNREADABLE,
  };
}

export interface DefaultRemovals {
  host: DefaultTokenHost;
  removals: number;
}

export async function sameDefaultRemovals(
  db: Pick<Database, 'select'>,
  expected: DefaultRemovals | undefined,
): Promise<boolean> {
  if (expected === undefined) return true;
  const [found] = await db
    .select({ removals: defaultGitHostToken.removals })
    .from(defaultGitHostToken)
    .where(eq(defaultGitHostToken.host, expected.host));
  return (found?.removals ?? 0) === expected.removals;
}
