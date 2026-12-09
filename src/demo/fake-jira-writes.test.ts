import { describe, expect, it } from 'vitest';
import { T0, T1 } from '../test/git-host.ts';
import { ADF, NOW, ask, site } from '../test/fake-jira-writes.ts';
import { jiraTicket } from '../test/jira-collect.ts';
import { adfFromText } from '../trackers/jira-adf.ts';
import { fakeJira } from './fake-jira.ts';

describe('the fake Jira comments', () => {
  it('lists a ticket comments by pages, with the author and its account type', async () => {
    const data = site([
      jiraTicket(4, {
        comments: [
          { id: '1', author: 'Ana', created: T0, body: ADF },
          {
            id: '2',
            author: 'Robot',
            accountType: 'app',
            created: T1,
            body: ADF,
          },
          { id: '3', author: null, created: T1, body: ADF },
        ],
      }),
    ]);
    const fake = fakeJira(data, () => NOW);
    const read = await ask(fake, {
      method: 'GET',
      path: '/rest/api/3/issue/ABC-4/comment',
      query: { startAt: '1', maxResults: '1' },
    });
    expect(read).toEqual({
      status: 200,
      body: {
        startAt: 1,
        maxResults: 1,
        total: 3,
        comments: [
          {
            id: '2',
            author: {
              accountId: 'account-Robot',
              displayName: 'Robot',
              accountType: 'app',
            },
            body: ADF,
            created: T1,
            updated: T1,
          },
        ],
      },
    });
  });

  it('adds a posted comment as the demo account, at the fake time', async () => {
    const data = site([
      jiraTicket(4, {
        comments: [{ id: '10007', author: 'Ana', created: T0, body: ADF }],
      }),
    ]);
    const fake = fakeJira(data, () => NOW);
    const answer = adfFromText('CSV.');
    expect(
      await ask(fake, {
        method: 'POST',
        path: '/rest/api/3/issue/ABC-4/comment',
        body: { body: answer },
      }),
    ).toEqual({
      status: 201,
      body: {
        id: '10008',
        created: '2026-03-13T10:00:00.000+0000',
        body: answer,
      },
    });
    const read = await ask(fake, {
      method: 'GET',
      path: '/rest/api/3/issue/ABC-4/comment',
    });
    expect(read.body).toMatchObject({
      total: 2,
      comments: [
        { id: '10007' },
        {
          id: '10008',
          author: { displayName: 'Bot', accountType: 'atlassian' },
          body: answer,
          created: '2026-03-13T10:00:00.000+0000',
        },
      ],
    });
    expect(data.tickets?.[0]?.updated).toBe(NOW.toISOString());
    expect(
      await ask(fake, {
        method: 'POST',
        path: '/rest/api/3/issue/ABC-4/comment',
        body: { body: 'plain text' },
      }),
    ).toMatchObject({ status: 400 });
  });

  it('answers 404 for an unknown key on every ticket path', async () => {
    const fake = fakeJira(site([jiraTicket(4)]), () => NOW);
    for (const [method, part] of [
      ['GET', 'comment'],
      ['POST', 'comment'],
      ['GET', 'transitions'],
      ['POST', 'transitions'],
    ] as const) {
      expect(
        await ask(fake, {
          method,
          path: `/rest/api/3/issue/ABC-404/${part}`,
          body: { body: ADF, transition: { id: '21' } },
        }),
      ).toMatchObject({ status: 404 });
    }
  });
});
