import { describe, expect, it } from 'vitest';
import {
  RUN,
  acceptRuns,
  claims,
  completeKey,
  completed,
  fakeClaude,
  jobTest,
  makeRemote,
  messages,
  open,
  pass,
  passUntil,
  routesOf,
  start,
  stop,
  text,
  until,
} from './test/job-fixtures.ts';
import { FAKE_DOCKER, fakeDocker } from './test/docker-fixtures.ts';
import { BEAT, CLAIM, WARNING } from './test/runner-fixtures.ts';

const t = jobTest();

function keys(): string[] {
  return t.server.received
    .map((received) => `${received.method} ${received.path}`)
    .filter((key) => key === BEAT || key === CLAIM);
}

describe('factorydeck runner start: claiming jobs', () => {
  it('claims after its first heartbeat, then every 5 seconds', async () => {
    void start(t);
    await pass(t, 5000);
    await pass(t, 5000);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(2));
    expect(keys()[0]).toBe(BEAT);
    expect(t.clock.sleeps.filter((ms) => ms === 5000).length).toBeGreaterThan(
      1,
    );
    const firstBeat = routesOf(t, BEAT)[0]?.body as { instance: string };
    expect(routesOf(t, CLAIM)[0]?.body).toEqual({
      instance: firstBeat.instance,
      roleAgents: true,
    });
  });

  it('waits between its first claims when its first heartbeat answers during the leftover cleanup', async () => {
    await fakeDocker(
      t.bin,
      FAKE_DOCKER.replace(
        '"compose ls -a --format json") ',
        '"compose ls -a --format json") wait_for listed; ',
      ),
    );
    const waitsBeforeClaim: number[] = [];
    t.server.route(CLAIM, () => {
      waitsBeforeClaim.push(t.clock.sleeps.filter((ms) => ms === 5000).length);
      return { status: 204 };
    });
    void start(t);
    await until(() => expect(t.context.stdout).toContain('Waiting for jobs.'));
    await open(t, 'listed');
    await pass(t, 5000);
    await pass(t, 5000);
    await until(() => expect(waitsBeforeClaim.length).toBeGreaterThan(2));
    expect(waitsBeforeClaim.slice(0, 3)).toEqual([0, 1, 2]);
  });

  it('claims nothing without an agent', async () => {
    t.context.env = { ...t.context.env, PATH: '' };
    void start(t);
    await pass(t, 30_000);
    await pass(t, 30_000);
    await until(() => expect(routesOf(t, BEAT).length).toBeGreaterThan(2));
    expect(routesOf(t, CLAIM)).toEqual([]);
  });

  it('claims nothing more while its slots are full', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Working')}\nwait_for never`);
    claims(t, [RUN]);
    acceptRuns(t);
    void start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    const claimed = routesOf(t, CLAIM).length;
    for (let beat = 0; beat < 3; beat += 1) await pass(t, 30_000);
    await until(() => expect(routesOf(t, BEAT).length).toBeGreaterThan(3));
    expect(routesOf(t, CLAIM)).toHaveLength(claimed);
  });

  it('claims again only after the next heartbeat succeeds once told to send one first', async () => {
    claims(t, [{ status: 409, body: { error: 'Send a heartbeat first' } }]);
    void start(t);
    await pass(t, 5000);
    await pass(t, 30_000);
    await until(() => expect(routesOf(t, CLAIM).length).toBeGreaterThan(1));
    const order = keys();
    const refused = order.indexOf(CLAIM);
    const nextClaim = order.indexOf(CLAIM, refused + 1);
    expect(order.slice(refused + 1, nextClaim)).toContain(BEAT);
  });

  it.each([
    [
      { status: 409, body: { error: 'This runner was restarted elsewhere' } },
      'This runner was restarted elsewhere',
    ],
    [
      { status: 401, body: { error: 'Run factorydeck login' } },
      'Run factorydeck login %o',
    ],
  ])(
    'on a claim answered %j, drops its runs and exits 1',
    async (reply, message) => {
      await makeRemote(t);
      await fakeClaude(t, `${text('Working')}\nwait_for never`);
      claims(t, [RUN]);
      acceptRuns(t);
      const ran = start(t, ['--slots', '2']);
      await passUntil(t, 1000, () =>
        expect(messages(t)).toEqual(['text: Working']),
      );
      t.server.route(CLAIM, () => reply);
      let ended = false;
      void ran.then(() => {
        ended = true;
      });
      await passUntil(t, 5000, () => expect(ended).toBe(true));
      const { code, stderr, stdout } = await ran;
      expect(code).toBe(1);
      expect(stderr).toEqual([WARNING, message.replace('%o', t.server.origin)]);
      expect(stdout.at(-1)).toBe('#12 widgets (build): started');
      expect(routesOf(t, completeKey())).toEqual([]);
    },
  );

  it('skips a claim that gets no answer, with one message per outage', async () => {
    claims(t, [{ status: 503 }, { status: 500 }, { status: 502 }]);
    void start(t);
    await passUntil(t, 5000, () =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(4),
    );
    const ran = await stop(t);
    expect(ran.stderr).toEqual([
      WARNING,
      `Could not reach ${t.server.origin}, retrying.`,
    ]);
    expect(ran.code).toBe(0);
  });

  it('starts nothing from a job it cannot read, and says so once', async () => {
    claims(t, [
      { status: 200, body: { run: { id: 'x' } } },
      { status: 200, body: 'nonsense' },
      { status: 200, body: { run: { ...RUN, agent: '' } } },
      { status: 200, body: { run: { ...RUN, kind: 5 } } },
      { status: 200, body: { run: { ...RUN, kind: null } } },
    ]);
    void start(t);
    await passUntil(t, 5000, () =>
      expect(routesOf(t, CLAIM).length).toBeGreaterThan(6),
    );
    const ran = await stop(t);
    expect(ran.stderr).toEqual([
      WARNING,
      `Could not read the job sent by ${t.server.origin}.`,
    ]);
    expect(ran.stdout.filter((out) => out.startsWith('#'))).toEqual([]);
  });

  it('claims at once after a run ends', async () => {
    await makeRemote(t);
    acceptRuns(t);
    const order: string[] = [];
    t.server.route(CLAIM, () => {
      order.push('claim');
      return order.length === 1
        ? { status: 200, body: { run: RUN } }
        : { status: 204 };
    });
    t.server.route(completeKey(), () => {
      order.push('complete');
      return { status: 200, body: {} };
    });
    const before = t.clock.time;
    void start(t);
    await completed(t);
    await until(() => expect(order).toEqual(['claim', 'complete', 'claim']));
    expect(t.clock.time).toBe(before);
  });
});

describe('factorydeck runner start: a refused heartbeat while a job runs', () => {
  it('drops its runs, prints the message and exits 1', async () => {
    await makeRemote(t);
    await fakeClaude(t, `${text('Working')}\nwait_for never`);
    claims(t, [RUN]);
    acceptRuns(t);
    const ran = start(t);
    await passUntil(t, 1000, () =>
      expect(messages(t)).toEqual(['text: Working']),
    );
    t.beat = {
      status: 409,
      body: { error: 'This runner was restarted elsewhere' },
    };
    let ended = false;
    void ran.then(() => {
      ended = true;
    });
    await passUntil(t, 30_000, () => expect(ended).toBe(true));
    const { code, stderr } = await ran;
    expect(code).toBe(1);
    expect(stderr).toEqual([WARNING, 'This runner was restarted elsewhere']);
    expect(routesOf(t, completeKey())).toEqual([]);
  });
});
