import { describe, expect, it } from 'vitest';
import { DEMO_JIRA } from '../demo/fake-jira.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  JIRA,
  asManager,
  create,
  createdJira,
  storedCount,
  useFakeJira,
} from '../test/trackers.ts';

useHarness();

function invalid(field: string, message: string) {
  return { status: 400, body: { error: 'INVALID_FIELD', message, field } };
}

describe('POST /api/admin/trackers refusals for Jira', () => {
  it.each([
    [{ site: undefined }, 'site', 'Site is required'],
    [{ site: 4 }, 'site', 'Site is required'],
    [{ site: '  ' }, 'site', 'Site is required'],
    [
      { site: 'http://example.atlassian.net' },
      'site',
      'Site must be a Jira Cloud site, such as acme.atlassian.net',
    ],
    [
      { site: 'jira.acme.com' },
      'site',
      'Site must be a Jira Cloud site, such as acme.atlassian.net',
    ],
    [
      { site: 'https://example.atlassian.net:8443' },
      'site',
      'Site must be a Jira Cloud site, such as acme.atlassian.net',
    ],
    [{ email: undefined }, 'email', 'Email is required'],
    [
      { email: `${'a'.repeat(250)}@b.co` },
      'email',
      'Email must be at most 254 characters',
    ],
    [
      { email: 'demo.example.com' },
      'email',
      'Email must have one @ with text on both sides',
    ],
    [{ team: undefined }, 'team', 'Project key is required'],
    [{ team: ' ' }, 'team', 'Project key is required'],
    [
      { team: 'MY_KEY' },
      'team',
      'Jira project keys with an underscore are not supported',
    ],
    [
      { team: '1ABC' },
      'team',
      'Project key must be a Jira project key, such as ABC',
    ],
    [{ token: '' }, 'token', 'Token is required'],
    [
      { token: 'x'.repeat(513) },
      'token',
      'Token must be at most 512 characters',
    ],
  ])('refuses %j before calling Jira', async (fields, field, message) => {
    const calls = useFakeJira();
    const cookie = await asManager();
    expect(await create(cookie, { ...JIRA, ...fields })).toEqual(
      invalid(field, message),
    );
    expect(calls).toHaveLength(0);
    expect(await storedCount()).toBe(0);
  });

  it('refuses in the order kind, name, site, email, team, token, then NAME_TAKEN, then NO_SECRET_KEY', async () => {
    const calls = useFakeJira();
    const cookie = await asManager();
    await createdJira(cookie, { name: 'Taken' });
    const count = calls.length;
    const bad = { name: '', site: 'x.com', email: 'x', team: 'A_B', token: '' };
    expect(await create(cookie, { ...bad, kind: 'other' })).toMatchObject(
      invalid('kind', 'Kind must be linear or jira'),
    );
    expect(await create(cookie, { ...bad, kind: 'jira' })).toMatchObject({
      body: { field: 'name' },
    });
    const fields = ['site', 'email', 'team', 'token'] as const;
    for (const [index, field] of fields.entries()) {
      const body: Record<string, unknown> = { ...JIRA, name: 'Taken' };
      for (const later of fields.slice(index)) body[later] = bad[later];
      expect(await create(cookie, body)).toMatchObject({
        status: 400,
        body: { field },
      });
    }
    h.secretKey = undefined;
    expect(await create(cookie, { ...JIRA, name: 'taken' })).toMatchObject({
      status: 409,
      body: { error: 'NAME_TAKEN' },
    });
    expect(await create(cookie, JIRA)).toEqual({
      status: 503,
      body: {
        error: 'NO_SECRET_KEY',
        message: 'No secret key: set FACTORYDECK_SECRET_KEY',
      },
    });
    expect(calls).toHaveLength(count);
  });

  it('passes a one-letter key through the fields and refuses it as NO_TEAM', async () => {
    useFakeJira();
    const cookie = await asManager();
    expect(await create(cookie, { ...JIRA, team: 'a' })).toEqual({
      status: 422,
      body: {
        error: 'NO_TEAM',
        message: 'Jira has no project A that this account can read.',
        field: 'team',
      },
    });
  });

  it.each([
    [
      'a wrong token',
      { fields: { token: 'wrong' }, answers: {} },
      422,
      {
        error: 'BAD_TOKEN',
        message: 'Jira refused this email and API token.',
        field: 'token',
      },
    ],
    [
      'another email',
      { fields: { email: 'other@example.com' }, answers: {} },
      422,
      {
        error: 'BAD_TOKEN',
        message: 'Jira refused this email and API token.',
        field: 'token',
      },
    ],
    [
      'an unknown project',
      { fields: { team: 'NOPE' }, answers: {} },
      422,
      {
        error: 'NO_TEAM',
        message: 'Jira has no project NOPE that this account can read.',
        field: 'team',
      },
    ],
    [
      'a rate limit',
      { fields: {}, answers: { '/rest/api/3/project/ABC': 429 } },
      422,
      {
        error: 'RATE_LIMITED',
        message: "Jira's rate limit is reached; try again in a few minutes.",
      },
    ],
    [
      'another site',
      { fields: { site: 'acme' }, answers: {} },
      503,
      { error: 'TRACKER_UNREACHABLE', message: 'Jira did not answer.' },
    ],
    [
      'a server error',
      { fields: {}, answers: { '/rest/api/3/myself': 503 } },
      503,
      { error: 'TRACKER_UNREACHABLE', message: 'Jira did not answer.' },
    ],
  ])(
    "answers the check's refusal for %s, storing nothing",
    async (_case, { fields, answers }, status, body) => {
      useFakeJira({ ...DEMO_JIRA, answers });
      const cookie = await asManager();
      expect(await create(cookie, { ...JIRA, ...fields })).toEqual({
        status,
        body,
      });
      expect(await storedCount()).toBe(0);
    },
  );
});
