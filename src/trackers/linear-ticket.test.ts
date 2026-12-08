import { describe, expect, it } from 'vitest';
import {
  type HistoryEntry,
  type LinearState,
  historyEntryOf,
  linearTicket,
} from './linear-ticket.ts';

const NOW = '2026-03-09T00:00:00.000Z';
const CREATED = '2026-03-01T10:00:00.000Z';
const T1 = '2026-03-02T10:00:00.000Z';
const T2 = '2026-03-03T10:00:00.000Z';
const T3 = '2026-03-04T10:00:00.000Z';

const MAPPED = new Set(['Ready for agent', 'Needs spec', 'In Progress']);

const s = (name: string, type = 'unstarted'): LinearState => ({
  name,
  type,
  color: null,
});
const TODO = s('Todo');
const READY = s('Ready for agent');
const SPEC = s('Needs spec', 'backlog');
const WORKING = s('In Progress', 'started');
const DONE = s('Done', 'completed');
const CANCELED = s('Canceled', 'canceled');
const DUPLICATE = s('Duplicate', 'duplicate');

function node(state: LinearState, extra: Record<string, unknown> = {}) {
  return {
    id: 'issue-1',
    identifier: 'ENG-12',
    title: 'Export button',
    url: 'https://linear.app/example/issue/ENG-12',
    createdAt: CREATED,
    updatedAt: T3,
    completedAt: null,
    canceledAt: null,
    state: { ...state, color: '#4ea7fc' },
    labels: { nodes: [{ name: 'spec', color: '#26B5CE' }] },
    assignee: null,
    ...extra,
  };
}

function entry(
  at: string,
  from: LinearState | null,
  to: LinearState | null,
): HistoryEntry {
  return { at, from, to };
}

describe('linearTicket', () => {
  it('maps every field of a Linear issue', () => {
    expect(
      linearTicket(
        node(TODO, {
          assignee: { name: ' Ada Lovelace ', displayName: 'ada' },
          description: 'Not stored',
        }),
        [],
        MAPPED,
        NOW,
      ),
    ).toEqual({
      ref: 'ENG-12',
      number: null,
      title: 'Export button',
      state: 'open',
      labels: [{ name: 'spec', color: '#26b5ce' }],
      url: 'https://linear.app/example/issue/ENG-12',
      createdAt: CREATED,
      closedAt: null,
      updatedAt: T3,
      reopened: false,
      stateEvents: [],
      labelEvents: [],
      milestone: null,
      assignees: [{ login: 'ada', name: 'Ada Lovelace' }],
      ignoredLabels: [],
    });
  });

  it('has no assignee without one, and skips an issue whose identifier is no key', () => {
    expect(linearTicket(node(TODO), [], MAPPED, NOW)?.assignees).toEqual([]);
    expect(
      linearTicket(node(TODO, { identifier: 'eng-12' }), [], MAPPED, NOW),
    ).toBeUndefined();
    expect(
      linearTicket(node(TODO, { identifier: '12' }), [], MAPPED, NOW),
    ).toBeUndefined();
  });

  it('stores a mapped status as a label with its colour, and no unmapped status', () => {
    expect(linearTicket(node(READY), [], MAPPED, NOW)?.labels).toEqual([
      { name: 'spec', color: '#26b5ce' },
      { name: 'Ready for agent', color: '#4ea7fc' },
    ]);
    expect(
      linearTicket(node(s('ready for agent')), [], MAPPED, NOW)?.labels,
    ).toEqual([{ name: 'spec', color: '#26b5ce' }]);
  });

  const labelled = (state: LinearState, names: string[]) =>
    linearTicket(
      node(state, {
        labels: {
          nodes: names.map((name) => ({ name, color: '#bec2c8' })),
        },
      }),
      [],
      MAPPED,
      NOW,
    );

  it('drops a Linear label named like a mapped status, in any case and with spaces around, and lists it as Linear spells it', () => {
    expect(
      labelled(TODO, [
        'Ready for agent',
        'factory',
        'needs SPEC',
        ' In Progress ',
        'Ready for agent',
        'ready for agent',
      ]),
    ).toMatchObject({
      labels: [{ name: 'factory', color: '#bec2c8' }],
      ignoredLabels: [
        'Ready for agent',
        'needs SPEC',
        ' In Progress ',
        'ready for agent',
      ],
      labelEvents: [],
    });
  });

  it('keeps one label with the colour of the mapped status a ticket is in, and still lists the label', () => {
    expect(labelled(READY, ['ready for agent'])).toMatchObject({
      labels: [{ name: 'Ready for agent', color: '#4ea7fc' }],
      ignoredLabels: ['ready for agent'],
    });
    expect(
      linearTicket(
        node(READY, {
          state: { ...READY, color: null },
          labels: { nodes: [{ name: 'Ready for agent', color: '#ff0000' }] },
        }),
        [],
        MAPPED,
        NOW,
      ),
    ).toMatchObject({
      labels: [{ name: 'Ready for agent', color: null }],
      ignoredLabels: ['Ready for agent'],
    });
  });

  it('keeps a label named like a status no flow state maps to', () => {
    expect(labelled(TODO, ['Todo', 'Ready for agents'])).toMatchObject({
      labels: [
        { name: 'Todo', color: '#bec2c8' },
        { name: 'Ready for agents', color: '#bec2c8' },
      ],
      ignoredLabels: [],
    });
  });

  it.each([
    [DONE, { completedAt: T2 }, T2],
    [CANCELED, { canceledAt: T1 }, T1],
    [DUPLICATE, {}, T3],
  ])('is closed in a %o state', (state, times, closedAt) => {
    const ticket = linearTicket(
      node(state, times),
      [entry(T3, TODO, state)],
      MAPPED,
      NOW,
    );
    expect(ticket).toMatchObject({ state: 'closed', closedAt });
    expect(ticket?.stateEvents).toEqual([{ state: 'closed', at: T3 }]);
  });

  it('turns the status history into label, close and reopen events', () => {
    const ticket = linearTicket(
      node(WORKING),
      [
        entry(T1, TODO, READY),
        entry(T2, READY, DONE),
        entry(T3, DONE, WORKING),
      ],
      MAPPED,
      NOW,
    );
    expect(ticket?.labelEvents).toEqual([
      { label: 'Ready for agent', added: true, at: T1 },
      { label: 'Ready for agent', added: false, at: T2 },
      { label: 'In Progress', added: true, at: T3 },
    ]);
    expect(ticket).toMatchObject({
      reopened: true,
      stateEvents: [
        { state: 'closed', at: T2 },
        { state: 'reopened', at: T3 },
      ],
    });
  });

  it('applies entries at the same time in history order', () => {
    const ticket = linearTicket(
      node(SPEC),
      [
        entry(T2, READY, SPEC),
        entry(T1, TODO, READY),
        entry(T2, SPEC, READY),
        entry(T2, READY, SPEC),
      ],
      MAPPED,
      NOW,
    );
    expect(ticket?.labelEvents).toEqual([
      { label: 'Ready for agent', added: true, at: T1 },
      { label: 'Ready for agent', added: false, at: T2 },
      { label: 'Needs spec', added: true, at: T2 },
      { label: 'Needs spec', added: false, at: T2 },
      { label: 'Ready for agent', added: true, at: T2 },
      { label: 'Ready for agent', added: false, at: T2 },
      { label: 'Needs spec', added: true, at: T2 },
    ]);
  });

  it("adds the first status at creation: the oldest entry's, else the current one", () => {
    expect(
      linearTicket(node(TODO), [entry(T1, SPEC, TODO)], MAPPED, NOW)
        ?.labelEvents,
    ).toEqual([
      { label: 'Needs spec', added: true, at: CREATED },
      { label: 'Needs spec', added: false, at: T1 },
    ]);
    expect(linearTicket(node(READY), [], MAPPED, NOW)?.labelEvents).toEqual([
      { label: 'Ready for agent', added: true, at: CREATED },
    ]);
  });

  it('closes a ticket created in a closed type at its creation', () => {
    const ticket = linearTicket(node(CANCELED), [], MAPPED, NOW);
    expect(ticket).toMatchObject({
      state: 'closed',
      closedAt: CREATED,
      stateEvents: [{ state: 'closed', at: CREATED }],
    });
    expect(
      linearTicket(node(TODO), [entry(T1, DONE, TODO)], MAPPED, NOW),
    ).toMatchObject({
      state: 'open',
      reopened: true,
      stateEvents: [
        { state: 'closed', at: CREATED },
        { state: 'reopened', at: T1 },
      ],
    });
  });
});

describe('historyEntryOf', () => {
  it('keeps the entries that change the status', () => {
    expect(
      historyEntryOf({
        createdAt: T1,
        fromState: { name: 'Todo', type: 'unstarted', color: '#E2E2E2' },
        toState: null,
      }),
    ).toEqual({
      at: T1,
      from: { name: 'Todo', type: 'unstarted', color: '#e2e2e2' },
      to: null,
    });
    expect(
      historyEntryOf({ createdAt: T1, fromState: null, toState: null }),
    ).toBeUndefined();
    expect(
      historyEntryOf({ createdAt: 'never', fromState: TODO, toState: DONE }),
    ).toBeUndefined();
  });
});
