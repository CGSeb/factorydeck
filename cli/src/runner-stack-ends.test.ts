import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  fakeClaude,
  jobTest,
  makeRemote,
  open,
  routesOf,
  start,
  stop,
  text,
  until,
} from './test/job-fixtures.ts';
import { CLAIM } from './test/runner-fixtures.ts';
import {
  DOWN,
  FACTORY,
  UP,
  agentStarted,
  dockerCalls,
  failure,
  project,
  runOnce,
  script,
  waitReal,
} from './test/stack-fixtures.ts';
import { commitFiles } from './test/remote-fixtures.ts';

const t = jobTest();

describe('factorydeck runner start: a test stack and its run end', () => {
  it('stops up on a cancel, completes the run cancelled, then removes the stack', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.cancel = [41];
    expect(await completed(t)).toEqual({
      outcome: 'cancelled',
      exitCode: null,
      result: null,
      failure: null,
    });
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    expect(await agentStarted(t)).toBe(false);
  });

  it('removes the stack of a dropped run and completes nothing', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.drop = [41];
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    await waitReal(100);
    expect(routesOf(t, 'POST /api/cli/runner/runs/41/complete')).toEqual([]);
  });

  it('starts down on a runner stop and waits no longer than its 10 seconds', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    const ran = await stop(t);
    expect(await completed(t)).toEqual(failure('The runner was stopped'));
    expect(await dockerCalls(t)).toContain(DOWN);
    await open(t, 'down-gate');
    expect(ran.stdout.slice(-2)).toEqual([
      '#12 widgets (build): failed: The runner was stopped',
      'Runner stopped.',
    ]);
  });

  it('keeps the slot until down ends, then claims again', async () => {
    await project(t);
    await fakeClaude(t, `${text('Done')}\nexit 0`);
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await completed(t);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const claimed = routesOf(t, CLAIM).length;
    await waitReal(300);
    expect(routesOf(t, CLAIM)).toHaveLength(claimed);
    await open(t, 'down-gate');
    await until(() =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(claimed),
    );
  });

  it('frees the slot after 2 minutes of down', async () => {
    await project(t);
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await completed(t);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const claimed = routesOf(t, CLAIM).length;
    t.clock.advance(120_000);
    await until(() =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(claimed),
    );
    await open(t, 'down-gate');
  });

  it('prints a down that fails and keeps the outcome', async () => {
    await project(t);
    await script(t, 'down.sh', "echo 'Error: daemon gone' >&2\nexit 1");
    expect(((await runOnce(t)) as { outcome: string }).outcome).toBe(
      'succeeded',
    );
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const ran = await stop(t);
    expect(ran.stderr).toContain(
      '#12 widgets (build): could not remove the test stack: Error: daemon gone',
    );
  });

  it('gives two runs at once a stack each', async () => {
    await project(t);
    const gadgets = await makeRemote(t, 'acme/gadgets');
    await commitFiles(
      t,
      gadgets,
      {
        'docs/agents/factory.yml': FACTORY,
        'compose.test.yaml': 'services: {}\n',
      },
      'acme/gadgets',
    );
    await fakeClaude(t, 'wait_for gate\nexit 0');
    const second = {
      ...RUN,
      id: 42,
      jobId: 8,
      project: { slug: 'gadgets', remote: 'git.example.test/acme/gadgets' },
    };
    claims(t, [RUN, second]);
    acceptRuns(t, 41, 42);
    void start(t, ['--slots', '2']);
    await until(async () => {
      const calls = await dockerCalls(t);
      expect(calls).toContain(UP);
      expect(calls).toContain(
        'compose -p fd-run-42 -f compose.test.yaml up -d --wait',
      );
    });
    await open(t, 'gate');
    await completed(t, 42);
  });
});

describe('factorydeck runner start: test stacks left by an earlier runner', () => {
  it('removes every fd-run project it does not hold before its first claim', async () => {
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([
        { Name: 'fd-run-3', Status: 'exited(2)' },
        { Name: 'shop', Status: 'running(1)' },
        { Name: 'fd-run-x', Status: 'running(1)' },
        { Name: 'fd-run-41', Status: 'running(2)' },
      ]),
    );
    await script(t, 'down.sh', 'wait_for down-gate');
    void start(t);
    await until(async () =>
      expect(await dockerCalls(t)).toEqual([
        'compose -p fd-run-3 down -v --remove-orphans',
      ]),
    );
    await waitReal(200);
    expect(routesOf(t, CLAIM)).toEqual([]);
    await open(t, 'down-gate');
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    expect(await dockerCalls(t)).toEqual([
      'compose -p fd-run-3 down -v --remove-orphans',
      'compose -p fd-run-41 down -v --remove-orphans',
    ]);
  });

  it('removes none with DOCKER_HOST set', async () => {
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([{ Name: 'fd-run-3', Status: 'exited(2)' }]),
    );
    t.context.env = { ...t.context.env, DOCKER_HOST: 'tcp://127.0.0.1:2375' };
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    const log = await readFile(path.join(t.fake, 'docker.log'), 'utf8').catch(
      () => '',
    );
    expect(log).toBe('');
  });

  it('removes them with an empty DOCKER_HOST, as without one', async () => {
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([{ Name: 'fd-run-3', Status: 'exited(2)' }]),
    );
    t.context.env = { ...t.context.env, DOCKER_HOST: '' };
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    expect(await dockerCalls(t)).toEqual([
      'compose -p fd-run-3 down -v --remove-orphans',
    ]);
  });
});
