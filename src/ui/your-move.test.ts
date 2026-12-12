import { describe, expect, it } from 'vitest';
import type { WaitingIssue } from '../stats/types.ts';
import { APP, LIB } from './feature-fixtures.ts';
import { WAITING_NOW, someWaiting } from './waiting-fixtures.ts';
import { yourMoveCards, yourMoveHeading } from './your-move.ts';

function cardsOf(issues: WaitingIssue[]) {
  return yourMoveCards(
    { ...someWaiting, issues },
    { period: '7d' },
    WAITING_NOW,
  );
}

function issueAt(index: number): WaitingIssue {
  const issue = someWaiting.issues[index];
  if (issue === undefined) throw new Error('No waiting issue');
  return issue;
}

describe('yourMoveHeading', () => {
  it('carries the count once known', () => {
    expect(yourMoveHeading(undefined)).toBe('Your move');
    expect(yourMoveHeading(13)).toBe('Your move · 13');
  });
});

describe('yourMoveCards', () => {
  it('keeps the order and the data of the rows', () => {
    const cards = yourMoveCards(someWaiting, { period: '7d' }, WAITING_NOW);
    expect(cards.map(({ label }) => label)).toEqual([
      '#58 Retry failed exports',
      '#63 Audit log filters',
      '#66 Webhook signatures',
      '#71 Rate limit per token',
      '#69 Bulk tag edit',
    ]);
    expect(cards[0]).toMatchObject({
      reasons: 'Below threshold (48)',
      tone: 'warning',
      wait: '1 d 4 h',
      href: `/features/58?project=${encodeURIComponent(APP)}&period=7d`,
      links: [
        {
          text: 'Review',
          href: `/features/58?project=${encodeURIComponent(APP)}&period=7d#pull-request`,
        },
      ],
      blockedOnly: false,
    });
  });

  it('joins several reasons in order and keeps one wait', () => {
    const [, asking] = cardsOf(someWaiting.issues);
    expect(asking).toMatchObject({
      reasons: 'Blocked · Spec question',
      tone: 'danger',
      wait: '3 h 05 min',
      links: [
        {
          text: 'Answer',
          href: `/features/63?project=${encodeURIComponent(LIB)}&period=7d#questions`,
        },
      ],
      blockedOnly: false,
    });
  });

  it('shows Blocked alone without an open stop', () => {
    const [blocked] = cardsOf([issueAt(3)]);
    expect(blocked).toMatchObject({
      reasons: 'Blocked',
      tone: 'danger',
      wait: null,
      links: [],
      blockedOnly: true,
    });
  });

  it('keeps the wait of a Blocked issue with an open stop', () => {
    const [blocked] = cardsOf([
      { ...issueAt(3), since: '2026-11-24T14:00:00.000Z' },
    ]);
    expect(blocked).toMatchObject({ wait: '1 h 00 min', blockedOnly: true });
  });

  it('shows — for another issue without an open stop', () => {
    const [asking] = cardsOf([issueAt(4)]);
    expect(asking).toMatchObject({ reasons: 'Spec question', wait: '—' });
  });

  it('gives one link per distinct target, in reason order', () => {
    const [card] = cardsOf([
      {
        ...issueAt(0),
        reasons: ['spec-question', 'below-threshold', 'gates-failed'],
      },
    ]);
    expect(card?.reasons).toBe(
      'Spec question · Below threshold (48) · Gates failed',
    );
    expect(card?.links.map(({ text }) => text)).toEqual(['Answer', 'Review']);
  });
});
