import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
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

const TOKEN = 'fdr_runner-token-for-tests-0000000000000000000';

let context: FakeContext;
let instance: FakeDashboard;
let other: FakeDashboard;

beforeEach(async () => {
  context = await fakeContext();
  instance = await startFakeDashboard(TOKEN);
  other = await startFakeDashboard('fdk_other');
  await saveToken(context, {});
  context.env = {
    ...context.env,
    FACTORYDECK_URL: instance.origin,
    FACTORYDECK_RUNNER_TOKEN: TOKEN,
    FACTORYDECK_RUNNER_NAME: 'box-1',
  };
});

afterEach(async () => {
  await instance.close();
  await other.close();
  await removeContext(context);
});

async function runnerClone(origin: string, dashboardUrl: string) {
  const url = new URL(origin);
  const repo = path.join(
    context.home,
    'runner',
    `${url.hostname}-${url.port}`,
    'widgets',
    'repo',
  );
  await mkdir(path.join(repo, 'docs', 'agents'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: repo });
  execFileSync(
    'git',
    ['remote', 'add', 'origin', 'https://git.example.test/acme/widgets.git'],
    { cwd: repo },
  );
  await writeFile(
    path.join(repo, 'docs', 'agents', 'factory.yml'),
    `version: 2\ndashboard:\n  url: ${dashboardUrl}\n`,
  );
  return repo;
}

describe('factorydeck push with a runner token', () => {
  it("sends a runner job's sessions to FACTORYDECK_URL with the token and the runner name", async () => {
    const repo = await runnerClone(instance.origin, other.origin);
    await writeSession(context, 's-job', repo, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran).toEqual({
      code: 0,
      stdout: [
        `${instance.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
      ],
      stderr: [],
    });
    expect(sentThreads(instance)).toHaveLength(1);
    expect(instance.server.received.length).toBeGreaterThan(0);
    for (const received of instance.server.received) {
      expect(received).toMatchObject({
        authorization: `Bearer ${TOKEN}`,
        runner: 'box-1',
      });
    }
    expect(other.server.received).toEqual([]);
  });

  it('never sends the token to the origin of a dashboard.url that is not FACTORYDECK_URL', async () => {
    const shop = await makeProject(context, 'shop', {
      dashboard: other.origin,
    });
    await writeSession(context, 's-dev', shop.root, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran.stderr).toEqual([
      `Not logged in to ${other.origin}: run factorydeck login ${other.origin}.`,
    ]);
    expect(other.server.received).toEqual([]);
  });

  it('prefers a stored login of the origin of FACTORYDECK_URL', async () => {
    await saveToken(context, { [instance.origin]: 'fdk_stored' });
    const repo = await runnerClone(instance.origin, other.origin);
    await writeSession(context, 's-job', repo, ['r1']);

    await runIn(context, ['push']);

    expect(instance.server.received[0]).toMatchObject({
      authorization: 'Bearer fdk_stored',
      runner: undefined,
    });
  });

  it('prints a refused setup and goes on without the token', async () => {
    context.env = { ...context.env, FACTORYDECK_RUNNER_NAME: 'has space' };
    const repo = await runnerClone(instance.origin, other.origin);
    await writeSession(context, 's-job', repo, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran.stderr).toEqual([
      'FACTORYDECK_RUNNER_NAME must be 1 to 64 letters, digits, ., _ or -',
    ]);
    expect(instance.server.received).toEqual([]);
    expect(other.server.received).toEqual([]);
  });

  it('says when the instance refuses the runner token', async () => {
    context.env = { ...context.env, FACTORYDECK_RUNNER_TOKEN: 'fdr_wrong' };
    const repo = await runnerClone(instance.origin, other.origin);
    await writeSession(context, 's-job', repo, ['r1']);

    const ran = await runIn(context, ['push']);

    expect(ran.code).toBe(1);
    expect(ran.stderr).toEqual([
      `Runner token refused by ${instance.origin}: create a new one on the Runners page.`,
    ]);
  });
});
