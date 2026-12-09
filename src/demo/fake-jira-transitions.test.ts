import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADF, NOW, ask, site } from '../test/fake-jira-writes.ts';
import { T0 } from '../test/git-host.ts';
import { jiraTicket, statusId } from '../test/jira-collect.ts';
import { type FakeJiraData, fakeJira } from './fake-jira.ts';
import { fakeJiraFile } from './fake-jira-fetch.ts';
import { everyWay } from './jira-demo-questions.ts';

describe('the fake Jira transitions', () => {
  it('lists the transitions from the current status, with their target status', async () => {
    const fake = fakeJira(
      site([jiraTicket(4, { status: 'Needs spec' }), jiraTicket(5)]),
      () => NOW,
    );
    expect(
      await ask(fake, {
        method: 'GET',
        path: '/rest/api/3/issue/ABC-4/transitions',
      }),
    ).toEqual({
      status: 200,
      body: {
        transitions: [
          {
            id: '21',
            name: 'Answered',
            to: {
              id: statusId('Ready for agent'),
              name: 'Ready for agent',
              statusCategory: { key: 'new' },
            },
          },
          {
            id: '31',
            name: 'Start',
            to: {
              id: statusId('In Progress'),
              name: 'In Progress',
              statusCategory: { key: 'indeterminate' },
            },
          },
        ],
      },
    });
    expect(
      await ask(fake, {
        method: 'GET',
        path: '/rest/api/3/issue/ABC-5/transitions',
      }),
    ).toEqual({ status: 200, body: { transitions: [] } });
  });

  it('moves the ticket, records the change and its category date', async () => {
    const data = site([
      jiraTicket(4, {
        status: 'Needs spec',
        changelog: [
          {
            id: '10005',
            created: T0,
            items: [
              {
                fieldId: 'status',
                fromString: 'To Do',
                toString: 'Needs spec',
              },
            ],
          },
        ],
      }),
    ]);
    const fake = fakeJira(data, () => NOW);
    const path = '/rest/api/3/issue/ABC-4/transitions';
    expect(
      await ask(fake, {
        method: 'POST',
        path,
        body: { transition: { id: '21' } },
      }),
    ).toEqual({ status: 204, body: undefined });
    const [ticket] = data.tickets ?? [];
    expect(ticket).toMatchObject({
      status: 'Ready for agent',
      updated: NOW.toISOString(),
    });
    expect(ticket?.statusCategoryChanged ?? null).toBeNull();
    expect(ticket?.changelog?.at(-1)).toEqual({
      id: '10006',
      created: NOW.toISOString(),
      items: [
        {
          fieldId: 'status',
          from: statusId('Needs spec'),
          fromString: 'Needs spec',
          to: statusId('Ready for agent'),
          toString: 'Ready for agent',
        },
      ],
    });
    expect(
      await ask(fake, {
        method: 'POST',
        path,
        body: { transition: { id: '21' } },
      }),
    ).toEqual({
      status: 400,
      body: {
        errorMessages: ["Transition id '21' is not valid for this issue."],
        errors: {},
      },
    });
  });

  it('sets the category change date when the category changes', async () => {
    const data = site([jiraTicket(4, { status: 'Needs spec' })]);
    const fake = fakeJira(data, () => NOW);
    await ask(fake, {
      method: 'POST',
      path: '/rest/api/3/issue/ABC-4/transitions',
      body: { transition: { id: '31' } },
    });
    expect(data.tickets?.[0]?.statusCategoryChanged).toBe(NOW.toISOString());
  });

  it('lets every status reach every other one in a workflow made every way', () => {
    expect(everyWay(['A', 'B', 'C'])).toEqual({
      A: [
        { id: '21', name: 'B', to: 'B' },
        { id: '31', name: 'C', to: 'C' },
      ],
      B: [
        { id: '11', name: 'A', to: 'A' },
        { id: '31', name: 'C', to: 'C' },
      ],
      C: [
        { id: '11', name: 'A', to: 'A' },
        { id: '21', name: 'B', to: 'B' },
      ],
    });
  });

  it('keeps the writes in the fake Jira file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fake-jira-writes-'));
    try {
      const file = join(dir, 'jira.json');
      await writeFile(
        file,
        JSON.stringify(site([jiraTicket(4, { status: 'Needs spec' })])),
      );
      const fake = fakeJiraFile(file);
      await ask(fake, {
        method: 'POST',
        path: '/rest/api/3/issue/ABC-4/transitions',
        body: { transition: { id: '21' } },
      });
      await ask(fake, {
        method: 'POST',
        path: '/rest/api/3/issue/ABC-4/comment',
        body: { body: ADF },
      });
      const saved = JSON.parse(await readFile(file, 'utf8')) as FakeJiraData;
      expect(saved.tickets?.[0]).toMatchObject({
        status: 'Ready for agent',
        comments: [{ body: ADF }],
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
