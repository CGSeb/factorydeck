import { describe, expect, it } from 'vitest';
import { runner } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { BEAT, LATER_BEAT, answer } from '../test/runner-heartbeat.ts';
import {
  NOT_RESPONDING_MS,
  RUNNERS,
  runnerListTest,
} from '../test/runner-list.ts';

const r = runnerListTest();
const { t } = r;

describe('GET /api/runners', () => {
  it('lists every runner with its account, state, lists, slots, busy runs and version', async () => {
    const { id } = await r.startRunner('build-box', t.cookie, {
      ...BEAT,
      agents: ['claude-code', 'codex'],
      labels: ['gpu'],
      slots: 3,
    });
    await r.addRun(id, 1);
    await r.addRun(id, 2, START);
    expect(await answer(await r.list())).toEqual({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        cliLatestVersion: null,
        runners: [
          {
            id,
            name: 'build-box',
            account: { id: t.adaId, name: 'Ada' },
            runnerToken: null,
            online: true,
            lastSeenAt: START.toISOString(),
            agents: ['claude-code', 'codex'],
            labels: ['gpu'],
            trackers: [],
            slots: 3,
            busy: 1,
            runningJobs: [
              {
                id: expect.any(Number) as number,
                runId: expect.any(Number) as number,
                kind: 'build',
                project: 'shop',
                projectName: 'Shop',
                issue: { number: 1, reference: '1', title: null },
                issueKind: null,
                pullRequest: null,
                startedAt: START.toISOString(),
                pausedUntil: null,
                cancelRequested: false,
              },
            ],
            version: '2.2.0',
            updateAvailable: false,
            ownProjects: null,
            allowedProjects: 'all',
          },
        ],
      },
    });
  });

  it('answers an empty list with no runner', async () => {
    expect(await answer(await r.list())).toEqual({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        cliLatestVersion: null,
        runners: [],
      },
    });
  });

  it('says which runner is older than the latest CLI version, online or not', async () => {
    t.h.cliLatestVersion = '2.4.0';
    await r.startRunner('older', t.cookie, { ...BEAT, version: '2.3.9' });
    t.later(NOT_RESPONDING_MS);
    await r.startRunner('latest', t.cookie, { ...BEAT, version: '2.4.0' });
    await r.startRunner('newer', t.cookie, { ...BEAT, version: '2.10.0' });
    await r.startRunner('candidate', t.cookie, {
      ...BEAT,
      version: '2.4.0-rc.1',
    });
    await r.startRunner('custom', t.cookie, { ...BEAT, version: 'dev' });
    const body = (await (await r.list()).json()) as {
      cliLatestVersion: unknown;
      runners: { name: string; online: boolean; updateAvailable: unknown }[];
    };
    expect(body.cliLatestVersion).toBe('2.4.0');
    expect(
      body.runners.map(({ name, online, updateAvailable }) => [
        name,
        online,
        updateAvailable,
      ]),
    ).toEqual([
      ['candidate', true, true],
      ['custom', true, false],
      ['latest', true, false],
      ['newer', true, false],
      ['older', false, true],
    ]);
  });

  it('says no runner has an update while the latest CLI version is unknown', async () => {
    t.h.cliLatestVersion = null;
    await r.startRunner('older', t.cookie, { ...BEAT, version: '0.0.1' });
    const body = (await (await r.list()).json()) as {
      cliLatestVersion: unknown;
      runners: { updateAvailable: unknown }[];
    };
    expect(body.cliLatestVersion).toBeNull();
    expect(body.runners.map(({ updateAvailable }) => updateAvailable)).toEqual([
      false,
    ]);
  });

  it('counts a runner online under 90 seconds and not responding from then on', async () => {
    await r.startRunner('laptop');
    t.later(NOT_RESPONDING_MS - 1);
    const online = (await (await r.list()).json()) as {
      runners: { online: boolean }[];
    };
    expect(online.runners[0]?.online).toBe(true);
    t.later(1);
    const quiet = (await (await r.list()).json()) as {
      runners: { online: boolean }[];
    };
    expect(quiet.runners[0]?.online).toBe(false);
  });

  it('puts online runners first, then sorts by name without letter case, then by id', async () => {
    const quiet = await r.startRunner('aardvark');
    t.later(NOT_RESPONDING_MS);
    await r.startRunner('zeta');
    await r.startRunner('Beta');
    await r.startRunner('alpha');
    await r.startRunner('beta');
    expect(await r.names()).toEqual([
      'alpha',
      'Beta',
      'beta',
      'zeta',
      'aardvark',
    ]);
    expect(quiet.id).toBeGreaterThan(0);
  });

  it('leaves out a runner whose connection is past its 30 days', async () => {
    await r.startRunner('old-box');
    await r.expireConnections();
    expect(await r.names()).toEqual([]);
  });

  it('answers any signed-in account, and 503 while the database is unreachable', async () => {
    await r.startRunner('laptop');
    expect((await r.list(r.managerCookie)).status).toBe(200);
    const response = await t.h
      .app(false)
      .request(RUNNERS, { headers: { cookie: t.cookie } });
    expect(await answer(response)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
  });

  it('answers 401 without a session', async () => {
    expect((await t.get(RUNNERS)).status).toBe(401);
  });
});

describe('DELETE /api/runners/<id>', () => {
  it('removes a not-responding idle runner, keeps its connection, and a heartbeat brings it back with a new id', async () => {
    const { token, id } = await r.startRunner('laptop');
    await r.addRun(id, 1, START);
    t.later(NOT_RESPONDING_MS);
    const response = await r.remove(id);
    expect(response.status).toBe(204);
    expect(await r.names()).toEqual([]);
    expect(await answer(await r.remove(id))).toEqual({
      status: 404,
      body: { error: 'Runner not found' },
    });
    const back = await t.beat(token, LATER_BEAT);
    expect(back.status).toBe(200);
    const { runnerId } = (await back.json()) as { runnerId: number };
    expect(runnerId).not.toBe(id);
    expect(await r.names()).toEqual(['laptop']);
  });

  it('answers 403 to a dev before looking at the runner', async () => {
    const { id } = await r.startRunner('laptop');
    t.later(NOT_RESPONDING_MS);
    for (const target of [id, 999, 'abc']) {
      expect(await answer(await r.remove(target, t.cookie))).toEqual({
        status: 403,
        body: { error: 'Managers only' },
      });
    }
    expect(await r.names()).toEqual(['laptop']);
  });

  it.each(['999', 'abc', '0', '1.5', '-1', '99999999999999999999'])(
    'answers 404 to the id %s',
    async (target) => {
      expect(await answer(await r.remove(target))).toEqual({
        status: 404,
        body: { error: 'Runner not found' },
      });
    },
  );

  it('answers 409 to an online runner, before a held job', async () => {
    const { id } = await r.startRunner('laptop');
    await r.addRun(id, 1);
    t.later(NOT_RESPONDING_MS - 1);
    expect(await answer(await r.remove(id))).toEqual({
      status: 409,
      body: { error: 'laptop is online' },
    });
  });

  it('answers 409 to a not-responding runner that still holds a job', async () => {
    const { id } = await r.startRunner('laptop');
    await r.addRun(id, 1);
    t.later(NOT_RESPONDING_MS);
    expect(await answer(await r.remove(id))).toEqual({
      status: 409,
      body: { error: 'laptop still holds a job' },
    });
    expect(await r.names()).toEqual(['laptop']);
  });

  it('answers 404 for a runner whose connection is past its 30 days', async () => {
    const { id } = await r.startRunner('laptop');
    t.later(NOT_RESPONDING_MS);
    await r.expireConnections();
    expect(await answer(await r.remove(id))).toEqual({
      status: 404,
      body: { error: 'Runner not found' },
    });
    expect(await t.h.db.select({ id: runner.id }).from(runner)).toHaveLength(1);
  });

  it('answers 503 while the database is unreachable', async () => {
    const { id } = await r.startRunner('laptop');
    t.later(NOT_RESPONDING_MS);
    const response = await t.h.app(false).request(`${RUNNERS}/${String(id)}`, {
      method: 'DELETE',
      headers: { cookie: r.managerCookie },
    });
    expect(response.status).toBe(503);
  });
});
