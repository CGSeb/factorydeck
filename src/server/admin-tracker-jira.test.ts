import { describe, expect, it } from 'vitest';
import { decryptSecret } from '../team/token-cipher.ts';
import { START } from '../test/auth-app.ts';
import { h, useHarness } from '../test/team-status.ts';
import {
  JIRA,
  JIRA_EMAIL,
  JIRA_TOKEN,
  SECRET_BYTES,
  TRACKERS,
  asManager,
  call,
  create,
  created,
  createdJira,
  stored,
  storedCount,
  useFakeJira,
  useFakeLinear,
} from '../test/trackers.ts';

useHarness();

const SITE = 'https://example.atlassian.net';

describe('POST /api/admin/trackers for Jira', () => {
  it('checks the credentials, then stores the site, the email, the project key and the encrypted token', async () => {
    const calls = useFakeJira();
    const cookie = await asManager();
    const answer = await create(cookie, {
      ...JIRA,
      name: '  Acme Jira ',
      site: ' Example ',
      email: ' Demo@Example.com ',
      team: ' abc ',
      token: `  ${JIRA_TOKEN}\n`,
      extra: 'ignored',
    });
    const id = (answer.body as { id: number }).id;
    const row = await stored(id);
    expect(answer).toEqual({
      status: 201,
      body: {
        id,
        kind: 'jira',
        name: 'Acme Jira',
        site: SITE,
        defaultScope: 'ABC',
        email: JIRA_EMAIL,
        tokenSetAt: START.toISOString(),
        tokenSetBy: { id: row?.createdBy, name: 'Ada' },
        createdAt: START.toISOString(),
      },
    });
    expect(
      calls.map(({ site, email, token, method, path }) => ({
        site,
        email,
        token,
        method,
        path,
      })),
    ).toEqual([
      {
        site: SITE,
        email: JIRA_EMAIL,
        token: JIRA_TOKEN,
        method: 'GET',
        path: '/rest/api/3/myself',
      },
      {
        site: SITE,
        email: JIRA_EMAIL,
        token: JIRA_TOKEN,
        method: 'GET',
        path: '/rest/api/3/project/ABC',
      },
    ]);
    expect(row).toMatchObject({
      kind: 'jira',
      site: SITE,
      email: JIRA_EMAIL,
      defaultScope: 'ABC',
      tokenCiphertext: expect.stringMatching(/^v1:/) as string,
    });
    expect(JSON.stringify(answer)).not.toContain(JIRA_TOKEN);
    expect(JSON.stringify(answer)).not.toContain(row?.tokenCiphertext);
  });

  it('binds the encrypted token to its connection', async () => {
    useFakeJira();
    const cookie = await asManager();
    const id = await createdJira(cookie);
    const ciphertext = (await stored(id))?.tokenCiphertext ?? '';
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id },
        ciphertext,
      ),
    ).toBe(JIRA_TOKEN);
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'connection', connectionId: id + 1 },
        ciphertext,
      ),
    ).toBeUndefined();
    expect(
      decryptSecret(
        SECRET_BYTES,
        { kind: 'project-tracker', projectId: id },
        ciphertext,
      ),
    ).toBeUndefined();
  });

  it.each([
    'example',
    'EXAMPLE',
    'example.atlassian.net',
    'https://example.atlassian.net',
    'https://Example.atlassian.net/',
  ])('stores the site typed %j the same way', async (site) => {
    useFakeJira();
    const cookie = await asManager();
    expect(await create(cookie, { ...JIRA, site })).toMatchObject({
      status: 201,
      body: { site: SITE },
    });
  });

  it('allows two connections of the same site and email', async () => {
    useFakeJira();
    const cookie = await asManager();
    await createdJira(cookie);
    await createdJira(cookie, { name: 'Ops Jira', team: 'OPS' });
    expect(await storedCount()).toBe(2);
  });

  it('lists Jira and Linear connections with their email, never the token', async () => {
    useFakeLinear();
    const jira = useFakeJira();
    const cookie = await asManager();
    const linear = await created(cookie, 'Acme Linear');
    const id = await createdJira(cookie);
    const answer = await call('GET', TRACKERS, cookie);
    expect(answer).toMatchObject({
      status: 200,
      body: {
        connections: [
          { id, kind: 'jira', site: SITE, email: JIRA_EMAIL },
          { id: linear, kind: 'linear', email: null },
        ],
      },
    });
    expect(JSON.stringify(answer)).not.toContain(JIRA_TOKEN);
    expect(jira).toHaveLength(2);
  });

  it('answers unreachable and stores nothing when the database stops after Jira accepted', async () => {
    useFakeJira();
    const cookie = await asManager();
    const answer = h.jira;
    h.jira = async (request) => {
      if (request.path !== '/rest/api/3/myself') h.databaseUp = () => false;
      return answer(request);
    };
    expect(await create(cookie, JIRA)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
    h.databaseUp = () => true;
    expect(await storedCount()).toBe(0);
  });
});
