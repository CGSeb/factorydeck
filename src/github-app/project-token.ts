import type { Database } from '../db/client.ts';
import { missingTokenMessage } from '../git-host/types.ts';
import type { Transaction } from '../db/transaction.ts';
import {
  type OpenedToken,
  type StoredToken,
  type TokenRow,
  appToken,
  defaultTokenOf,
  effectiveToken,
  openToken,
  usesGithubApp,
} from '../team/effective-token.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { GithubAppTokens } from './service.ts';

type Reader = Database | Transaction;

export async function resolveToken(
  db: Reader,
  row: TokenRow,
  app: GithubAppTokens | undefined,
): Promise<StoredToken | undefined> {
  if (app === undefined) return effectiveToken({ ...row, appRemovals: null });
  if (!usesGithubApp(row)) return effectiveToken(row);
  const found = await app.lookup(db, row.remote);
  if (found.status === 'installed') return appToken(row);
  if (found.status === 'failed') return appToken(row, found.error);
  return defaultTokenOf(row);
}

export async function openStoredToken(
  db: Reader,
  {
    key,
    app,
    name,
  }: {
    key: SecretKey;
    app: GithubAppTokens | undefined;
    name: string;
  },
  stored: StoredToken,
): Promise<OpenedToken> {
  if (stored.source !== 'app') return openToken(key, stored);
  if (stored.failure !== null) return { ok: false, error: stored.failure };
  const minted =
    app === undefined
      ? ({ status: 'not-installed' } as const)
      : await app.token(db, stored.remote);
  if (minted.status === 'ok') return { ok: true, token: minted.token };
  if (minted.status === 'failed') return { ok: false, error: minted.error };
  if (stored.fallback !== undefined) return openToken(key, stored.fallback);
  return { ok: false, error: missingTokenMessage({ name }) };
}
