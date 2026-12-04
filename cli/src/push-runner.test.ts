import { execFileSync } from 'node:child_process';
import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import { makeProject, saveToken, writeSession } from './test/push-fixtures.ts';

const ELSEWHERE = 'http://127.0.0.1:1';

let context: FakeContext;
let dashboard: FakeDashboard;

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

async function runnerClone(
  origin: string,
  dashboardUrl: string,
  inner: string[] = [],
  remote = 'https://git.example.test/acme/widgets.git',
) {
  const url = new URL(origin);
  const repo = path.join(
    context.home,
    'runner',
    `${url.hostname}-${url.port}`,
    'widgets',
    ...inner,
    'repo',
  );
  await mkdir(path.join(repo, 'docs', 'agents'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: repo });
  execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: repo });
  await writeFile(
    path.join(repo, 'docs', 'agents', 'factory.yml'),
    `version: 2\ndashboard:\n  url: ${dashboardUrl}\n`,
  );
  return repo;
}

describe('factorydeck push from a runner', () => {
  it("sends a runner job's sessions to the runner's instance, whatever the dashboard.url", async () => {
    const repo = await runnerClone(dashboard.origin, ELSEWHERE);
    await writeSession(context, 's-job', repo, ['r1']);
    await writeSession(
      context,
      's-worktree',
      path.join(path.dirname(repo), 'worktrees', 'feat-12-gone'),
      ['r2'],
    );

    const ran = await runIn(context, ['push']);

    expect(ran).toEqual({
      code: 0,
      stdout: [
        `${dashboard.origin}: 2 sessions, 2 API calls, 0 frictions sent.`,
      ],
      stderr: [],
    });
    expect(sentThreads(dashboard).map((thread) => thread.remote)).toEqual([
      'https://git.example.test/acme/widgets',
      'https://git.example.test/acme/widgets',
    ]);
  });

  it("sends them with --server set to the runner's instance", async () => {
    const repo = await runnerClone(dashboard.origin, ELSEWHERE);
    await writeSession(context, 's-job', repo, ['r1']);

    const ran = await runIn(context, ['push', '--server', dashboard.origin]);

    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
  });

  it('finds the runner clone when the CLI home goes through a symbolic link', async () => {
    const repo = await runnerClone(dashboard.origin, ELSEWHERE);
    const linked = path.join(context.homedir, 'linked-home');
    await symlink(context.home, linked);
    context.env = { ...context.env, FACTORYDECK_CLI_HOME: linked };
    await writeSession(
      context,
      's-job',
      path.join(linked, path.relative(context.home, repo)),
      ['r1'],
    );

    const ran = await runIn(context, ['push']);

    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
  });

  it('skips a runner clone without docs/agents/factory.yml', async () => {
    const repo = await runnerClone(dashboard.origin, ELSEWHERE);
    await rm(path.join(repo, 'docs'), { recursive: true });
    await writeSession(context, 's-job', repo, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard)).toEqual([]);
  });

  it('never sends a runner clone of an instance it is not logged in to elsewhere', async () => {
    const repo = await runnerClone(ELSEWHERE, dashboard.origin);
    await writeSession(context, 's-job', repo, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard)).toEqual([]);
  });

  it('sends the sessions of a slot folder according to its own clone, and any other folder according to repo', async () => {
    const repo = await runnerClone(dashboard.origin, ELSEWHERE);
    const second = await runnerClone(
      dashboard.origin,
      ELSEWHERE,
      ['slot-2'],
      'https://git.example.test/acme/gadgets.git',
    );
    await writeSession(context, 's-first', repo, ['r1']);
    await writeSession(
      context,
      's-second',
      path.join(path.dirname(second), 'worktrees', 'feat-12-gone'),
      ['r2'],
    );
    await writeSession(
      context,
      's-other',
      path.join(path.dirname(repo), 'elsewhere', 'tree'),
      ['r3'],
    );

    const ran = await runIn(context, ['push']);

    expect(ran.code).toBe(0);
    expect(
      sentThreads(dashboard)
        .map((thread) => thread.remote)
        .sort((a, b) => String(a).localeCompare(String(b))),
    ).toEqual([
      'https://git.example.test/acme/gadgets',
      'https://git.example.test/acme/widgets',
      'https://git.example.test/acme/widgets',
    ]);
  });

  it("keeps sending a developer's project to its dashboard.url", async () => {
    await runnerClone(dashboard.origin, ELSEWHERE);
    const shop = await makeProject(context, 'shop', {
      dashboard: dashboard.origin,
    });
    await writeSession(context, 's-dev', shop.root, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran.stdout).toEqual([
      `${dashboard.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
    ]);
    expect(sentThreads(dashboard)[0]?.remote).toBe(
      'https://github.com/acme/shop',
    );
  });
});
