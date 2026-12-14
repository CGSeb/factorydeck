import { eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { defaultGitHostToken, githubApp, project } from '../db/schema.ts';
import {
  GITHUB_APP_HOST,
  appInstalledForProject,
  appRemovalsOfProject,
} from '../github-app/sql.ts';
import {
  type DefaultTokenHost,
  defaultTokenHost,
} from './default-git-host-token.ts';
import { NO_SECRET_KEY, hostOf } from './git-host-kind.ts';
import { type SecretKey, decryptSecret } from './token-cipher.ts';

export const TOKEN_UNREADABLE = 'Token cannot be decrypted: set it again';
export const DEFAULT_TOKEN_UNREADABLE =
  'Default token cannot be decrypted: set it again';
export { GITHUB_APP_HOST, appInstalledForProject, appRemovalsOfProject };

export type TokenSource = 'project' | 'default' | 'app';

export interface ProjectStoredToken {
  source: 'project';
  projectId: number;
  ciphertext: string;
}

export interface DefaultStoredToken {
  source: 'default';
  host: DefaultTokenHost;
  ciphertext: string;
  removals: number;
}

export interface AppStoredToken {
  source: 'app';
  remote: string;
  removals: number;
  failure: string | null;
  fallback: DefaultStoredToken | undefined;
}

export type StoredToken =
  ProjectStoredToken | DefaultStoredToken | AppStoredToken;

export interface TokenRow {
  id: number;
  remote: string;
  ciphertext: string | null;
  defaultCiphertext: string | null;
  defaultRemovals: number | null;
  appRemovals?: number | null;
  appInstalled?: boolean | null;
}

export const remoteHost = sql<string>`split_part(${project.remote}, '/', 1)`;

export const defaultTokenOfProject = eq(defaultGitHostToken.host, remoteHost);

export const defaultTokenColumns = {
  defaultCiphertext: defaultGitHostToken.tokenCiphertext,
  defaultRemovals: defaultGitHostToken.removals,
  appRemovals: appRemovalsOfProject,
  appInstalled: appInstalledForProject,
};

export const hasEffectiveToken = sql<boolean>`(${project.tokenCiphertext} is not null or ${appInstalledForProject} or exists (select 1 from ${defaultGitHostToken} where ${defaultGitHostToken.host} = ${remoteHost} and ${defaultGitHostToken.tokenCiphertext} is not null))`;

export function defaultTokenOf(row: TokenRow): DefaultStoredToken | undefined {
  const host = defaultTokenHost(hostOf(row.remote));
  if (host === undefined || row.defaultCiphertext === null) return undefined;
  return {
    source: 'default',
    host,
    ciphertext: row.defaultCiphertext,
    removals: row.defaultRemovals ?? 0,
  };
}

export function usesGithubApp(row: TokenRow): row is TokenRow & {
  appRemovals: number;
} {
  return (
    row.ciphertext === null &&
    hostOf(row.remote) === GITHUB_APP_HOST &&
    row.appRemovals !== undefined &&
    row.appRemovals !== null
  );
}

export function appToken(
  row: TokenRow & { appRemovals: number },
  failure: string | null = null,
): AppStoredToken {
  return {
    source: 'app',
    remote: row.remote,
    removals: row.appRemovals,
    failure,
    fallback: defaultTokenOf(row),
  };
}

export function effectiveToken(row: TokenRow): StoredToken | undefined {
  if (row.ciphertext !== null) {
    return {
      source: 'project',
      projectId: row.id,
      ciphertext: row.ciphertext,
    };
  }
  if (usesGithubApp(row) && row.appInstalled === true) return appToken(row);
  return defaultTokenOf(row);
}

export type OpenedToken =
  { ok: true; token: string } | { ok: false; error: string };

export function openToken(
  key: SecretKey,
  stored: ProjectStoredToken | DefaultStoredToken,
): OpenedToken {
  if (key.status !== 'ok') return { ok: false, error: NO_SECRET_KEY };
  const token =
    stored.source === 'project'
      ? decryptSecret(
          key.key,
          { kind: 'project', projectId: stored.projectId },
          stored.ciphertext,
        )
      : decryptSecret(
          key.key,
          { kind: 'default', host: stored.host },
          stored.ciphertext,
        );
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

export async function sameAppRemovals(
  db: Pick<Database, 'select'>,
  expected: number | undefined,
): Promise<boolean> {
  if (expected === undefined) return true;
  const [found] = await db
    .select({ removals: githubApp.removals })
    .from(githubApp)
    .where(eq(githubApp.host, GITHUB_APP_HOST));
  return (found?.removals ?? 0) === expected;
}

export function sharedRemovalsOf(token: StoredToken): {
  defaultRemovals?: DefaultRemovals;
  appRemovals?: number;
} {
  if (token.source === 'default') {
    return { defaultRemovals: { host: token.host, removals: token.removals } };
  }
  if (token.source === 'app') {
    const { fallback } = token;
    return {
      appRemovals: token.removals,
      ...(fallback !== undefined && {
        defaultRemovals: { host: fallback.host, removals: fallback.removals },
      }),
    };
  }
  return {};
}
