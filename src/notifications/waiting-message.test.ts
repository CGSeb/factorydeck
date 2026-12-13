import { describe, expect, it } from 'vitest';
import { assertMessage } from './message.ts';
import {
  type WaitingFact,
  waitingKey,
  waitingMessage,
} from './waiting-message.ts';

const SINCE = new Date('2026-03-12T10:00:00.000Z');

function fact(extra: Partial<WaitingFact> = {}): WaitingFact {
  return {
    slug: 'shop',
    issue: { reference: '12', title: 'Issue 12', kind: 'feature' },
    reason: 'gates-failed',
    since: SINCE,
    score: null,
    ...extra,
  };
}

describe('the waiting message', () => {
  it('links failed gates to the pull request block', () => {
    expect(waitingMessage(fact())).toEqual({
      title: 'Waiting for a person · #12 Issue 12',
      lines: ['Gates failed'],
      links: [
        { label: 'Review', path: '/features/12?project=shop#pull-request' },
      ],
      data: {
        issue: { reference: '12', title: 'Issue 12' },
        reason: 'gates-failed',
        since: '2026-03-12T10:00:00.000Z',
        score: null,
      },
    });
  });

  it('shows tracker keys, and stores and encodes them in the path', () => {
    const message = waitingMessage(
      fact({
        slug: 'my shop',
        reason: 'blocked',
        issue: { reference: 'ENG-123', title: 'Ticket', kind: 'bug' },
      }),
    );

    expect(message.title).toBe('Waiting for a person · ENG-123 Ticket');
    expect(message.links).toEqual([
      { label: 'Open ENG-123', path: '/bugs/ENG-123?project=my%20shop' },
    ]);
    expect(message.data['issue']).toEqual({
      reference: 'ENG-123',
      title: 'Ticket',
    });
  });

  it('keeps the score for below threshold only', () => {
    expect(
      waitingMessage(fact({ reason: 'below-threshold', score: 48 })).data[
        'score'
      ],
    ).toBe(48);
    expect(
      waitingMessage(fact({ reason: 'spec-question', score: 48 })).data[
        'score'
      ],
    ).toBeNull();
  });

  it('cuts long texts to the message bounds', () => {
    const long = 'x'.repeat(600);
    const message = waitingMessage(
      fact({ issue: { reference: '12', title: long, kind: 'feature' } }),
    );

    expect(message.title).toHaveLength(200);
    expect(message.title.endsWith('…')).toBe(true);
    expect(message.data['issue']).toEqual({
      reference: '12',
      title: `${'x'.repeat(199)}…`,
    });
    expect(() => {
      assertMessage(message);
    }).not.toThrow();
  });

  it('keys the reason by the stored reference and its start time', () => {
    expect(waitingKey('ENG-123', 'spec-question', SINCE)).toBe(
      'waiting:ENG-123:spec-question:2026-03-12T10:00:00.000Z',
    );
  });
});
