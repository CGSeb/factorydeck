import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
import { addProject } from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  TRACKERS,
  asManager,
  call,
  change,
  created,
  createdJira,
  stored,
  useFakeJira,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

const SITE_FIXED = {
  status: 400,
  body: {
    error: 'INVALID_FIELD',
    message: 'The site of a connection cannot change',
    field: 'site',
  },
};

async function using(
  connection: number,
  name: string,
  team: string | null = null,
): Promise<void> {
  const id = await addProject(
    name,
    `github.com/example-org/${name.toLowerCase()}`,
  );
  await h.db
    .update(project)
    .set({ trackerConnectionId: connection, trackerTeam: team })
    .where(eq(project.id, id));
}

describe('PATCH /api/admin/trackers/<id> refusals for Jira', () => {
  it('refuses a site for a Jira and a Linear connection, whatever its value', async () => {
    useFakeLinear();
    const calls = useFakeJira();
    const cookie = await asManager();
    const jira = await createdJira(cookie);
    const linear = await created(cookie);
    for (const site of ['https://example.atlassian.net', 'acme', null, 3]) {
      expect(await change(cookie, jira, { site })).toEqual(SITE_FIXED);
      expect(await change(cookie, linear, { site })).toEqual(SITE_FIXED);
    }
    expect(await change(cookie, jira, { name: '', site: 'x' })).toMatchObject({
      body: { field: 'name' },
    });
    expect(
      await change(cookie, jira, { site: 'x', email: 'bad', team: '_' }),
    ).toEqual(SITE_FIXED);
    expect(
      await change(cookie, jira, { kind: 'jira', site: 'x' }),
    ).toMatchObject({ body: { field: 'kind' } });
    expect(calls).toHaveLength(2);
  });

  it('refuses in the order email, team, token', async () => {
    useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    expect(
      await change(cookie, id, { email: 'x', team: '_', token: '' }),
    ).toMatchObject({ body: { field: 'email' } });
    expect(await change(cookie, id, { team: '_', token: '' })).toMatchObject({
      body: { field: 'team' },
    });
    expect(await change(cookie, id, { token: '' })).toMatchObject({
      body: { field: 'token' },
    });
  });
});

describe('A Jira connection in use', () => {
  it("answers DEFAULT_TEAM_IN_USE with the default Jira project's message, after NAME_TAKEN and before NO_SECRET_KEY", async () => {
    const calls = useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    await createdJira(cookie, { name: 'Taken' });
    await using(id, 'shop');
    await using(id, 'Admin');
    await using(id, 'Blog', 'OPS');
    const before = await stored(id);
    const count = calls.length;
    expect(
      await change(cookie, id, { team: 'ops', name: 'taken' }),
    ).toMatchObject({ status: 409, body: { error: 'NAME_TAKEN' } });
    h.secretKey = undefined;
    expect(await change(cookie, id, { team: ' ops ' })).toEqual({
      status: 409,
      body: {
        error: 'DEFAULT_TEAM_IN_USE',
        message:
          "Projects use the connection's default Jira project: Admin, shop.",
        projects: [
          { slug: 'admin', name: 'Admin' },
          { slug: 'shop', name: 'shop' },
        ],
      },
    });
    expect(await change(cookie, id, { team: 'abc' })).toMatchObject({
      status: 503,
      body: { error: 'NO_SECRET_KEY' },
    });
    expect(calls).toHaveLength(count);
    expect(await stored(id)).toEqual(before);
  });

  it('refuses its removal with CONNECTION_IN_USE', async () => {
    useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    await using(id, 'Shop', 'OPS');
    expect(await call('DELETE', `${TRACKERS}/${String(id)}`, cookie)).toEqual({
      status: 409,
      body: {
        error: 'CONNECTION_IN_USE',
        message: 'Projects use this connection: Shop.',
        projects: [{ slug: 'shop', name: 'Shop' }],
      },
    });
    expect(await stored(id)).toBeDefined();
  });
});
