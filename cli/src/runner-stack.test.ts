import { readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readStackConfig } from './runner/stack-config.ts';
import {
  RUN,
  acceptRuns,
  claims,
  completed,
  jobTest,
  makeRemote,
  messages,
  open,
  repoOf,
  routesOf,
  start,
  until,
} from './test/job-fixtures.ts';
import { ANSWER, CHANGES, type KindRun } from './test/job-kind-fixtures.ts';
import {
  DOWN,
  UP,
  agentEnv,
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

describe('factorydeck runner start: a test stack', () => {
  it('starts the stack, gives the agent its addresses, then removes it after the completion', async () => {
    await project(t);
    t.context.env = { ...t.context.env, DATABASE_URL: 'postgresql://old' };
    expect(((await runOnce(t)) as { outcome: string }).outcome).toBe(
      'succeeded',
    );
    const env = await agentEnv(t);
    expect(env).toContain(
      'DATABASE_URL=postgresql://checks:checks@127.0.0.1:49153/checks?a=127.0.0.1:49153\n',
    );
    expect(env).toContain('REDIS_URL=redis://127.0.0.1:49154/0\n');
    expect(env).toContain('KEEP=${HOME}/x and ${db}\n');
    expect(env).toContain('FACTORYDECK_JOB_ID=7\n');
    expect(env).toContain('FACTORYDECK_RUN_ID=41\n');
    expect(messages(t)[0]).toBe(
      'action: Start the test stack (compose.test.yaml)',
    );
    await until(async () =>
      expect(await dockerCalls(t)).toEqual([
        'info',
        'compose version',
        UP,
        'compose -p fd-run-41 -f compose.test.yaml port db 5432',
        'compose -p fd-run-41 -f compose.test.yaml port cache 6379',
        DOWN,
      ]),
    );
    expect(
      (await readFile(path.join(t.fake, 'up-cwd.txt'), 'utf8')).trim(),
    ).toBe(repoOf(t));
  });

  it.each<[string, Partial<KindRun>]>([
    ['fix', { kind: 'fix', issueKind: 'bug' }],
    ['answer', ANSWER],
    ['changes', CHANGES],
  ])('starts it for a %s job too', async (_kind, fields) => {
    await project(t);
    await runOnce(t, { ...RUN, ...fields });
    expect(await dockerCalls(t)).toContain(UP);
    expect(await agentEnv(t)).toContain(
      'REDIS_URL=redis://127.0.0.1:49154/0\n',
    );
  });

  it.each([
    ['without a factory.yml', undefined],
    [
      'with stack: none',
      'checks:\n  services:\n    stack: none\n    stack_env: [1]\n',
    ],
    ['without stack', 'checks:\n  services:\n    stack_env:\n      lower: 1\n'],
    ['without services', 'checks:\n  command: pnpm check\n'],
  ])('changes nothing %s', async (_case, factory) => {
    if (factory === undefined) await makeRemote(t);
    else await project(t, factory, {});
    expect(((await runOnce(t)) as { outcome: string }).outcome).toBe(
      'succeeded',
    );
    expect(await dockerCalls(t)).toEqual([]);
    expect(messages(t)).toEqual([]);
  });

  it('keeps a failed clone update first', async () => {
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    expect(((await completed(t)) as { failure: string }).failure).toMatch(
      /^Could not update /,
    );
    expect(await dockerCalls(t)).toEqual([]);
  });
});

describe('factorydeck runner start: a test stack that cannot be read', () => {
  it.each([
    ['/etc/compose.yaml', '/etc/compose.yaml'],
    ['~/compose.yaml', '~/compose.yaml'],
    ['../compose.yaml', '../compose.yaml'],
    ['missing.yaml', 'missing.yaml'],
    ['a folder', 'docs'],
    ['an empty path', "''"],
  ])('fails a stack path of %s', async (_case, file) => {
    await project(t, `checks:\n  services:\n    stack: ${file}\n`);
    const shown = file === "''" ? '' : file;
    expect(await runOnce(t)).toEqual(
      failure(
        `Could not start the test stack: ${shown} is not a file of the repository`,
      ),
    );
    expect(await dockerCalls(t)).toEqual([]);
    expect(await agentStarted(t)).toBe(false);
  });

  it('fails a symbolic link that leaves the repository, and accepts ./ and a path that comes back', async () => {
    const outside = path.join(t.root, 'outside.yaml');
    await writeFile(outside, 'services: {}\n');
    const work = await makeRemote(t);
    await symlink(outside, path.join(work, 'link.yaml'));
    await commitFiles(t, work, {
      'docs/agents/factory.yml': 'checks:\n  services:\n    stack: link.yaml\n',
    });
    expect(await runOnce(t)).toEqual(
      failure(
        'Could not start the test stack: link.yaml is not a file of the repository',
      ),
    );
    for (const file of ['./compose.test.yaml', 'docs/../compose.test.yaml']) {
      expect(await readStack(file)).toEqual({
        status: 'stack',
        stack: { file, env: [] },
      });
    }
  });

  it.each([
    [
      'checks: [',
      'Flow sequence in block collection must be sufficiently indented and end with a ]',
    ],
    [
      'checks:\n  services:\n    stack: 3\n',
      'checks.services.stack is not a string',
    ],
    [
      'checks:\n  services:\n    stack:\n',
      'checks.services.stack is not a string',
    ],
    [
      'checks:\n  services:\n    stack: compose.test.yaml\n    stack_env: [A]\n',
      'checks.services.stack_env is not a map',
    ],
    [
      'checks:\n  services:\n    stack: compose.test.yaml\n    stack_env:\n      lower: x\n',
      'checks.services.stack_env: lower is not a variable name',
    ],
    [
      'checks:\n  services:\n    stack: compose.test.yaml\n    stack_env:\n      PORT: 5432\n',
      'checks.services.stack_env.PORT is not a string',
    ],
  ])('fails a factory.yml of %j', async (factory, line) => {
    await project(t, factory);
    const done = (await runOnce(t)) as { failure: string };
    expect(done.failure).toMatch(
      new RegExp(
        `^Could not start the test stack: docs/agents/factory\\.yml: ${line.replace(/[.[\]]/g, '\\$&')}`,
      ),
    );
    expect(await dockerCalls(t)).toEqual([]);
    expect(await agentStarted(t)).toBe(false);
  });
});

async function readStack(file: string): Promise<unknown> {
  const repo = repoOf(t);
  await writeFile(
    path.join(repo, 'docs', 'agents', 'factory.yml'),
    `checks:\n  services:\n    stack: ${file}\n`,
  );
  await writeFile(path.join(repo, 'compose.test.yaml'), 'services: {}\n');
  return readStackConfig(repo);
}

describe('factorydeck runner start: a test stack that does not start', () => {
  it('fails without a Docker daemon, then without Compose, adding no event', async () => {
    await project(t);
    await open(t, 'no-daemon');
    expect(await runOnce(t)).toEqual(
      failure(
        "This runner has no Docker daemon: the project's test stack cannot start.",
      ),
    );
    expect(await dockerCalls(t)).toEqual(['info']);
    expect(messages(t)).toEqual([]);
    expect(await agentStarted(t)).toBe(false);
  });

  it('fails without Docker Compose', async () => {
    await project(t);
    await open(t, 'no-compose');
    expect(await runOnce(t)).toEqual(
      failure(
        "This runner has no Docker Compose: the project's test stack cannot start.",
      ),
    );
    expect(await dockerCalls(t)).toEqual(['info', 'compose version']);
  });

  it("fails with Compose's last error line, masked and cut, then removes the stack", async () => {
    await project(t);
    const long = 'x'.repeat(600);
    await script(
      t,
      'up.sh',
      `echo 'Pulling db' >&2\necho 'Error: token ghp_${'a'.repeat(36)} ${long}' >&2\necho '  ' >&2\nexit 1`,
    );
    const done = (await runOnce(t)) as { failure: string };
    expect(done.failure).toMatch(
      /^Could not start the test stack: Error: token \[secret\] x+…$/,
    );
    expect(done.failure).toHaveLength(500);
    expect(messages(t)).toEqual([
      'action: Start the test stack (compose.test.yaml)',
    ]);
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    expect(await agentStarted(t)).toBe(false);
  });

  it('fails a template whose port is not published', async () => {
    await project(
      t,
      "checks:\n  services:\n    stack: compose.test.yaml\n    stack_env:\n      API_URL: 'http://${db:9999}'\n",
    );
    expect(await runOnce(t)).toEqual(
      failure(
        'Could not start the test stack: ${db:9999} in API_URL is not a published port',
      ),
    );
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
    expect(await agentStarted(t)).toBe(false);
  });

  it('stops a stack not healthy after 5 minutes and names the service', async () => {
    await project(t);
    await script(t, 'up.sh', 'wait_for never');
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await until(async () => expect(await dockerCalls(t)).toContain(UP));
    t.clock.advance(299_999);
    await waitReal(100);
    expect(routesOf(t, `POST /api/cli/runner/runs/41/complete`)).toEqual([]);
    t.clock.advance(1);
    expect(await completed(t)).toEqual(
      failure(
        'Could not start the test stack: cache is not healthy after 5 min',
      ),
    );
    await until(async () => expect((await dockerCalls(t)).at(-1)).toBe(DOWN));
  });
});
