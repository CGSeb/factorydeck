import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, trackerConnection } from '../db/schema.ts';
import { DEMO_LINEAR, fakeLinear } from '../demo/fake-linear.ts';
import {
  addJob,
  addProject,
  collectedProject,
  invalid,
  putTracker,
  refused,
  setUp,
  storedProject,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  SECRET,
  asManager,
  created,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

describe('the body of PUT', () => {
  it('refuses each malformed field with that field, before anything else', async () => {
    const { cookie, id, calls } = await setUp();
    const connectionField = invalid(
      'connection',
      'Connection must be null or the id of a connection',
    );
    for (const body of [
      'not json',
      '[1]',
      {},
      { connection: 0 },
      { connection: -1 },
      { connection: 1.5 },
      { connection: '1' },
      { connection: true },
    ]) {
      expect(await putTracker(cookie, id, body)).toEqual(connectionField);
    }
    expect(
      await putTracker(cookie, id, { connection: 1, team: 5, label: 5 }),
    ).toEqual(invalid('team', 'Team must be text or null'));
    expect(
      await putTracker(cookie, id, { connection: 1, team: 'e-ng' }),
    ).toEqual(
      invalid(
        'team',
        'Team must be a team key: a capital letter, then up to 9 capital letters or digits',
      ),
    );
    expect(await putTracker(cookie, id, { connection: 1, team: '  ' })).toEqual(
      invalid('team', 'Team is required'),
    );
    expect(await putTracker(cookie, id, { connection: 1, project: 7 })).toEqual(
      invalid(
        'project',
        'Project must be the id of a Linear project, of 1 to 200 characters, or null',
      ),
    );
    for (const label of [7, ' ', 'x'.repeat(81)]) {
      expect(await putTracker(cookie, id, { connection: 1, label })).toEqual(
        invalid('label', 'Label must be text of 1 to 80 characters, or null'),
      );
    }
    expect(await putTracker(cookie, id, { connection: 1, token: 7 })).toEqual(
      invalid('token', 'Token must be text or null'),
    );
    expect(
      await putTracker(cookie, id, { connection: 1, token: 'x'.repeat(513) }),
    ).toEqual(invalid('token', 'Token must be at most 512 characters'));
    expect(
      await putTracker(cookie, id, { connection: null, label: 7 }),
    ).toEqual(
      invalid('label', 'Label must be text of 1 to 80 characters, or null'),
    );
    expect(calls).toHaveLength(1);
  });

  it('keeps a label of 80 characters, trimmed', async () => {
    const label = 'l'.repeat(80);
    const { cookie, id, connection } = await setUp();
    h.linear = fakeLinear({
      ...DEMO_LINEAR,
      labels: [{ name: label, team: 'ENG' }],
    });
    expect(
      await putTracker(cookie, id, { connection, label: ` ${label} ` }),
    ).toMatchObject({ status: 200, body: { label } });
  });

  it('answers 404 for a project that does not exist, before the body', async () => {
    const cookie = await asManager();
    expect(await putTracker(cookie, 999, 'not json')).toEqual({
      status: 404,
      body: { error: 'Not found' },
    });
  });

  it('answers CONNECTION_NOT_FOUND for a positive integer that is no connection', async () => {
    const { cookie, id } = await setUp();
    expect(await putTracker(cookie, id, { connection: 999 })).toEqual({
      status: 404,
      body: {
        error: 'CONNECTION_NOT_FOUND',
        message: 'No connection has this id.',
        field: 'connection',
      },
    });
  });
});

describe('the order of the refusals of PUT with a connection', () => {
  it('answers NOT_COLLECTED before JOBS_RUNNING, then NO_SECRET_KEY, then KEY_UNREADABLE', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await addProject();
    await addJob(id, 'queued');
    h.secretKey = undefined;
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'NOT_COLLECTED',
        'Collect the project once before choosing its tracker.',
        409,
      ),
    );
    const other = await collectedProject(
      {},
      'Other',
      'github.com/example-org/other',
    );
    await addJob(other, 'running');
    expect(await putTracker(cookie, other, { connection })).toEqual(
      refused(
        'JOBS_RUNNING',
        "Wait for the project's queued and running jobs to end.",
        409,
      ),
    );
    const idle = await collectedProject(
      {},
      'Idle',
      'github.com/example-org/idle',
    );
    await addJob(idle, 'succeeded');
    expect(await putTracker(cookie, idle, { connection })).toEqual(
      refused(
        'NO_SECRET_KEY',
        'No secret key: set FACTORYDECK_SECRET_KEY',
        503,
      ),
    );
    h.secretKey = SECRET;
    await h.db
      .update(trackerConnection)
      .set({ tokenCiphertext: 'v1:broken' })
      .where(eq(trackerConnection.id, connection));
    expect(await putTracker(cookie, idle, { connection })).toEqual({
      status: 422,
      body: {
        error: 'KEY_UNREADABLE',
        message: 'The API key cannot be decrypted: set it again.',
        field: 'token',
      },
    });
    expect(
      await putTracker(cookie, idle, { connection, token: GOOD_KEY }),
    ).toMatchObject({ status: 200 });
  });

  it('answers KEY_UNREADABLE for an own key that cannot be decrypted', async () => {
    const { cookie, id, connection } = await setUp();
    await putTracker(cookie, id, { connection, token: GOOD_KEY });
    await h.db
      .update(project)
      .set({ trackerTokenCiphertext: 'v1:broken' })
      .where(eq(project.id, id));
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 422,
      body: { error: 'KEY_UNREADABLE' },
    });
    expect(
      await putTracker(cookie, id, { connection, token: null }),
    ).toMatchObject({ status: 200, body: { ownToken: null } });
  });

  it('answers JOBS_RUNNING for a change to the git host, never for the same settings', async () => {
    const { cookie, id, connection } = await setUp();
    await putTracker(cookie, id, { connection });
    await addJob(id, 'queued');
    const jobsRunning = refused(
      'JOBS_RUNNING',
      "Wait for the project's queued and running jobs to end.",
      409,
    );
    expect(await putTracker(cookie, id, { connection: null })).toEqual(
      jobsRunning,
    );
    expect(await putTracker(cookie, id, { connection, label: 'web' })).toEqual(
      jobsRunning,
    );
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 200,
    });
    expect(await storedProject(id)).toMatchObject({
      trackerConnectionId: connection,
      trackerLabel: null,
      trackerChanges: 1,
    });
  });

  it('sees a job queued while Linear is read, under the collection lock', async () => {
    const { cookie, id, connection } = await setUp();
    const fake = fakeLinear(DEMO_LINEAR);
    h.linear = async (request) => {
      await addJob(id, 'queued');
      return fake(request);
    };
    expect(await putTracker(cookie, id, { connection })).toEqual(
      refused(
        'JOBS_RUNNING',
        "Wait for the project's queued and running jobs to end.",
        409,
      ),
    );
    expect(await storedProject(id)).toMatchObject({
      trackerConnectionId: null,
      trackerChanges: 0,
    });
  });

  it('answers CONNECTION_NOT_FOUND for a connection removed while Linear is read', async () => {
    const { cookie, id, connection } = await setUp();
    const fake = fakeLinear(DEMO_LINEAR);
    h.linear = async (request) => {
      await h.db
        .delete(trackerConnection)
        .where(eq(trackerConnection.id, connection));
      return fake(request);
    };
    expect(await putTracker(cookie, id, { connection })).toMatchObject({
      status: 404,
      body: { error: 'CONNECTION_NOT_FOUND' },
    });
  });
});
