import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { account } from '../db/schema.ts';
import { START, signedIn } from '../test/auth-app.ts';
import {
  FACTORY,
  LINEAR_STATES,
  addProject,
  collectedProject,
  getTracker,
  gitHostAnswer,
  managerId,
  putTracker,
} from '../test/project-tracker.ts';
import { setFactory } from '../test/project-tracker-jira.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  asDev,
  asManager,
  created,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

describe('GET /api/admin/projects/<id>/tracker', () => {
  it('answers the git host as tracker, with the stored factory.yml values, without a secret key', async () => {
    const cookie = await asManager();
    const id = await collectedProject({
      team: 'eng',
      project: 'Web app',
      label: 'factory',
    });
    h.secretKey = undefined;
    await setFactory({ trackerUnclosed: ['ENG-3'] });
    expect(await getTracker(cookie, id)).toEqual({
      status: 200,
      body: gitHostAnswer({
        ...FACTORY,
        team: 'eng',
        project: 'Web app',
        label: 'factory',
      }),
    });
  });

  it('answers a null factory before the first successful collection', async () => {
    const cookie = await asManager();
    const id = await addProject();
    expect(await getTracker(cookie, id)).toEqual({
      status: 200,
      body: gitHostAnswer(null),
    });
  });

  it('answers a factory without a tracker section as the git host', async () => {
    const cookie = await asManager();
    const id = await collectedProject({ kind: null, done: null });
    expect(await getTracker(cookie, id)).toMatchObject({
      status: 200,
      body: {
        factory: {
          kind: null,
          team: null,
          project: null,
          label: null,
          done: null,
          states: LINEAR_STATES,
        },
      },
    });
  });

  it('answers the chosen connection, its effective team and the own key, never a key', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject();
    expect(
      await putTracker(cookie, id, {
        connection,
        project: 'project-web',
        label: ' web ',
        token: GOOD_KEY,
      }),
    ).toMatchObject({ status: 200 });
    await setFactory({ trackerUnclosed: ['ENG-3'] });
    const answer = await getTracker(cookie, id);
    expect(answer).toEqual({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        connection: {
          id: connection,
          name: 'Acme Linear',
          kind: 'linear',
          site: 'example',
        },
        team: null,
        effectiveTeam: 'ENG',
        project: { id: 'project-web', name: 'Web app' },
        label: 'web',
        ownToken: {
          setAt: START.toISOString(),
          setBy: { id: await managerId(), name: 'Ada' },
        },
        factory: FACTORY,
        unclosed: [],
      },
    });
    expect(JSON.stringify(answer)).not.toContain('v1:');
    expect(JSON.stringify(answer)).not.toContain(GOOD_KEY);
  });

  it('answers a null setBy once that account is removed', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject();
    await h.addAccount('eve@example.test', { role: 'manager', name: 'Eve' });
    const eve = await signedIn(h.app(), 'eve@example.test');
    await putTracker(eve, id, { connection, token: GOOD_KEY });
    await h.db.delete(account).where(eq(account.email, 'eve@example.test'));
    expect(await getTracker(cookie, id)).toMatchObject({
      body: { ownToken: { setAt: START.toISOString(), setBy: null } },
    });
  });

  it('answers 404 for an unknown project or an id that is not a positive integer', async () => {
    const cookie = await asManager();
    for (const id of [999, 0, -1, 'abc', '1.5']) {
      expect(await getTracker(cookie, id)).toEqual({
        status: 404,
        body: { error: 'Not found' },
      });
    }
  });

  it('is for managers only', async () => {
    const id = await collectedProject();
    const cookie = await asDev();
    expect(await getTracker(cookie, id)).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
    expect(await putTracker(cookie, id, { connection: null })).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
    const response = await h
      .app()
      .request(`/api/admin/projects/${String(id)}/tracker`);
    expect(response.status).toBe(401);
  });

  it('answers unreachable when the database does not answer', async () => {
    const cookie = await asManager();
    const id = await collectedProject();
    h.databaseUp = () => false;
    for (const answer of [
      await getTracker(cookie, id),
      await putTracker(cookie, id, { connection: null }),
    ]) {
      expect(answer).toEqual({
        status: 503,
        body: { status: 'unreachable', refreshSeconds: 10 },
      });
    }
  });
});
