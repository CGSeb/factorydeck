import { afterEach, beforeEach } from 'vitest';
import type { Database } from '../db/client.ts';
import { githubAppRepository } from '../db/schema.ts';
import { githubRequest } from '../github-app/api.ts';
import { openStoredToken, resolveToken } from '../github-app/project-token.ts';
import {
  type GithubAppTokens,
  githubAppTokens,
} from '../github-app/service.ts';
import type { OpenedToken, TokenRow } from '../team/effective-token.ts';
import { secretKey, encryptSecret } from '../team/token-cipher.ts';
import { type FakeGithubApi, fakeGithubApi } from './github-app.ts';
import { createTestDatabase } from './postgres.ts';

export const KEY_TEXT = Buffer.alloc(32, 3).toString('base64');
export const KEY = Buffer.from(KEY_TEXT, 'base64');
export const REMOTE = 'github.com/example-org/shop';
export const LOOKUP = '/repos/example-org/shop/installation';
export const START = new Date('2026-03-12T10:00:00.000Z');
export const LATER = '2026-03-12T11:00:00Z';
export const DEFAULT_CIPHERTEXT = encryptSecret(
  KEY,
  { kind: 'default', host: 'github.com' },
  'default-token',
);

export function mintPath(id: number): string {
  return `/app/installations/${String(id)}/access_tokens`;
}

export function row(values: Partial<TokenRow> = {}): TokenRow {
  return {
    id: 7,
    remote: REMOTE,
    ciphertext: null,
    defaultCiphertext: null,
    defaultRemovals: null,
    appRemovals: 0,
    appInstalled: false,
    ...values,
  };
}

export function withDefault(): Partial<TokenRow> {
  return { defaultCiphertext: DEFAULT_CIPHERTEXT, defaultRemovals: 3 };
}

export interface AppTokensTest {
  readonly db: Database;
  readonly api: FakeGithubApi;
  clock: Date;
  service: (key?: string) => GithubAppTokens;
  opened: (
    app: GithubAppTokens,
    values?: Partial<TokenRow>,
  ) => Promise<OpenedToken | undefined>;
  repositoryRows: () => Promise<
    { remote: string; installationId: number | null; checkedAt: Date }[]
  >;
}

export function useAppTokens(): AppTokensTest {
  let current:
    | { db: Database; close: () => Promise<void>; api: FakeGithubApi }
    | undefined;
  const now = () => {
    if (current === undefined) throw new Error('No app tokens test yet');
    return current;
  };
  beforeEach(async () => {
    current = { ...(await createTestDatabase()), api: fakeGithubApi() };
    test.clock = START;
  });
  afterEach(async () => {
    await now().close();
    current = undefined;
  });
  const test: AppTokensTest = {
    get db() {
      return now().db;
    },
    get api() {
      return now().api;
    },
    clock: START,
    service: (key = KEY_TEXT) =>
      githubAppTokens({
        secretKey: secretKey(key),
        request: githubRequest({
          base: 'https://api.github.test',
          transport: now().api.transport,
        }),
        now: () => test.clock,
      }),
    opened: async (app, values = {}) => {
      const stored = await resolveToken(now().db, row(values), app);
      if (stored === undefined) return undefined;
      return openStoredToken(
        now().db,
        { key: secretKey(KEY_TEXT), app, name: 'Shop' },
        stored,
      );
    },
    repositoryRows: () =>
      now()
        .db.select({
          remote: githubAppRepository.remote,
          installationId: githubAppRepository.installationId,
          checkedAt: githubAppRepository.checkedAt,
        })
        .from(githubAppRepository),
  };
  return test;
}
