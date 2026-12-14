import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '../team/token-cipher.ts';
import { DAY_MS, START } from '../test/auth-app.ts';
import {
  FACTORY,
  addProject,
  collectedProject,
  gitHostAnswer,
  managerId,
  putTracker,
  storedProject,
} from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  GOOD_KEY,
  SECRET_BYTES,
  asManager,
  created,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

const LATER = new Date(START.getTime() + DAY_MS);

describe('PUT /api/admin/projects/<id>/tracker', () => {
  it('stores a connection with its filters, checked with Linear, and the own key encrypted', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject({ team: 'ENG' });
    h.clock = LATER;
    const answer = await putTracker(cookie, id, {
      connection,
      team: ' eng ',
      project: 'project-web',
      label: 'factory',
      token: ` ${GOOD_KEY} `,
      other: 1,
    });
    expect(answer).toMatchObject({
      status: 200,
      body: {
        team: 'ENG',
        effectiveTeam: 'ENG',
        project: { id: 'project-web', name: 'Web app' },
        label: 'factory',
        ownToken: { setAt: LATER.toISOString() },
      },
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      key: GOOD_KEY,
      variables: {
        team: 'ENG',
        project: 'project-web',
        withProject: true,
        label: 'factory',
        withLabel: true,
        states: [
          'Todo',
          'In Progress',
          'Backlog',
          'In Review',
          'Canceled',
          'Done',
        ],
      },
    });
    const row = await storedProject(id);
    expect(row).toMatchObject({
      trackerConnectionId: connection,
      trackerTeam: 'ENG',
      trackerProjectId: 'project-web',
      trackerProjectName: 'Web app',
      trackerLabel: 'factory',
      trackerTokenSetAt: LATER,
      trackerTokenSetBy: await managerId(),
      trackerChanges: 1,
    });
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'project-tracker', projectId: id },
        row?.trackerTokenCiphertext ?? '',
      ),
    ).toBe(GOOD_KEY);
  });

  it('reads an absent or null filter as none, and uses the connection key without an own key', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject();
    expect(
      await putTracker(cookie, id, {
        connection,
        team: null,
        project: null,
      }),
    ).toMatchObject({
      status: 200,
      body: {
        team: null,
        effectiveTeam: 'ENG',
        project: null,
        label: null,
        ownToken: null,
      },
    });
    expect(calls[1]).toMatchObject({
      key: GOOD_KEY,
      variables: { team: 'ENG', withProject: false, withLabel: false },
    });
    expect(await storedProject(id)).toMatchObject({
      trackerTeam: null,
      trackerProjectId: null,
      trackerProjectName: null,
      trackerLabel: null,
      trackerTokenCiphertext: null,
    });
  });

  it('uses the own key for the check, keeps it across a filter and a connection change, and removes it with null', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const other = await created(cookie, 'Other Linear', 'OPS');
    const id = await collectedProject();
    const ciphertext = encryptSecret(
      SECRET_BYTES,
      { kind: 'project-tracker', projectId: id },
      GOOD_KEY,
    );
    await putTracker(cookie, id, { connection, token: GOOD_KEY });
    const kept = (await storedProject(id))?.trackerTokenCiphertext;
    expect(kept).not.toBeNull();
    expect(kept).not.toBe(ciphertext);

    expect(
      await putTracker(cookie, id, { connection, label: 'web' }),
    ).toMatchObject({ status: 200, body: { label: 'web', ownToken: {} } });
    expect(await storedProject(id)).toMatchObject({
      trackerTokenCiphertext: kept,
      trackerTokenSetAt: START,
    });
    expect(await putTracker(cookie, id, { connection: other })).toMatchObject({
      status: 200,
      body: { effectiveTeam: 'OPS', ownToken: {} },
    });
    expect(await storedProject(id)).toMatchObject({
      trackerTokenCiphertext: kept,
    });
    expect(calls.at(-1)).toMatchObject({ variables: { team: 'OPS' } });

    expect(
      await putTracker(cookie, id, { connection: other, token: null }),
    ).toMatchObject({ status: 200, body: { ownToken: null } });
    expect(await storedProject(id)).toMatchObject({
      trackerTokenCiphertext: null,
      trackerTokenSetAt: null,
      trackerTokenSetBy: null,
    });
  });

  it('sets the git host back without a secret key, clearing every tracker field', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const id = await collectedProject();
    await putTracker(cookie, id, {
      connection,
      team: 'ENG',
      project: 'project-web',
      label: 'web',
      token: GOOD_KEY,
    });
    h.secretKey = undefined;
    expect(await putTracker(cookie, id, { connection: null })).toEqual({
      status: 200,
      body: gitHostAnswer(FACTORY),
    });
    expect(await storedProject(id)).toMatchObject({
      trackerConnectionId: null,
      trackerTeam: null,
      trackerProjectId: null,
      trackerProjectName: null,
      trackerLabel: null,
      trackerTokenCiphertext: null,
      trackerTokenSetAt: null,
      trackerTokenSetBy: null,
      trackerChanges: 2,
    });
  });

  it('sets the git host for a project never collected, and unknown fields are ignored', async () => {
    const cookie = await asManager();
    const id = await addProject();
    expect(
      await putTracker(cookie, id, { connection: null, team: 'ENG', x: 1 }),
    ).toEqual({ status: 200, body: gitHostAnswer(null) });
    expect(await storedProject(id)).toMatchObject({ trackerChanges: 0 });
  });
});
