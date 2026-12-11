import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { hashPassword } from '../auth/secrets.ts';
import { signInSessions } from '../auth/sessions.ts';
import { type SignInLimit, signInLimit } from '../auth/sign-in-limit.ts';
import { firstManagerSetup } from '../auth/setup.ts';
import { readOffsets } from '../cli-ingest/offsets.ts';
import { storeBatch } from '../cli-ingest/store-batch.ts';
import { cliConnections } from '../cli-login/connections.ts';
import { type PendingLogins, pendingLogins } from '../cli-login/pending.ts';
import { runnerList } from '../runners/list.ts';
import { jobStore } from '../runners/jobs.ts';
import { type AnswerSource, answerSource } from '../features/answers.ts';
import {
  type PullRequestSource,
  pullRequestSource,
} from '../features/pull-requests.ts';
import { runnerRuns } from '../runners/protocol.ts';
import { runnerHeartbeats } from '../runners/store.ts';
import { runnerTokens } from '../runners/runner-tokens.ts';
import type { Database } from '../db/client.ts';
import { account } from '../db/schema.ts';
import type { AdminSource } from '../server/admin-routes.ts';
import {
  type AppOptions,
  type OverviewSource,
  createApp,
} from '../server/app.ts';
import { teamAccounts } from '../team/accounts.ts';
import { teamCliConnections } from '../team/cli-connections.ts';
import { changeStatus } from '../team/account-status.ts';
import { changeRole } from '../team/change-role.ts';
import { invitations } from '../team/invitations.ts';
import { roleRuleStore, workItemRuleStore } from '../roles/project-rules.ts';
import { defaultTokenStore } from '../team/default-git-host-token.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import type { HostCliOptions, RunHostCli } from '../team/host-cli.ts';
import { projectStore } from '../team/projects.ts';
import { secretKey } from '../team/token-cipher.ts';
import { resetLinks } from '../team/reset-links.ts';
import { trackerConnectionStore } from '../trackers/connections.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import type { SessionSource } from '../server/session-routes.ts';
import { type ScratchOptions, createTestDatabase } from './postgres.ts';
import {
  unusedFeatures,
  unusedGitHost,
  unusedProjects,
  unusedRoles,
  unusedSkills,
  unusedStats,
} from './skill-source.ts';

export const START = new Date('2026-03-12T10:00:00.000Z');
export const DAY_MS = 24 * 60 * 60 * 1000;
export const PASSWORD = 'a long passphrase';

const overview: OverviewSource = {
  load: () => Promise.reject(new Error('Not used')),
  refreshSeconds: 10,
};

const sessions: SessionSource = {
  list: () => Promise.reject(new Error('Not used')),
  detail: () => Promise.reject(new Error('Not used')),
};

export type Server = ReturnType<typeof createApp>;

export interface AuthHarness {
  db: Database;
  clock: Date;
  signInLimit: SignInLimit;
  cliLogins: PendingLogins;
  lockWaitMs: number;
  secretKey: string | undefined;
  publicUrl: string | undefined;
  hostCli: RunHostCli;
  hostCliOptions: HostCliOptions;
  linear: LinearTransport;
  jira: JiraTransport;
  databaseUp: () => boolean;
  cliLatestVersion: string | null;
  app: (up?: boolean) => Server;
  addAccount: (
    email: string,
    options?: { active?: boolean; role?: 'manager' | 'dev'; name?: string },
  ) => Promise<number>;
  close: () => Promise<void>;
}

function answerSources(
  db: Database,
  harness: Pick<
    AuthHarness,
    'clock' | 'secretKey' | 'hostCliOptions' | 'linear' | 'jira'
  >,
): AnswerSource {
  const answers = () =>
    answerSource(db, {
      secretKey: secretKey(harness.secretKey),
      hostCli: harness.hostCliOptions,
      linear: (request) => harness.linear(request),
      jira: (request) => harness.jira(request),
      now: () => harness.clock,
    });
  return {
    questions: (key) => answers().questions(key),
    answer: (request, posted) => answers().answer(request, posted),
  };
}

function pullRequestSources(
  db: Database,
  harness: Pick<AuthHarness, 'clock' | 'secretKey' | 'hostCliOptions'>,
): PullRequestSource {
  const source = () =>
    pullRequestSource(db, {
      secretKey: secretKey(harness.secretKey),
      hostCli: harness.hostCliOptions,
      now: () => harness.clock,
    });
  return {
    pullRequest: (key) => source().pullRequest(key),
    merge: (request) => source().merge(request),
    changes: (request, posted) => source().changes(request, posted),
  };
}

function adminSource(
  db: Database,
  harness: Pick<
    AuthHarness,
    'clock' | 'secretKey' | 'hostCli' | 'linear' | 'jira'
  >,
): AdminSource {
  return {
    projects: projectStore(db, () => harness.clock),
    roleRules: roleRuleStore(db),
    workItemRules: workItemRuleStore(db),
    gitHostTokens: {
      secretKey: secretKey(harness.secretKey),
      store: gitHostTokenStore(db, () => harness.clock),
      run: (call) => harness.hostCli(call),
      defaults: defaultTokenStore(db, () => harness.clock),
    },
    trackers: {
      secretKey: secretKey(harness.secretKey),
      store: trackerConnectionStore(db, () => harness.clock),
      linear: (request) => harness.linear(request),
      jira: (request) => harness.jira(request),
      projects: projectTrackerStore(db, () => harness.clock),
    },
  };
}

function accountSources(
  db: Database,
  harness: Pick<
    AuthHarness,
    | 'clock'
    | 'signInLimit'
    | 'cliLogins'
    | 'lockWaitMs'
    | 'secretKey'
    | 'hostCli'
    | 'hostCliOptions'
    | 'linear'
    | 'jira'
  >,
): Pick<
  AppOptions,
  'auth' | 'team' | 'resets' | 'admin' | 'cli' | 'jobs' | 'answers'
> {
  return {
    jobs: jobStore(db, () => harness.clock),
    answers: answerSources(db, harness),
    auth: {
      ...firstManagerSetup(db, { log: () => undefined }),
      ...signInSessions(db, { now: () => harness.clock }),
      signInLimit: harness.signInLimit,
    },
    team: {
      accounts: () => teamAccounts(db, harness.clock),
      changeRole: (request) =>
        changeRole(db, { ...request, now: harness.clock }),
      invitations: invitations(db, { now: () => harness.clock }),
      changeStatus: (request) => changeStatus(db, request),
      resetLink: resetLinks(db, () => harness.clock).create,
      cliConnections: teamCliConnections(
        db,
        cliConnections(db, () => harness.clock),
      ),
    },
    resets: resetLinks(db, () => harness.clock),
    admin: adminSource(db, harness),
    cli: {
      logins: harness.cliLogins,
      connections: cliConnections(db, () => harness.clock),
      ingest: (batch, sender) =>
        storeBatch(db, batch, sender, { lockWaitMs: harness.lockWaitMs }),
      offsets: (fileKeys) => readOffsets(db, fileKeys),
      runners: runnerHeartbeats(db, () => harness.clock),
      runnerRuns: runnerRuns(db, () => harness.clock),
      runnerTokens: runnerTokens(db, () => harness.clock),
    },
  };
}

async function builtUiDir(): Promise<string> {
  const uiDir = await mkdtemp(join(tmpdir(), 'factorydeck-ui-'));
  await writeFile(
    join(uiDir, 'index.html'),
    '<!doctype html><title>UI</title>',
  );
  await writeFile(join(uiDir, 'app.js'), 'console.log(1);');
  return uiDir;
}

export async function authHarness(
  options: ScratchOptions = {},
): Promise<AuthHarness> {
  const { db, close } = await createTestDatabase(options);
  const uiDir = await builtUiDir();
  const harness: AuthHarness = {
    db,
    clock: START,
    signInLimit: signInLimit({ now: () => harness.clock }),
    cliLogins: pendingLogins({ now: () => harness.clock.getTime() }),
    lockWaitMs: 30_000,
    secretKey: undefined,
    publicUrl: undefined,
    hostCli: () => Promise.reject(new Error('Not used')),
    hostCliOptions: {},
    linear: () => Promise.reject(new Error('Not used')),
    jira: () => Promise.reject(new Error('Not used')),
    databaseUp: () => true,
    cliLatestVersion: null,
    close,
    app: (up = true) =>
      createApp({
        checkDatabase: () => Promise.resolve(up && harness.databaseUp()),
        uiDir,
        publicUrl: harness.publicUrl,
        overview,
        sessions,
        skills: unusedSkills,
        roles: unusedRoles,
        features: unusedFeatures,
        projects: unusedProjects,
        gitHost: unusedGitHost,
        stats: unusedStats,
        runners: runnerList(db, () => harness.clock),
        cliLatestVersion: () => harness.cliLatestVersion,
        runnerTokens: runnerTokens(db, () => harness.clock),
        ...accountSources(db, harness),
        pullRequests: pullRequestSources(db, harness),
      }),
    addAccount: async (email, options = {}) => {
      const [row] = await db
        .insert(account)
        .values({
          email,
          name: options.name ?? email.split('@')[0] ?? email,
          passwordHash: await hashPassword(PASSWORD),
          role: options.role ?? 'dev',
          active: options.active ?? true,
          createdAt: START,
        })
        .returning({ id: account.id });
      return row?.id ?? 0;
    },
  };
  return harness;
}

export function signIn(server: Server, body: unknown): Promise<Response> {
  return Promise.resolve(
    server.request('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

export function tokenOf(response: Response): string {
  const cookie = response.headers.get('set-cookie') ?? '';
  return /^factorydeck_session=([^;]*);/.exec(cookie)?.[1] ?? '';
}

export async function signedIn(
  server: Server,
  email = 'ada@example.test',
): Promise<string> {
  const response = await signIn(server, { email, password: PASSWORD });
  expect(response.status).toBe(200);
  return `factorydeck_session=${tokenOf(response)}`;
}

export function get(
  server: Server,
  path: string,
  cookie?: string,
): Promise<Response> {
  return Promise.resolve(
    server.request(path, { headers: cookie === undefined ? {} : { cookie } }),
  );
}
