import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  jobTest,
  open,
  routesOf,
  start,
  stop,
  until,
} from './test/job-fixtures.ts';
import { CLAIM } from './test/runner-fixtures.ts';
import { dockerCalls, script, waitReal } from './test/stack-fixtures.ts';

const t = jobTest();

async function leftover(): Promise<void> {
  await writeFile(
    path.join(t.fake, 'ls.json'),
    JSON.stringify([{ Name: 'fd-run-3', Status: 'exited(2)' }]),
  );
}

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
