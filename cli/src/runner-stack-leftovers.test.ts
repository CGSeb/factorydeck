import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  jobTest,
  open,
  pass,
  routesOf,
  start,
  stop,
  until,
} from './test/job-fixtures.ts';
import { KILL_AFTER_MS } from './runner/process-group.ts';
import { CLAIM } from './test/runner-fixtures.ts';
import {
  dockerCalls,
  hang,
  recordStacks,
  script,
  stacksRecorded,
  waitReal,
} from './test/stack-fixtures.ts';

const t = jobTest();

async function leftover(): Promise<void> {
  await recordStacks(t, 'fd-run-3');
  await writeFile(
    path.join(t.fake, 'ls.json'),
    JSON.stringify([{ Name: 'fd-run-3', Status: 'exited(2)' }]),
  );
}

describe('factorydeck runner start: test stacks left by an earlier runner', () => {
  it('removes every fd-run project it recorded and does not hold before its first claim', async () => {
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([
        { Name: 'fd-run-3', Status: 'exited(2)' },
        { Name: 'shop', Status: 'running(1)' },
        { Name: 'fd-run-x', Status: 'running(1)' },
        { Name: 'fd-run-7', Status: 'running(2)' },
        { Name: 'fd-run-41', Status: 'running(2)' },
      ]),
    );
    await recordStacks(t, 'fd-run-3', 'fd-run-41');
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
    expect(await stacksRecorded(t)).toEqual([]);
  });

  it('leaves the stacks of other runners on the same daemon', async () => {
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([
        { Name: 'fd-run-48', Status: 'running(2)' },
        { Name: 'fd-run-49', Status: 'running(2)' },
      ]),
    );
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    const log = await readFile(path.join(t.fake, 'docker.log'), 'utf8').catch(
      () => '',
    );
    expect(log).toBe('');
    const ran = await stop(t);
    expect(ran.stderr.join('\n')).not.toContain('Could not list');
  });

  it('forgets a recorded stack the daemon no longer lists', async () => {
    await recordStacks(t, 'fd-run-3', 'fd-run-5');
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([{ Name: 'fd-run-5', Status: 'exited(1)' }]),
    );
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    expect(await dockerCalls(t)).toEqual([
      'compose -p fd-run-5 down -v --remove-orphans',
    ]);
    expect(await stacksRecorded(t)).toEqual([]);
  });

  it('keeps the record of a stack it could not remove', async () => {
    await leftover();
    await script(t, 'down.sh', 'exit 1');
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    expect(await stacksRecorded(t)).toEqual(['fd-run-3']);
  });

  it('removes none with DOCKER_HOST set', async () => {
    await leftover();
    t.context.env = { ...t.context.env, DOCKER_HOST: 'tcp://127.0.0.1:2375' };
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    const log = await readFile(path.join(t.fake, 'docker.log'), 'utf8').catch(
      () => '',
    );
    expect(log).toBe('');
    const ran = await stop(t);
    expect(ran.stderr.join('\n')).not.toContain('Could not list');
  });

  it('removes them with an empty DOCKER_HOST, as without one', async () => {
    await leftover();
    t.context.env = { ...t.context.env, DOCKER_HOST: '' };
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    expect(await dockerCalls(t)).toEqual([
      'compose -p fd-run-3 down -v --remove-orphans',
    ]);
  });
});

describe('factorydeck runner start: a test stack it could not remove', () => {
  it('prints a line for a down that fails, then claims', async () => {
    await leftover();
    await script(t, 'down.sh', "echo 'Error: daemon gone' >&2\nexit 1");
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    const ran = await stop(t);
    expect(ran.stderr).toContain(
      'fd-run-3: could not remove the test stack: Error: daemon gone',
    );
  });

  it('prints a line for a down that passes 2 minutes, then claims', async () => {
    await leftover();
    await script(t, 'down.sh', 'wait_for down-gate');
    void start(t);
    await until(async () =>
      expect(await dockerCalls(t)).toEqual([
        'compose -p fd-run-3 down -v --remove-orphans',
      ]),
    );
    t.clock.advance(120_000);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    const ran = await stop(t);
    await open(t, 'down-gate');
    expect(ran.stderr).toContain(
      'fd-run-3: could not remove the test stack: down did not end within 2 min',
    );
  });

  it('prints nothing for a stack it removed', async () => {
    await leftover();
    void start(t);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
    const ran = await stop(t);
    expect(ran.stderr.join('\n')).not.toContain('could not remove');
  });
});

const LS = 'compose ls -a --format json';

async function listLines(): Promise<string[]> {
  await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(0));
  const ran = await stop(t);
  return ran.stderr.filter((line) =>
    line.startsWith('Could not list the test stacks left behind'),
  );
}

describe('factorydeck runner start: test stacks it could not list', () => {
  it.each([
    [
      'with its last error line',
      "echo 'Cannot connect to the Docker daemon' >&2\necho ' ' >&2\nexit 1",
      'Cannot connect to the Docker daemon',
    ],
    ['with its exit code', 'exit 3', 'docker compose ls exited with code 3'],
    [
      'that prints no JSON',
      "echo 'not json'\nexit 0",
      'docker compose ls printed no project list',
    ],
    [
      'that prints no list',
      `echo '{"Name":"fd-run-3"}'\nexit 0`,
      'docker compose ls printed no project list',
    ],
  ])(
    'prints a docker compose ls %s once, then claims',
    async (_case, body, reason) => {
      await recordStacks(t, 'fd-run-3');
      await script(t, 'ls.sh', body);
      void start(t);
      expect(await listLines()).toEqual([
        `Could not list the test stacks left behind: ${reason}`,
      ]);
      expect(await dockerCalls(t)).toEqual([]);
    },
  );

  it('prints a docker compose ls still running after 30 seconds, then claims', async () => {
    await recordStacks(t, 'fd-run-3');
    await hang(t, LS);
    void start(t);
    await until(async () =>
      expect(
        await readFile(path.join(t.fake, 'docker.log'), 'utf8').catch(() => ''),
      ).toContain(LS),
    );
    t.clock.advance(29_999);
    await waitReal(100);
    expect(routesOf(t, CLAIM)).toEqual([]);
    t.clock.advance(1);
    await until(async () =>
      expect(
        await readFile(path.join(t.fake, 'terms'), 'utf8').catch(() => ''),
      ).toBe(`${LS}\n`),
    );
    await pass(t, KILL_AFTER_MS);
    expect(await listLines()).toEqual([
      'Could not list the test stacks left behind: docker compose ls did not end within 30 s',
    ]);
    expect(await readFile(path.join(t.fake, 'terms'), 'utf8')).toBe(`${LS}\n`);
  });

  it('prints a runner without a docker command, then claims', async () => {
    await recordStacks(t, 'fd-run-3');
    await rm(path.join(t.bin, 'docker'));
    t.context.env = { ...t.context.env, PATH: t.bin };
    void start(t);
    expect(await listLines()).toEqual([
      'Could not list the test stacks left behind: spawn docker ENOENT',
    ]);
  });

  it('runs no docker command without a recorded stack', async () => {
    await rm(path.join(t.bin, 'docker'));
    t.context.env = { ...t.context.env, PATH: t.bin };
    void start(t);
    expect(await listLines()).toEqual([]);
  });

  it('prints nothing for an empty list', async () => {
    await recordStacks(t, 'fd-run-3');
    void start(t);
    expect(await listLines()).toEqual([]);
  });
});

describe('factorydeck runner start: a stop during the removal of test stacks left behind', () => {
  it('prints the down it cut and nothing for those not tried', async () => {
    await writeFile(
      path.join(t.fake, 'ls.json'),
      JSON.stringify([
        { Name: 'fd-run-3', Status: 'exited(2)' },
        { Name: 'fd-run-5', Status: 'exited(1)' },
      ]),
    );
    await recordStacks(t, 'fd-run-3', 'fd-run-5');
    await script(t, 'down.sh', 'wait_for down-gate');
    void start(t);
    await until(async () =>
      expect(await dockerCalls(t)).toEqual([
        'compose -p fd-run-3 down -v --remove-orphans',
      ]),
    );
    const ran = await stop(t);
    await open(t, 'down-gate');
    expect(ran.stderr.filter((line) => line.startsWith('fd-run-'))).toEqual([
      'fd-run-3: could not remove the test stack: the runner stopped before down ended',
    ]);
    expect(await dockerCalls(t)).toEqual([
      'compose -p fd-run-3 down -v --remove-orphans',
    ]);
  });
});
