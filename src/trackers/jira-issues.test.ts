import { describe, expect, it } from 'vitest';
import { fakeJira } from '../demo/fake-jira.ts';
import type { TicketRecord } from '../git-host/types.ts';
import { T0, T1, T2 } from '../test/git-host.ts';
import {
  change,
  jiraSite,
  jiraTicket,
  statusId,
} from '../test/jira-collect.ts';
import { JIRA_UNREACHABLE } from './jira.ts';
import { JiraReadFailure } from './jira-client.ts';
import { issue, ok, readerOn } from '../test/jira-issues.ts';
import {
  CHANGELOG_PATH,
  SEARCH_PATH,
  jiraJql,
  searchMinutes,
} from './jira-issues.ts';

const byRef = (tickets: TicketRecord[], ref: string) =>
  tickets.find((ticket) => ticket.ref === ref);

describe('the JQL of a Jira read', () => {
  it('rounds the minutes since the last read up and adds 5', () => {
    expect(searchMinutes(new Date(T1), new Date(T1))).toBe(5);
    expect(
      searchMinutes(
        new Date('2026-03-02T10:00:00Z'),
        new Date('2026-03-02T10:00:01Z'),
      ),
    ).toBe(6);
    expect(searchMinutes(new Date(T2), new Date(T1))).toBe(5);
    expect(jiraJql({ key: 'ABC', label: null }, null, new Date(T2))).toBe(
      'project = "ABC" ORDER BY updated ASC, key ASC',
    );
    expect(
      jiraJql(
        { key: 'ABC', label: 'a"b\\c' },
        new Date('2026-03-05T09:58:30Z'),
        new Date(T2),
      ),
    ).toBe(
      'project = "ABC" AND labels = "a\\"b\\\\c" AND updated >= "-7m" ORDER BY updated ASC, key ASC',
    );
  });
});

describe('a Jira issue reader', () => {
  it('follows nextPageToken whatever number of tickets each page holds, until isLast', async () => {
    const pages = [
      { issues: [issue(1)], nextPageToken: 'second' },
      { issues: [], nextPageToken: 'third' },
      { issues: [issue(2)], nextPageToken: 'ignored', isLast: true },
    ];
    let page = 0;
    const { reader, calls } = readerOn((request) =>
      request.path === SEARCH_PATH
        ? ok(pages[page++])
        : ok({ issueChangeLogs: [] }),
    );
    const tickets = await reader.issues(null);
    expect(tickets.map(({ ref }) => ref)).toEqual(['ABC-1', 'ABC-2']);
    expect(
      calls
        .filter(({ path }) => path === SEARCH_PATH)
        .map(({ body }) => (body as { nextPageToken?: string }).nextPageToken),
    ).toEqual([undefined, 'second', 'third']);
  });

  it('reads the history of a ticket over several changelog pages, oldest first', async () => {
    const history = (
      id: string,
      created: string,
      from: string,
      to: string,
    ) => ({
      id,
      created,
      items: [
        { fieldId: 'assignee', fromString: 'a', toString: 'b' },
        {
          fieldId: 'status',
          from: statusId(from),
          fromString: from,
          to: statusId(to),
          toString: to,
        },
      ],
    });
    const pages = [
      {
        issueChangeLogs: [
          {
            issueId: '1',
            changeHistories: [history('12', T2, 'Ready for agent', 'Done')],
          },
        ],
        nextPageToken: 'more',
      },
      {
        issueChangeLogs: [
          {
            issueId: '1',
            changeHistories: [
              history('11', T1, 'Needs spec', 'Ready for agent'),
            ],
          },
          {
            issueId: '99',
            changeHistories: [history('13', T1, 'To Do', 'Blocked')],
          },
        ],
      },
    ];
    let page = 0;
    const { reader, calls } = readerOn((request) =>
      request.path === SEARCH_PATH
        ? ok({ issues: [issue(1, 'Done'), issue(2)] })
        : ok(pages[page++]),
    );
    const tickets = await reader.issues(null);
    expect(
      calls
        .filter(({ path }) => path === CHANGELOG_PATH)
        .map(({ body }) => body),
    ).toEqual([
      { issueIdsOrKeys: ['1', '2'], fieldIds: ['status'], maxResults: 1000 },
      {
        issueIdsOrKeys: ['1', '2'],
        fieldIds: ['status'],
        maxResults: 1000,
        nextPageToken: 'more',
      },
    ]);
    expect(byRef(tickets, 'ABC-1')).toMatchObject({
      labelEvents: [
        { label: 'Needs spec', added: true, at: new Date(T0).toISOString() },
        { label: 'Needs spec', added: false, at: new Date(T1).toISOString() },
        {
          label: 'Ready for agent',
          added: true,
          at: new Date(T1).toISOString(),
        },
        {
          label: 'Ready for agent',
          added: false,
          at: new Date(T2).toISOString(),
        },
      ],
      stateEvents: [{ state: 'closed', at: new Date(T2).toISOString() }],
    });
    expect(byRef(tickets, 'ABC-2')).toMatchObject({
      labelEvents: [],
      stateEvents: [],
    });
  });

  it('reads the history in batches of 100 tickets, in the order returned', async () => {
    const tickets = Array.from({ length: 150 }, (_, index) =>
      jiraTicket(150 - index, { updated: T0 }),
    );
    const { reader, calls } = readerOn(fakeJira(jiraSite(tickets)));
    const read = await reader.issues(null);
    const batches = calls
      .filter(({ path }) => path === CHANGELOG_PATH)
      .map(({ body }) => (body as { issueIdsOrKeys: string[] }).issueIdsOrKeys);
    expect(batches.map((batch) => batch.length)).toEqual([100, 50]);
    expect(batches.flat()).toEqual(
      read.map((ticket) => String(20_000 + Number(ticket.ref.slice(4)))),
    );
    expect(read[0]?.ref).toBe('ABC-1');
  });

  it('reads a ticket read twice once, with its last answer', async () => {
    const { reader } = readerOn((request) =>
      request.path === SEARCH_PATH
        ? ok({ issues: [issue(1), { ...issue(1, 'Ready for agent') }] })
        : ok({ issueChangeLogs: [] }),
    );
    const tickets = await reader.issues(null);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]?.labels).toEqual([
      { name: 'Ready for agent', color: '#42526E' },
    ]);
  });

  it('reads a full history from the fake Jira, same-time entries in changelog order', async () => {
    const { reader } = readerOn(
      fakeJira(
        jiraSite([
          jiraTicket(1, {
            status: 'Ready for agent',
            changelog: [
              change('21', T1, 'Blocked', 'Ready for agent'),
              change('20', T1, 'To Do', 'Blocked'),
            ],
          }),
        ]),
      ),
    );
    const [ticket] = await reader.issues(null);
    expect(ticket?.labelEvents).toEqual([
      { label: 'Blocked', added: true, at: new Date(T1).toISOString() },
      { label: 'Blocked', added: false, at: new Date(T1).toISOString() },
      { label: 'Ready for agent', added: true, at: new Date(T1).toISOString() },
    ]);
  });
});

describe('a Jira search answer with a ticket without a project key', () => {
  const inProject = (number: number, project: unknown) => ({
    ...issue(number),
    fields: { ...issue(number).fields, project },
  });
  const withoutKey = inProject(2, undefined);
  const other = inProject(3, { key: 'ABD' });

  async function failure(pages: unknown[]): Promise<string> {
    let page = 0;
    const { reader } = readerOn((request) =>
      request.path === SEARCH_PATH
        ? ok(pages[page++])
        : ok({ issueChangeLogs: [] }),
    );
    const error = await reader.issues(null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JiraReadFailure);
    return (error as Error).message;
  }

  it.each([
    ['a missing project', withoutKey],
    ['a null project key', inProject(2, { key: null })],
    ['an empty project key', inProject(2, { key: '' })],
    ['a number as project key', inProject(2, { key: 7 })],
  ])('fails with the unreadable reason for %s', async (_name, ticket) => {
    expect(await failure([{ issues: [issue(1), ticket] }])).toBe(
      JIRA_UNREACHABLE,
    );
  });

  it('fails when it is the only ticket, or on a later page', async () => {
    expect(await failure([{ issues: [withoutKey] }])).toBe(JIRA_UNREACHABLE);
    expect(
      await failure([
        { issues: [issue(1)], nextPageToken: 'second' },
        { issues: [withoutKey] },
      ]),
    ).toBe(JIRA_UNREACHABLE);
  });

  it('counts a key of only spaces as a key', async () => {
    const message = await failure([{ issues: [inProject(1, { key: ' ' })] }]);
    expect(message).toMatch(/^Jira project ABC is now /);
  });

  it('fails as a renamed project when another project ticket is also there', async () => {
    const renamed = /^Jira project ABC is now ABD: /;
    expect(await failure([{ issues: [withoutKey, other] }])).toMatch(renamed);
    expect(
      await failure([
        { issues: [withoutKey], nextPageToken: 'second' },
        { issues: [other] },
      ]),
    ).toMatch(renamed);
    expect(
      await failure([
        { issues: [other], nextPageToken: 'second' },
        { issues: [withoutKey] },
      ]),
    ).toMatch(renamed);
  });

  it('reads an answer whose tickets all carry the key', async () => {
    const { reader } = readerOn((request) =>
      request.path === SEARCH_PATH
        ? ok({ issues: [issue(1), issue(2)] })
        : ok({ issueChangeLogs: [] }),
    );
    expect(await reader.issues(null)).toHaveLength(2);
  });
});
