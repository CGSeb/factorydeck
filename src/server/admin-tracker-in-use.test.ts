import { describe, expect, it } from 'vitest';
import { RESTRICT_VIOLATION, errorCode } from '../db/errors.ts';
import { project } from '../db/schema.ts';
import { trackerConnectionStore } from '../trackers/connections.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import { removeUnused } from './admin-tracker-routes.ts';
import { collectedProject, putTracker } from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  TRACKERS,
  asManager,
  call,
  change,
  created,
  stored,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

async function using(
  cookie: string,
  connection: number,
  name: string,
  team?: string,
): Promise<void> {
  const id = await collectedProject(
    {},
    name,
    `github.com/example-org/${name.toLowerCase().replaceAll(' ', '-')}`,
  );
  const answer = await putTracker(cookie, id, {
    connection,
    ...(team === undefined ? {} : { team }),
  });
  if (answer.status !== 200) {
    throw new Error(`Not chosen: ${JSON.stringify(answer)}`);
  }
}

describe('DELETE /api/admin/trackers/<id> of a connection in use', () => {
  it('answers CONNECTION_IN_USE with the projects sorted by name, and keeps it', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    const other = await created(cookie, 'Other Linear');
    await using(cookie, connection, 'shop');
    await using(cookie, connection, 'Admin', 'OPS');
    await using(cookie, other, 'Blog');
    expect(
      await call('DELETE', `${TRACKERS}/${String(connection)}`, cookie),
    ).toEqual({
      status: 409,
      body: {
        error: 'CONNECTION_IN_USE',
        message: 'Projects use this connection: Admin, shop.',
        projects: [
          { slug: 'admin', name: 'Admin' },
          { slug: 'shop', name: 'shop' },
        ],
      },
    });
    expect(await stored(connection)).toBeDefined();
  });

  it('removes a connection no project uses any longer', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    await using(cookie, connection, 'Shop');
    const [row] = await h.db.select({ id: project.id }).from(project);
    await putTracker(cookie, row?.id ?? 0, { connection: null });
    expect(
      await call('DELETE', `${TRACKERS}/${String(connection)}`, cookie),
    ).toEqual({ status: 204, body: null });
  });

  it('cannot be removed in the database while a project uses it', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    await using(cookie, connection, 'Shop');
    const failure: unknown = await trackerConnectionStore(h.db)
      .remove(connection)
      .catch((error: unknown) => error);
    expect(errorCode(failure)).toBe(RESTRICT_VIOLATION);
    expect(await stored(connection)).toBeDefined();
  });

  it('answers the projects when one chose the connection after they were listed', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    await using(cookie, connection, 'Shop');
    const projects = projectTrackerStore(h.db);
    let listed = 0;
    const removed = await removeUnused(
      {
        store: trackerConnectionStore(h.db),
        projects: {
          ...projects,
          using: (id) => {
            listed += 1;
            return listed === 1 ? Promise.resolve([]) : projects.using(id);
          },
        },
      },
      connection,
    );
    expect(removed).toEqual([{ slug: 'shop', name: 'Shop' }]);
    expect(await stored(connection)).toBeDefined();
  });
});

describe('PATCH /api/admin/trackers/<id> of the default team', () => {
  it('answers DEFAULT_TEAM_IN_USE with the projects on the default team only, changing nothing', async () => {
    const calls = useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    await using(cookie, connection, 'shop');
    await using(cookie, connection, 'Admin');
    await using(cookie, connection, 'Blog', 'OPS');
    const before = await stored(connection);
    const count = calls.length;
    expect(
      await change(cookie, connection, { team: ' ops ', name: 'Renamed' }),
    ).toEqual({
      status: 409,
      body: {
        error: 'DEFAULT_TEAM_IN_USE',
        message: "Projects use the connection's default team: Admin, shop.",
        projects: [
          { slug: 'admin', name: 'Admin' },
          { slug: 'shop', name: 'shop' },
        ],
      },
    });
    expect(calls).toHaveLength(count);
    expect(await stored(connection)).toEqual(before);
    expect(await change(cookie, connection, { team: 'eng' })).toMatchObject({
      status: 200,
    });
  });

  it('comes after NAME_TAKEN and before NO_SECRET_KEY', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    await created(cookie, 'Taken');
    await using(cookie, connection, 'Shop');
    expect(
      await change(cookie, connection, { team: 'OPS', name: 'taken' }),
    ).toMatchObject({ status: 409, body: { error: 'NAME_TAKEN' } });
    h.secretKey = undefined;
    expect(await change(cookie, connection, { team: 'OPS' })).toMatchObject({
      status: 409,
      body: { error: 'DEFAULT_TEAM_IN_USE' },
    });
  });

  it('allows the same team, and a new team when every project names its own', async () => {
    useFakeLinear();
    const cookie = await asManager();
    const connection = await created(cookie);
    await using(cookie, connection, 'Shop', 'ENG');
    await using(cookie, connection, 'Blog', 'OPS');
    expect(await change(cookie, connection, { team: 'eng' })).toMatchObject({
      status: 200,
    });
    expect(await change(cookie, connection, { team: 'OPS' })).toMatchObject({
      status: 200,
      body: { defaultScope: 'OPS' },
    });
  });
});
