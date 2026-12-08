import { chmod, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import packageJson from '../package.json' with { type: 'json' };
import { runIn } from './test/fake-context.ts';
import {
  OK,
  WARNING,
  beats,
  connected,
  entry,
  heartbeats,
  runnerTest,
  saveServers,
} from './test/runner-fixtures.ts';

const t = runnerTest();

describe('factorydeck runner start: the login', () => {
  it('uses the only login of credentials.json', async () => {
    beats(t, [OK]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: [...connected(t.server.origin), 'Runner stopped.'],
      stderr: [WARNING],
    });
    expect(heartbeats(t)[0]?.authorization).toBe('Bearer fdk_a');
  });

  it('uses the login of the <url> or --server among several', async () => {
    await saveServers(t, {
      'https://b.example.test': entry('fdk_b'),
      [t.server.origin]: entry('fdk_a'),
    });
    beats(t, [OK]);
    expect(
      (await runIn(t.context, ['runner', 'start', `${t.server.origin}/`])).code,
    ).toBe(0);
    beats(t, [OK]);
    expect(
      (await runIn(t.context, ['runner', 'start', '--server', t.server.origin]))
        .code,
    ).toBe(0);
    expect(heartbeats(t).map((beat) => beat.authorization)).toEqual(
      Array.from({ length: 4 }, () => 'Bearer fdk_a'),
    );
  });

  it('asks for a login when there is none', async () => {
    await saveServers(t, {});
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 1,
      stdout: [],
      stderr: ['Not logged in. Run factorydeck login <url>.'],
    });
  });

  it('lists the instances, sorted, when there are several', async () => {
    await saveServers(t, {
      'https://z.example.test': entry('fdk_z'),
      'http://a.example.test': entry('fdk_a'),
      'https://b.example.test': entry('fdk_b'),
    });
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 2,
      stdout: [],
      stderr: [
        'Several instances: run factorydeck runner start <url>.',
        'http://a.example.test',
        'https://b.example.test',
        'https://z.example.test',
      ],
    });
  });

  it('asks for a login to a server this machine has none for', async () => {
    expect(
      await runIn(t.context, [
        'runner',
        'start',
        'https://other.example.test/x',
      ]),
    ).toEqual({
      code: 1,
      stdout: [],
      stderr: [
        'Not logged in to https://other.example.test. Run factorydeck login https://other.example.test.',
      ],
    });
    expect(heartbeats(t)).toEqual([]);
  });

  it('says when credentials.json cannot be read', async () => {
    await writeFile(t.context.credentials, '{ not json');
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Could not read ${t.context.credentials}.`],
    });
  });

  it('refuses Windows after the usage errors and before reading any file', async () => {
    t.context.platform = 'win32';
    await writeFile(t.context.credentials, '{ not json');
    expect(
      (await runIn(t.context, ['runner', 'start', '--slots', '0'])).code,
    ).toBe(2);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 2,
      stdout: [],
      stderr: [
        'Runners run on Linux or macOS: use WSL, a container or a virtual machine.',
      ],
    });
  });
});

describe('factorydeck runner start: the heartbeats', () => {
  it('sends the instance, version, agents, labels and slots, with start until the first 200', async () => {
    const bin = path.join(t.context.homedir, 'bin');
    await mkdir(bin);
    for (const name of ['claude', 'codex']) {
      await writeFile(path.join(bin, name), '');
      await chmod(path.join(bin, name), 0o755);
    }
    t.context.env = { ...t.context.env, PATH: bin };
    beats(t, [{ status: 503 }, OK, OK]);
    const ran = await runIn(t.context, [
      'runner',
      'start',
      '--slots',
      '3',
      '--label',
      'GPU',
      '--label',
      'arm64',
    ]);
    expect(ran).toEqual({
      code: 0,
      stdout: [
        ...connected(
          t.server.origin,
          'Agents: claude-code, codex · Slots: 3 · Labels: arm64, gpu',
        ),
        'Runner stopped.',
      ],
      stderr: [WARNING, `Could not reach ${t.server.origin}, retrying.`],
    });
    const bodies = heartbeats(t).map((beat) => beat.body);
    const instance = (bodies[0] as { instance: string }).instance;
    expect(instance).toMatch(/^[A-Za-z0-9_-]{24}$/);
    const sent = {
      instance,
      version: packageJson.version,
      agents: ['claude-code', 'codex'],
      labels: ['arm64', 'gpu'],
      trackers: [],
      slots: 3,
      runs: [],
    };
    expect(bodies).toEqual([
      { ...sent, start: true },
      { ...sent, start: true },
      sent,
      sent,
    ]);
    expect(Object.keys(bodies[0] as object)).toEqual([
      'instance',
      'start',
      'version',
      'agents',
      'labels',
      'trackers',
      'slots',
      'runs',
    ]);
  });

  it('advertises linear when LINEAR_API_KEY is set, after the labels of its connected line', async () => {
    t.context.env = { ...t.context.env, LINEAR_API_KEY: ' lin_api_example ' };
    beats(t, [OK]);
    expect(
      await runIn(t.context, ['runner', 'start', '--label', 'gpu']),
    ).toEqual({
      code: 0,
      stdout: [
        ...connected(
          t.server.origin,
          'Agents: none · Slots: 1 · Labels: gpu · Trackers: linear',
        ),
        'Runner stopped.',
      ],
      stderr: [WARNING],
    });
    expect(heartbeats(t)[0]?.body).toMatchObject({ trackers: ['linear'] });
  });

  it.each(['', '   '])(
    'advertises no tracker with LINEAR_API_KEY %j',
    async (value) => {
      t.context.env = { ...t.context.env, LINEAR_API_KEY: value };
      beats(t, [OK]);
      expect(await runIn(t.context, ['runner', 'start'])).toMatchObject({
        stdout: [...connected(t.server.origin), 'Runner stopped.'],
      });
      expect(heartbeats(t)[0]?.body).toMatchObject({ trackers: [] });
    },
  );

  it('makes a new instance at each start', async () => {
    beats(t, [OK]);
    await runIn(t.context, ['runner', 'start']);
    beats(t, [OK]);
    await runIn(t.context, ['runner', 'start']);
    const [first, , second] = heartbeats(t).map(
      (beat) => (beat.body as { instance: string }).instance,
    );
    expect(first).not.toBe(second);
  });

  it.each([
    [{ runnerId: 1, heartbeatSeconds: 5 }, 5_000],
    [{ runnerId: 1, heartbeatSeconds: 300 }, 300_000],
    [{ runnerId: 1, heartbeatSeconds: 4 }, 30_000],
    [{ runnerId: 1, heartbeatSeconds: 301 }, 30_000],
    [{ runnerId: 1, heartbeatSeconds: 12.5 }, 30_000],
    [{ runnerId: 1, heartbeatSeconds: '10' }, 30_000],
    [{ runnerId: 1 }, 30_000],
    ['not an object', 30_000],
  ])('waits after an answer of %j for %i ms', async (body, wait) => {
    beats(t, [
      { status: 200, body },
      { status: 200, body },
    ]);
    await runIn(t.context, ['runner', 'start']);
    expect(t.context.sleeps).toEqual([wait, wait]);
  });

  it('counts a 200 whose body cannot be read as connected, with 30 seconds', async () => {
    beats(t, [{ status: 200 }]);
    const ran = await runIn(t.context, ['runner', 'start']);
    expect(ran.stdout).toEqual([
      ...connected(t.server.origin),
      'Runner stopped.',
    ]);
    expect(t.context.sleeps).toEqual([30_000]);
  });
});
