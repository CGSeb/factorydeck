import { describe, expect, it } from 'vitest';
import { NOW, ask, site } from '../test/fake-jira-writes.ts';
import { jiraTicket, statusId } from '../test/jira-collect.ts';
import { type FakeJiraData, fakeJira } from './fake-jira.ts';

const READ = {
  method: 'GET',
  query: { fields: 'status', expand: 'transitions' },
} as const;

const NEEDS_SPEC = {
  id: statusId('Needs spec'),
  name: 'Needs spec',
  statusCategory: { key: 'new', colorName: 'blue-gray' },
};

function withRequestType(data: FakeJiraData): FakeJiraData {
  return {
    ...data,
    projects: (data.projects ?? []).map((project) =>
      project.key === 'ABC'
        ? {
            ...project,
            issueTypes: [
              ...project.issueTypes,
              {
                id: 'request',
                name: 'Request',
                statuses: [],
                workflow: {
                  'Needs spec': [{ id: '41', name: 'Review', to: 'In Review' }],
                },
              },
            ],
          }
        : project,
    ),
  };
}

describe('the fake Jira ticket read', () => {
  it('answers the status and the transitions from it', async () => {
    const fake = fakeJira(site([jiraTicket(4, { status: 'Needs spec' })]));
    expect(
      await ask(fake, { ...READ, path: '/rest/api/3/issue/ABC-4' }),
    ).toEqual({
      status: 200,
      body: {
        id: '20004',
        key: 'ABC-4',
        fields: { status: NEEDS_SPEC },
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
  });

  it('leaves the transitions out unless they are expanded', async () => {
    const fake = fakeJira(site([jiraTicket(4, { status: 'Needs spec' })]));
    expect(
      await ask(fake, {
        method: 'GET',
        path: '/rest/api/3/issue/ABC-4',
        query: { fields: 'status' },
      }),
    ).toEqual({
      status: 200,
      body: { id: '20004', key: 'ABC-4', fields: { status: NEEDS_SPEC } },
    });
  });

  it('answers 404 for an unknown key, and the new key for a moved ticket', async () => {
    const fake = fakeJira(
      site([
        jiraTicket(4, {
          key: 'OPS-4',
          project: 'OPS',
          formerKeys: ['ABC-4'],
        }),
      ]),
    );
    expect(
      (await ask(fake, { ...READ, path: '/rest/api/3/issue/ABC-9' })).status,
    ).toBe(404);
    expect(
      await ask(fake, { ...READ, path: '/rest/api/3/issue/ABC-4' }),
    ).toMatchObject({ status: 200, body: { key: 'OPS-4' } });
  });

  it('follows the workflow of the ticket’s issue type over the project’s', async () => {
    const data = withRequestType(
      site([
        jiraTicket(4, { status: 'Needs spec', issueType: 'Request' }),
        jiraTicket(5, { status: 'Needs spec', issueType: 'Task' }),
      ]),
    );
    const fake = fakeJira(data, () => NOW);
    const typed = await ask(fake, { ...READ, path: '/rest/api/3/issue/ABC-4' });
    expect(typed.body).toMatchObject({
      transitions: [{ id: '41', to: { name: 'In Review' } }],
    });
    const task = await ask(fake, { ...READ, path: '/rest/api/3/issue/ABC-5' });
    expect(task.body).toMatchObject({
      transitions: [{ id: '21' }, { id: '31' }],
    });
    expect(
      await ask(fake, {
        method: 'POST',
        path: '/rest/api/3/issue/ABC-4/transitions',
        body: { transition: { id: '41' } },
      }),
    ).toEqual({ status: 204, body: undefined });
    expect(data.tickets?.[0]?.status).toBe('In Review');
  });
});
