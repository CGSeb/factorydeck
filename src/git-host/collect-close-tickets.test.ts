import { describe, expect, it } from 'vitest';
import type { FakeLinearIssue } from '../demo/fake-linear-issues.ts';
import { T0, T1, T2 } from '../test/git-host.ts';
import {
  CLOSED_AT,
  REOPENED_AT,
  answering,
  closeCalls,
  closeProjects,
  fake,
  merged,
  stateOf,
} from '../test/linear-close.ts';
import {
  collectWith,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { outcomeContext } from '../test/outcome.ts';

const ctx = outcomeContext();
const { linearWith, slugOf } = closeProjects(ctx);

describe('closing Linear tickets after the merge', () => {
  it('moves a ticket whose pull request is merged to the first completed status', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    const data = workspace([ticket(12, { state: 'In Review' })]);
    const { result, calls } = await collectWith(ctx, fake(data));
    expect(result.failures).toEqual([]);
    expect(result.ticketCloseFailures).toEqual([]);
    expect(stateOf(data, 'ENG-12')).toBe('Done');
    expect(closeCalls(calls)).toEqual([
      'FactoryDeckCloseStates',
      'FactoryDeckCloseTickets',
      'FactoryDeckIssueState',
    ]);
    const move = calls.at(-1);
    expect(move?.variables).toEqual({ id: 'issue-12', state: 'eng-done' });
    expect(move?.key).toBe(calls[0]?.key);
    const [stored] = await storedTickets(ctx);
    expect(stored).toMatchObject({ ref: 'ENG-12', state: 'open' });
  });

  it('moves the ticket to tracker.done when it is set', async () => {
    await linearWith([merged(20, 'ENG-12')], { done: 'Canceled' });
    const data = workspace([ticket(12, { state: 'In Review' })]);
    const { result } = await collectWith(ctx, fake(data));
    expect(result.ticketCloseFailures).toEqual([]);
    expect(stateOf(data, 'ENG-12')).toBe('Canceled');
  });

  it('fails each move when tracker.done names a status the team no longer has', async () => {
    await linearWith([merged(20, 'ENG-12'), merged(21, 'ENG-13')], {
      done: 'Shipped',
    });
    const data = workspace([
      ticket(12, { state: 'In Review' }),
      ticket(13, { state: 'In Review' }),
    ]);
    const [eng] = data.teams;
    eng?.states.push({ id: 'eng-shipped', name: 'Shipped', type: 'completed' });
    const transport = answering(fake(data), 'FactoryDeckCloseStates', () => {
      eng?.states.pop();
    });
    const { result, calls } = await collectWith(ctx, transport);
    expect(result.failures).toEqual([]);
    const slug = await slugOf();
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ENG-13 of ${slug}: Linear team ENG has no status Shipped.`,
      `Could not close ENG-12 of ${slug}: Linear team ENG has no status Shipped.`,
    ]);
    expect(closeCalls(calls)).not.toContain('FactoryDeckIssueState');
    expect(stateOf(data, 'ENG-12')).toBe('In Review');
  });

  it('closes a ticket merged into a branch that is not the default one', async () => {
    await linearWith([merged(20, 'ENG-12', { baseRefName: 'release/1.2' })]);
    const data = workspace([ticket(12, { state: 'In Review' })]);
    await collectWith(ctx, fake(data));
    expect(stateOf(data, 'ENG-12')).toBe('Done');
  });

  it('leaves a ticket reopened after the merge open, then and at the next runs', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    const data = workspace([ticket(12, { state: 'In Review' })]);
    await collectWith(ctx, fake(data), T2);
    expect(stateOf(data, 'ENG-12')).toBe('Done');
    const [closed] = data.issues ?? [];
    if (closed === undefined) throw new Error('No ticket');
    const reopenedAt = '2026-03-05T12:00:00Z';
    data.issues = [
      {
        ...closed,
        state: 'In Review',
        updatedAt: reopenedAt,
        history: [
          ...(closed.history ?? []),
          { createdAt: reopenedAt, from: 'Done', to: 'In Review' },
        ],
      },
    ];
    const { calls } = await collectWith(
      ctx,
      fake(data),
      '2026-03-06T10:00:00Z',
    );
    expect(closeCalls(calls)).toEqual([]);
    expect(stateOf(data, 'ENG-12')).toBe('In Review');
    const [stored] = await storedTickets(ctx);
    expect(stored).toMatchObject({ state: 'open', reopened: true });
  });

  it('leaves a ticket reopened in Linear after the merge before the first read', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    const reopened: FakeLinearIssue = ticket(12, {
      state: 'In Review',
      updatedAt: REOPENED_AT,
      history: [
        { createdAt: CLOSED_AT, from: 'In Review', to: 'Done' },
        { createdAt: REOPENED_AT, from: 'Done', to: 'In Review' },
      ],
    });
    const data = workspace([reopened]);
    const { calls } = await collectWith(ctx, fake(data));
    expect(closeCalls(calls)).toEqual([]);
    expect(stateOf(data, 'ENG-12')).toBe('In Review');
  });

  it('closes a ticket closed and reopened before the merge', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    const data = workspace([
      ticket(12, {
        state: 'In Review',
        updatedAt: T1,
        history: [
          { createdAt: T0, from: 'In Review', to: 'Done' },
          { createdAt: T1, from: 'Done', to: 'In Review' },
        ],
      }),
    ]);
    await collectWith(ctx, fake(data));
    expect(stateOf(data, 'ENG-12')).toBe('Done');
  });

  it('sends nothing for a ticket already closed', async () => {
    await linearWith([merged(20, 'ENG-12')]);
    const data = workspace([
      ticket(12, { state: 'Canceled', canceledAt: CLOSED_AT }),
    ]);
    const { calls } = await collectWith(ctx, fake(data));
    expect(closeCalls(calls)).toEqual([]);
    expect(stateOf(data, 'ENG-12')).toBe('Canceled');
  });

  it.each(['Canceled', 'Duplicate', 'Done'])(
    'skips a ticket moved to %s since the collection read it',
    async (state) => {
      await linearWith([merged(20, 'ENG-12')]);
      const data = workspace([ticket(12, { state: 'In Review' })]);
      const transport = answering(fake(data), 'FactoryDeckCloseTickets', () => {
        const [found] = data.issues ?? [];
        if (found !== undefined) found.state = state;
      });
      const { result, calls } = await collectWith(ctx, transport);
      expect(result.ticketCloseFailures).toEqual([]);
      expect(closeCalls(calls)).toEqual([
        'FactoryDeckCloseStates',
        'FactoryDeckCloseTickets',
      ]);
      expect(stateOf(data, 'ENG-12')).toBe(state);
    },
  );

  it('skips a ticket already in tracker.done', async () => {
    await linearWith([merged(20, 'ENG-12')], { done: 'Ready for agent' });
    const data = workspace([ticket(12, { state: 'In Review' })]);
    const transport = answering(fake(data), 'FactoryDeckCloseTickets', () => {
      const [found] = data.issues ?? [];
      if (found !== undefined) found.state = 'Ready for agent';
    });
    const { calls } = await collectWith(ctx, transport);
    expect(closeCalls(calls)).toEqual([
      'FactoryDeckCloseStates',
      'FactoryDeckCloseTickets',
    ]);
  });
});
