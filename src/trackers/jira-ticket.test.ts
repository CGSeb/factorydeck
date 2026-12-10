import { describe, expect, it } from 'vitest';
import type { Json } from '../git-host/parse.ts';
import {
  type JiraTicketNode,
  jiraTicket,
  jiraTicketNode,
  statusChangesOf,
} from './jira-ticket.ts';

const T0 = '2026-03-01T10:00:00.000Z';
const T1 = '2026-03-02T10:00:00.000Z';
const T2 = '2026-03-05T10:00:00.000Z';

const IDS: Record<string, string> = {
  'To Do': '1',
  'Needs spec': '2',
  'Ready for agent': '3',
  'In Review': '5',
  Done: '7',
  Closed: '8',
  Shipped: '9',
};

const CONTEXT = {
  site: 'https://example.atlassian.net',
  names: new Map(Object.entries(IDS).map(([name, id]) => [id, name])),
  mapped: new Set(['Ready for agent', 'Needs spec', 'In Review', 'Shipped']),
  categories: new Map([
    ['1', 'new'],
    ['2', 'new'],
    ['3', 'new'],
    ['5', 'indeterminate'],
    ['7', 'done'],
    ['8', 'done'],
    ['9', 'undefined'],
  ]),
};

function node(
  fields: Json = {},
  status = 'To Do',
  category = 'new',
): JiraTicketNode {
  const read = jiraTicketNode({
    id: '10',
    key: 'ABC-10',
    fields: {
      status: {
        id: IDS[status] ?? '',
        name: status,
        statusCategory: { key: category },
      },
      created: T0,
      ...fields,
    },
  });
  if (read === undefined) throw new Error('unreadable');
  return read;
}

function entry(id: string, created: string, from: string, to: string): Json {
  return {
    id,
    created,
    items: [
      {
        fieldId: 'status',
        from: IDS[from] ?? 'unknown',
        fromString: from,
        to: IDS[to] ?? 'unknown',
        toString: to,
      },
    ],
  };
}

describe('a Jira ticket', () => {
  it('maps each field, its times in UTC', () => {
    const ticket = jiraTicket(
      node({
        summary: 'Export button',
        labels: ['spec', 'factory', 'spec', 'ready for agent', ''],
        assignee: { displayName: 'Ada Lovelace', accountId: 'x' },
        created: '2026-03-01T11:00:00.000+0100',
        updated: '2026-03-02T09:00:00.000-0100',
        description: 'Not stored',
      }),
      [],
      CONTEXT,
    );
    expect(ticket).toEqual({
      ref: 'ABC-10',
      number: null,
      title: 'Export button',
      state: 'open',
      labels: [
        { name: 'spec', color: null },
        { name: 'factory', color: null },
      ],
      ignoredLabels: ['ready for agent'],
      url: 'https://example.atlassian.net/browse/ABC-10',
      createdAt: T0,
      closedAt: null,
      updatedAt: T1,
      reopened: false,
      stateEvents: [],
      labelEvents: [],
      milestone: null,
      assignees: [{ login: 'Ada Lovelace', name: 'Ada Lovelace' }],
    });
  });

  it('stores a missing summary, labels, assignee or update time as empty, none or the creation time', () => {
    const ticket = jiraTicket(node({ assignee: null }), [], CONTEXT);
    expect(ticket).toMatchObject({
      title: '',
      labels: [],
      assignees: [],
      updatedAt: T0,
    });
  });

  it.each([
    ['new', 'Ready for agent', '#42526E'],
    ['indeterminate', 'In Review', '#0052CC'],
    ['done', 'Shipped', '#00875A'],
    ['undefined', 'Shipped', null],
  ])('colours a mapped status of category %s', (category, status, color) => {
    expect(jiraTicket(node({}, status, category), [], CONTEXT).labels).toEqual([
      { name: status, color },
    ]);
  });

  it('stores no label for an unmapped status, nor for one that differs in case', () => {
    expect(jiraTicket(node({}, 'To Do'), [], CONTEXT).labels).toEqual([]);
    expect(jiraTicket(node({}, 'ready for agent'), [], CONTEXT).labels).toEqual(
      [],
    );
  });

  it('is closed only in a status of category done, at its category change, else its update', () => {
    expect(
      jiraTicket(
        node(
          {
            statuscategorychangedate: '2026-03-02T11:00:00.000+0100',
            updated: T2,
          },
          'Done',
          'done',
        ),
        [],
        CONTEXT,
      ),
    ).toMatchObject({ state: 'closed', closedAt: '2026-03-02T10:00:00.000Z' });
    expect(
      jiraTicket(node({ updated: T2 }, 'Done', 'done'), [], CONTEXT),
    ).toMatchObject({ state: 'closed', closedAt: T2 });
    expect(
      jiraTicket(node({}, 'In Review', 'indeterminate'), [], CONTEXT).state,
    ).toBe('open');
  });

  it('turns the status history into label and state events', () => {
    const changes = statusChangesOf([
      entry('31', T2, 'Done', 'Ready for agent'),
      entry('30', T1, 'Needs spec', 'Done'),
      { id: '29', created: 'not a time', items: [] },
    ]);
    const ticket = jiraTicket(node({}, 'Ready for agent'), changes, CONTEXT);
    expect(ticket).toMatchObject({
      labelEvents: [
        { label: 'Needs spec', added: true, at: T0 },
        { label: 'Needs spec', added: false, at: T1 },
        { label: 'Ready for agent', added: true, at: T2 },
      ],
      stateEvents: [
        { state: 'closed', at: T1 },
        { state: 'reopened', at: T2 },
      ],
      reopened: true,
    });
  });

  it('reads a history time given in milliseconds, as Jira Cloud answers it', () => {
    const changes = statusChangesOf([
      { ...entry('30', T1, 'To Do', 'Needs spec'), created: Date.parse(T1) },
      { ...entry('31', T2, 'Needs spec', 'To Do'), created: Number.NaN },
    ]);
    expect(changes.map(({ at }) => at)).toEqual([T1]);
    expect(
      jiraTicket(node({}, 'Needs spec'), changes, CONTEXT).labelEvents,
    ).toEqual([{ label: 'Needs spec', added: true, at: T1 }]);
  });

  it('names each status of the history as the statuses request names it, whatever name the history gives', () => {
    const french = {
      ...CONTEXT,
      mapped: new Set(['À faire', 'Spec à préciser']),
      names: new Map([
        ['1', 'À faire'],
        ['2', 'Spec à préciser'],
      ]),
    };
    const ticket = jiraTicket(
      node({}, 'Spec à préciser'),
      statusChangesOf([entry('30', T1, 'To Do', 'Needs spec')]),
      french,
    );
    expect(ticket.labelEvents).toEqual([
      { label: 'À faire', added: true, at: T0 },
      { label: 'À faire', added: false, at: T1 },
      { label: 'Spec à préciser', added: true, at: T1 },
    ]);
  });

  it('applies the entries at the same time by their numeric id, then in changelog order', () => {
    const changes = statusChangesOf([
      entry('100', T1, 'In Review', 'Ready for agent'),
      entry('99', T1, 'To Do', 'In Review'),
    ]);
    expect(changes.map(({ entry: id }) => id)).toEqual(['99', '100']);
  });

  it('closes a ticket created in a done status at its creation, and labels one created in a mapped status', () => {
    expect(
      jiraTicket(node({}, 'Done', 'done'), [], CONTEXT).stateEvents,
    ).toEqual([{ state: 'closed', at: T0 }]);
    const created = jiraTicket(
      node({}, 'To Do'),
      statusChangesOf([entry('1', T1, 'Ready for agent', 'To Do')]),
      CONTEXT,
    );
    expect(created.labelEvents).toEqual([
      { label: 'Ready for agent', added: true, at: T0 },
      { label: 'Ready for agent', added: false, at: T1 },
    ]);
    expect(
      jiraTicket(
        node({}, 'To Do'),
        statusChangesOf([entry('1', T1, 'Closed', 'To Do')]),
        CONTEXT,
      ).stateEvents,
    ).toEqual([
      { state: 'closed', at: T0 },
      { state: 'reopened', at: T1 },
    ]);
  });

  it('counts a status the project does not list as not done, and still maps its name', () => {
    const ticket = jiraTicket(
      node({}, 'Shipped', 'indeterminate'),
      statusChangesOf([
        {
          id: '1',
          created: T1,
          items: [
            {
              fieldId: 'status',
              from: '1',
              fromString: 'To Do',
              to: '404',
              toString: 'Shipped',
            },
          ],
        },
      ]),
      CONTEXT,
    );
    expect(ticket.stateEvents).toEqual([]);
    expect(ticket.labelEvents).toEqual([
      { label: 'Shipped', added: true, at: T1 },
    ]);
  });

  it.each([
    ['no id', { id: 1 }],
    ['no key', { key: null }],
    ['no status', { fields: { created: T0 } }],
    [
      'no status category',
      { fields: { created: T0, status: { name: 'To Do' } } },
    ],
    [
      'no creation time',
      { fields: { status: { name: 'To Do', statusCategory: { key: 'new' } } } },
    ],
    [
      'an unreadable creation time',
      {
        fields: {
          created: 'soon',
          status: { name: 'To Do', statusCategory: { key: 'new' } },
        },
      },
    ],
  ])('is unreadable with %s', (_case, change) => {
    expect(
      jiraTicketNode({
        id: '10',
        key: 'ABC-10',
        fields: {
          created: T0,
          status: { name: 'To Do', statusCategory: { key: 'new' } },
        },
        ...change,
      }),
    ).toBeUndefined();
  });
});
