import { describe, expect, it } from 'vitest';
import { KILL_AFTER_MS } from './runner/process-group.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  jobTest,
  pass,
  routesOf,
  start,
  until,
} from './test/job-fixtures.ts';
import {
  DOWN,
  UP,
  agentStarted,
  dockerCalls,
  failure,
  hang,
  project,
  script,
  terms,
  trapped,
  waitReal,
} from './test/stack-fixtures.ts';

const t = jobTest();
const COMPOSE = 'compose -p fd-run-41 -f compose.test.yaml';
const PORT = `${COMPOSE} port db 5432`;
const CONFIG = `${COMPOSE} config --services`;
const PS = `${COMPOSE} ps -a --format json`;
const COMPLETE = 'POST /api/cli/runner/runs/41/complete';

async function startRun(): Promise<void> {
  await project(t);
  claims(t, [RUN]);
  acceptRuns(t);
  void start(t);
}

async function nothingCompleted(): Promise<void> {
  await waitReal(100);
  expect(routesOf(t, COMPLETE)).toEqual([]);
}

async function hanging(calls: string[]): Promise<void> {
  await until(async () =>
    expect(await trapped(t)).toEqual(expect.arrayContaining(calls)),
  );
}

async function killed(calls: string[]): Promise<void> {
  await until(async () =>
    expect((await terms(t)).sort()).toEqual([...calls].sort()),
  );
  await pass(t, KILL_AFTER_MS);
}

async function lateAt(...calls: string[]): Promise<void> {
  await hanging(calls);
  t.clock.advance(29_999);
  await nothingCompleted();
  t.clock.advance(1);
  await killed(calls);
}

describe('factorydeck runner start: a Docker command of the test stack that does not end', () => {
  it('fails a late docker info as late, not as a missing daemon', async () => {
    await hang(t, 'info');
    await startRun();
    await lateAt('info');
    expect(await completed(t)).toEqual(
      failure(
        'Could not start the test stack: docker info did not end within 30 s',
      ),
    );
    expect(await terms(t)).toEqual(['info']);
    expect(t.clock.sleeps).toContain(KILL_AFTER_MS);
    expect(await dockerCalls(t)).toEqual(['info']);
    expect(await agentStarted(t)).toBe(false);
  });

  it('fails a late docker compose version as late, not as a missing Compose', async () => {
    await hang(t, 'compose version');
    await startRun();
    await lateAt('compose version');
    expect(await completed(t)).toEqual(
      failure(
        'Could not start the test stack: docker compose version did not end within 30 s',
      ),
    );
    expect(await terms(t)).toEqual(['compose version']);
    expect(await dockerCalls(t)).toEqual(['info', 'compose version']);
    expect(await agentStarted(t)).toBe(false);
  });

  it('fails a late docker compose port as late, then removes the stack', async () => {
    await hang(t, PORT);
    await startRun();
    await lateAt(PORT);
    expect(await completed(t)).toEqual(
      failure(
        'Could not start the test stack: docker compose port did not end within 30 s',
      ),
    );
    expect(await terms(t)).toEqual([PORT]);
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    expect(await agentStarted(t)).toBe(false);
  });

  it.each([
    ['config --services', [CONFIG], 'cache'],
    ['ps', [PS], 'db'],
    ['config --services and ps', [CONFIG, PS], 'the stack'],
  ])(
    'counts a late %s after 5 minutes of up as a failed one',
    async (_name, late, service) => {
      await hang(t, ...late);
      await script(t, 'up.sh', 'wait_for never');
      await startRun();
      await until(async () => expect(await dockerCalls(t)).toContain(UP));
      t.clock.advance(300_000);
      await until(async () =>
        expect(await dockerCalls(t)).toEqual(
          expect.arrayContaining([CONFIG, PS]),
        ),
      );
      await lateAt(...late);
      expect(await completed(t)).toEqual(
        failure(
          `Could not start the test stack: ${service} is not healthy after 5 min`,
        ),
      );
      expect((await terms(t)).sort()).toEqual([...late].sort());
      await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    },
  );

  it('keeps the 5 minutes of up whole', async () => {
    await script(t, 'up.sh', 'wait_for never');
    await startRun();
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.clock.advance(30_000);
    await nothingCompleted();
    t.clock.advance(269_999);
    await nothingCompleted();
    t.clock.advance(1);
    expect(await completed(t)).toEqual(
      failure(
        'Could not start the test stack: cache is not healthy after 5 min',
      ),
    );
  });

  it.each(['info', 'compose version', PORT])(
    'stops a running %s on a cancel and completes the run cancelled',
    async (call) => {
      await hang(t, call);
      t.heartbeatSeconds = 7;
      await startRun();
      await until(async () => expect(await dockerCalls(t)).toContain(call));
      await hanging([call]);
      t.cancel = [41];
      await pass(t, 7000);
      await killed([call]);
      expect(await completed(t)).toEqual({
        outcome: 'cancelled',
        exitCode: null,
        result: null,
        failure: null,
      });
      expect(await terms(t)).toEqual([call]);
      expect(await agentStarted(t)).toBe(false);
    },
  );
});
