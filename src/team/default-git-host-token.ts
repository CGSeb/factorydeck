import { and, eq, inArray, isNotNull, isNull, not, sql } from 'drizzle-orm';
import { appInstalledForProject } from '../github-app/sql.ts';
import type { Database } from '../db/client.ts';
import {
  account,
  defaultGitHostToken,
  gitHostProject,
  project,
} from '../db/schema.ts';
import { LOCK_KEY } from '../ingest/lock.ts';
import { CLI_OF, type GitHostKind, type RunHostCli } from './host-cli.ts';
import {
  BAD_TOKEN,
  cliMissing,
  isRecord,
  unreachableHost,
} from './token-check.ts';
import {
  type WriteAccess,
  githubWriteAccess,
  gitlabWriteAccess,
} from './write-access.ts';

export const DEFAULT_TOKEN_HOSTS = ['github.com', 'gitlab.com'] as const;

export type DefaultTokenHost = (typeof DEFAULT_TOKEN_HOSTS)[number];

export const CANNOT_READ_ACCOUNT = 'Token cannot read its account';

const GIT_HOST_OF: Record<DefaultTokenHost, GitHostKind> = {
  'github.com': 'github',
  'gitlab.com': 'gitlab',
};

export function defaultTokenHost(value: string): DefaultTokenHost | undefined {
  return DEFAULT_TOKEN_HOSTS.find((host) => host === value);
}

export interface DefaultToken {
  host: DefaultTokenHost;
  gitHost: GitHostKind;
  tokenSet: boolean;
  tokenSetAt: string | null;
  tokenSetBy: { name: string } | null;
  projects: number;
}

export interface DefaultTokenStore {
  list: () => Promise<DefaultToken[]>;
  save: (
    host: DefaultTokenHost,
    ciphertext: string,
    by: number,
  ) => Promise<DefaultToken>;
  forget: (host: DefaultTokenHost) => Promise<void>;
}

export type AccountCheck =
  | { status: 'ok'; writeAccess: WriteAccess }
  | { status: 'cli-missing'; error: string }
  | { status: 'refused'; error: string };

export async function checkAccountToken(
  run: RunHostCli,
  host: DefaultTokenHost,
  token: string,
): Promise<AccountCheck> {
  const gitHost = GIT_HOST_OF[host];
  const github = gitHost === 'github';
  const answer = await run({
    gitHost,
    host,
    token,
    args: ['api', '--hostname', host, ...(github ? ['--include'] : []), 'user'],
    ...(github ? { include: true } : {}),
  });
  if (answer.ok) {
    if (!isRecord(answer.value)) {
      return { status: 'refused', error: unreachableHost(host) };
    }
    const writeAccess = github
      ? githubWriteAccess(token, answer.headers)
      : await gitlabWriteAccess(run, host, token);
    return { status: 'ok', writeAccess };
  }
  if (answer.failure === 'missing') {
    return { status: 'cli-missing', error: cliMissing(CLI_OF[gitHost]) };
  }
  const error =
    answer.failure === 'unauthorized'
      ? BAD_TOKEN
      : answer.failure === 'forbidden'
        ? CANNOT_READ_ACCOUNT
        : unreachableHost(host);
  return { status: 'refused', error };
}

const hostOfRemote = sql<string>`split_part(${project.remote}, '/', 1)`;

function usingDefault(host: DefaultTokenHost) {
  return and(eq(hostOfRemote, host), isNull(project.tokenCiphertext));
}

async function entries(db: Pick<Database, 'select'>): Promise<DefaultToken[]> {
  const rows = await db
    .select({
      host: defaultGitHostToken.host,
      tokenCiphertext: defaultGitHostToken.tokenCiphertext,
      setAt: defaultGitHostToken.setAt,
      name: account.name,
    })
    .from(defaultGitHostToken)
    .leftJoin(account, eq(account.id, defaultGitHostToken.setBy));
  const counts = await db
    .select({ host: hostOfRemote, projects: sql<number>`count(*)::int` })
    .from(project)
    .where(and(isNull(project.tokenCiphertext), not(appInstalledForProject)))
    .groupBy(hostOfRemote);
  return DEFAULT_TOKEN_HOSTS.map((host) => {
    const row = rows.find((stored) => stored.host === host);
    const tokenSet = row?.tokenCiphertext != null;
    return {
      host,
      gitHost: GIT_HOST_OF[host],
      tokenSet,
      tokenSetAt: tokenSet ? (row?.setAt?.toISOString() ?? null) : null,
      tokenSetBy: tokenSet && row?.name != null ? { name: row.name } : null,
      projects: tokenSet
        ? (counts.find((count) => count.host === host)?.projects ?? 0)
        : 0,
    };
  });
}

function entryOf(list: DefaultToken[], host: DefaultTokenHost): DefaultToken {
  const found = list.find((entry) => entry.host === host);
  if (found === undefined) throw new Error(`No entry for ${host}`);
  return found;
}

export function defaultTokenStore(
  db: Database,
  now: () => Date = () => new Date(),
): DefaultTokenStore {
  return {
    list: () => entries(db),
    save: (host, ciphertext, by) =>
      db.transaction(async (tx) => {
        const values = { tokenCiphertext: ciphertext, setAt: now(), setBy: by };
        await tx
          .insert(defaultGitHostToken)
          .values({ host, ...values })
          .onConflictDoUpdate({
            target: defaultGitHostToken.host,
            set: values,
          });
        return entryOf(await entries(tx), host);
      }),
    forget: (host) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
        await tx
          .insert(defaultGitHostToken)
          .values({ host, removals: 1 })
          .onConflictDoUpdate({
            target: defaultGitHostToken.host,
            set: {
              tokenCiphertext: null,
              setAt: null,
              setBy: null,
              removals: sql`${defaultGitHostToken.removals} + 1`,
            },
          });
        await tx
          .update(gitHostProject)
          .set({ error: null, errorGitHost: null, errorTracker: null })
          .where(
            inArray(
              gitHostProject.remote,
              tx
                .select({ remote: project.remote })
                .from(project)
                .where(usingDefault(host)),
            ),
          );
      }),
  };
}

export async function defaultTokensSet(
  db: Pick<Database, 'select'>,
): Promise<Record<DefaultTokenHost, boolean>> {
  const rows = await db
    .select({ host: defaultGitHostToken.host })
    .from(defaultGitHostToken)
    .where(isNotNull(defaultGitHostToken.tokenCiphertext));
  const stored = new Set(rows.map((row) => row.host));
  return {
    'github.com': stored.has('github.com'),
    'gitlab.com': stored.has('gitlab.com'),
  };
}
