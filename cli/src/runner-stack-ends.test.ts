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
  pass,
  passUntil,
  routesOf,
  start,
  stop,
  text,
  until,
} from './test/job-fixtures.ts';
import type { Ran } from './test/fake-context.ts';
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
  stacksRecorded,
  waitReal,
} from './test/stack-fixtures.ts';
import { commitFiles } from './test/remote-fixtures.ts';

const t = jobTest();

async function stopped(stopping: Promise<Ran>): Promise<Ran> {
  let ran: Ran | undefined;
  void stopping.then((done) => {
    ran = done;
  });
  await passUntil(t, 10_000, () => expect(ran).toBeDefined());
  return stopping;
}

describe('factorydeck runner start: a test stack and its run end', () => {
  it('stops up on a cancel, completes the run cancelled, then removes the stack', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    claims(t, [RUN]);
    acceptRuns(t);
    t.heartbeatSeconds = 7;
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.cancel = [41];
    await pass(t, 7000);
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
    t.heartbeatSeconds = 7;
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.drop = [41];
    await pass(t, 7000);
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    await waitReal(100);
    expect(routesOf(t, 'POST /api/cli/runner/runs/41/complete')).toEqual([]);
  });

  it('keeps the slot of a dropped run until down ends', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    t.heartbeatSeconds = 7;
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.drop = [41];
    await pass(t, 7000);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const claimed = routesOf(t, CLAIM).length;
    await waitReal(300);
    expect(routesOf(t, CLAIM)).toHaveLength(claimed);
    await open(t, 'down-gate');
    await until(() =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(claimed),
    );
    expect(routesOf(t, 'POST /api/cli/runner/runs/41/complete')).toEqual([]);
  });

  it('waits for the down of a dropped run no longer than the 10 seconds of a runner stop', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    t.heartbeatSeconds = 7;
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.drop = [41];
    await pass(t, 7000);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const ran = await stopped(stop(t));
    await open(t, 'down-gate');
    expect(ran.stdout.at(-1)).toBe('Runner stopped.');
    expect(routesOf(t, 'POST /api/cli/runner/runs/41/complete')).toEqual([]);
  });

  it('frees the slot of a dropped run after 2 minutes of down', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    t.heartbeatSeconds = 7;
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.drop = [41];
    await pass(t, 7000);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const claimed = routesOf(t, CLAIM).length;
    t.clock.advance(120_000);
    await until(() =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(claimed),
    );
    await open(t, 'down-gate');
  });

  it('starts down on a runner stop and waits no longer than its 10 seconds', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    const ran = await stopped(stop(t));
    expect(await completed(t)).toEqual(failure('The runner was stopped'));
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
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
    expect(await stacksRecorded(t)).toEqual(['fd-run-41']);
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
    await pass(t, 5000);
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

describe('factorydeck runner start: a test stack a run could not remove', () => {
  it('prints a down still running after 2 minutes and frees the slot', async () => {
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
    const ran = await stop(t);
    await open(t, 'down-gate');
    expect(ran.stderr).toContain(
      '#12 widgets (build): could not remove the test stack: down did not end within 2 min',
    );
  });

  it('prints a down cut by a runner stop before the runner exits', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    const ran = await stopped(stop(t));
    await open(t, 'down-gate');
    expect(ran.stderr).toContain(
      '#12 widgets (build): could not remove the test stack: the runner stopped before down ended',
    );
    expect(ran.stdout.at(-1)).toBe('Runner stopped.');
  });

  it('prints the down of a dropped run cut by a runner stop', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    await script(t, 'down.sh', 'wait_for down-gate');
    claims(t, [RUN]);
    acceptRuns(t);
    t.heartbeatSeconds = 7;
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.drop = [41];
    await pass(t, 7000);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    const ran = await stopped(stop(t));
    await open(t, 'down-gate');
    expect(ran.stderr).toContain(
      '#12 widgets (build): could not remove the test stack: the runner stopped before down ended',
    );
  });

  it('prints nothing for a stack it removed', async () => {
    await project(t);
    await runOnce(t);
    await until(async () => expect(await dockerCalls(t)).toContain(DOWN));
    await waitReal(100);
    const ran = await stop(t);
    expect(ran.stderr.join('\n')).not.toContain('could not remove');
  });
});
