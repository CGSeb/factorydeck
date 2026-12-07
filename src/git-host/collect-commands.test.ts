import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  type FakeGitHostData,
  fakeGitHostToken,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollection } from '../demo/fake-git-host-token.ts';
import {
  SPAWNED_CLI_TIMEOUT_MS,
  T0,
  T1,
  addProject,
  clock,
  commandLog,
  ghIssue,
  ghRequest,
  github,
  running,
  success,
} from '../test/git-host.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { collect } from './collect.ts';
import expected from './collect-commands.expected.json' with { type: 'json' };

let db: Database;
let close: () => Promise<void>;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  work = await realpath(await mkdtemp(join(tmpdir(), 'factorydeck-commands-')));
});

afterEach(async () => {
  await close();
  await rm(work, { recursive: true, force: true });
});

const SERVER_ENV = {
  PATH: process.env['PATH'] ?? '/usr/bin:/bin',
  HTTPS_PROXY: 'http://proxy.example.test:3128',
  HOME: '/home/server',
  GH_TOKEN: 'server-gh-token',
  GITLAB_TOKEN: 'server-gitlab-token',
};

async function collectSpawned(at: string): Promise<void> {
  const fake = await fakeCollection();
  const result = await collect(db, {
    ...fake,
    hostCli: { ...fake.hostCli, serverEnv: SERVER_ENV },
    now: clock(at),
  });
  expect(result.failures).toEqual([]);
}

function glIssue(iid: number, updatedAt: string, state = 'opened') {
  return {
    iid,
    project_id: 1,
    title: `Issue ${String(iid)}`,
    state,
    labels: ['backend'],
    web_url: `https://gitlab.com/example-group/example-api/-/issues/${String(iid)}`,
    created_at: T0,
    closed_at: state === 'closed' ? updatedAt : null,
    updated_at: updatedAt,
  };
}

function glRequest(iid: number, updatedAt: string, status: string) {
  return {
    iid,
    project_id: 1,
    target_project_id: 1,
    title: `Request ${String(iid)}`,
    state: 'opened',
    draft: false,
    source_branch: `feat/${String(iid)}`,
    web_url: `https://gitlab.com/example-group/example-api/-/merge_requests/${String(iid)}`,
    created_at: T0,
    merged_at: null,
    closed_at: null,
    updated_at: updatedAt,
    head_pipeline: { status },
  };
}

function gitlab(extra: Partial<FakeGitHostData> = {}): FakeGitHostData {
  return {
    host: 'gitlab',
    repository: 'example-group/example-api',
    labels: [{ name: 'backend', color: '#428BCA' }],
    issues: [glIssue(7, T1), glIssue(8, T1)],
    requests: [glRequest(12, T1, 'running'), glRequest(13, T1, 'running')],
    closes: { '12': [{ iid: 7, project_id: 1 }] },
    ...extra,
  };
}

async function readTwice(
  name: string,
  first: FakeGitHostData,
  second: FakeGitHostData,
) {
  const root = await addProject(db, work, name, first);
  const log = join(root, 'calls.log');
  await collectSpawned('2026-03-03T08:00:00.500Z');
  const full = await commandLog(root);
  await writeFakeGitHostData(root, { ...second, log });
  await rm(log);
  await collectSpawned('2026-03-06T08:00:00.000Z');
  const incremental = await commandLog(root);
  const tokens = new Set(
    [...full, ...incremental].flatMap(({ token }) => token ?? []),
  );
  expect(tokens).toEqual(new Set([fakeGitHostToken(root)]));
  const shape = (calls: Awaited<ReturnType<typeof commandLog>>) =>
    calls.map(({ args, env }) => ({ args, env }));
  return { full: shape(full), incremental: shape(incremental) };
}

describe('commands of a collection', () => {
  it(
    'runs the same gh commands on a full and an incremental read',
    async () => {
      const read = await readTwice(
        'app',
        github({
          requests: [
            ghRequest(3, [1], [running]),
            ghRequest(4, [1], [running], { createdAt: T1 }),
          ],
        }),
        github({
          issues: [
            ghIssue(1, '2026-03-04T00:00:00Z', { title: 'Renamed' }),
            ghIssue(2, '2026-03-04T00:00:00Z', {
              state: 'CLOSED',
              closedAt: '2026-03-04T00:00:00Z',
            }),
          ],
          requests: [
            ghRequest(3, [1], [success], { updatedAt: '2026-03-04T00:00:00Z' }),
            ghRequest(4, [1], [running], { createdAt: T1 }),
          ],
        }),
      );
      expect(read).toEqual(expected.github);
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );

  it(
    'runs the same glab commands on a full and an incremental read',
    async () => {
      const read = await readTwice(
        'api',
        gitlab(),
        gitlab({
          issues: [
            glIssue(7, '2026-03-04T00:00:00Z'),
            glIssue(8, '2026-03-04T00:00:00Z', 'closed'),
          ],
          requests: [
            glRequest(12, '2026-03-04T00:00:00Z', 'success'),
            glRequest(13, T1, 'running'),
          ],
        }),
      );
      expect(read).toEqual(expected.gitlab);
    },
    SPAWNED_CLI_TIMEOUT_MS,
  );
});
