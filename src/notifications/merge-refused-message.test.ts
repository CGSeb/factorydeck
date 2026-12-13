import { describe, expect, it } from 'vitest';
import {
  type MergeRefusedFact,
  mergeRefusedKey,
  mergeRefusedMessage,
} from './merge-refused-message.ts';
import { assertMessage } from './message.ts';
import type { ClosedIssue } from './request-message.ts';

function issue(reference: string, title = `Issue ${reference}`): ClosedIssue {
  return { reference, title, kind: 'feature' };
}

function fact(extra: Partial<MergeRefusedFact> = {}): MergeRefusedFact {
  return {
    gitHost: 'github',
    slug: 'shop',
    request: {
      number: 34,
      title: 'Request 34',
      url: 'https://github.com/owner/shop/pull/34',
    },
    issues: [issue('12')],
    score: 72,
    threshold: 80,
    reasons: ['below-threshold'],
    reportUrl: 'https://github.com/owner/shop/pull/34#c1',
    ...extra,
  };
}

describe('the merge-refused message', () => {
  it('names a GitLab merge request', () => {
    const message = mergeRefusedMessage(fact({ gitHost: 'gitlab' }));

    expect(message.title).toBe('Merge refused · Merge request !34 Request 34');
  });

  it('shows tracker keys and stores them unchanged', () => {
    const message = mergeRefusedMessage(fact({ issues: [issue('ENG-123')] }));

    expect(message.lines[1]).toBe('Closes ENG-123 Issue ENG-123');
    expect(message.links[0]).toEqual({
      label: 'Review ENG-123',
      path: '/features/ENG-123?project=shop#pull-request',
    });
    expect(message.data['issues']).toEqual([
      { reference: 'ENG-123', title: 'Issue ENG-123' },
    ]);
  });

  it('lists three issues, then how many more', () => {
    const issues = ['1', '2', '3', '4', '5'].map((ref) => issue(ref));

    const message = mergeRefusedMessage(fact({ issues }));

    expect(message.lines).toEqual([
      'Serenity 72/100 (threshold 80) · below threshold',
      'Closes #1 Issue 1',
      'Closes #2 Issue 2',
      'Closes #3 Issue 3',
      'and 2 more',
    ]);
    expect(message.data['issueCount']).toBe(5);
  });

  it('leaves out a report link that is not http or https, and keeps it in data', () => {
    const reportUrl = 'javascript:alert(1)';

    const message = mergeRefusedMessage(fact({ reportUrl }));

    expect(message.links.map((link) => link.label)).toEqual(['Review #12']);
    expect(message.data['reportUrl']).toBe(reportUrl);
  });

  it('cuts long texts to the message bounds', () => {
    const long = 'x'.repeat(600);
    const issues = Array.from({ length: 40 }, (_, index) =>
      issue(String(index + 1), long),
    );

    const message = mergeRefusedMessage(
      fact({ request: { ...fact().request, title: long }, issues }),
    );

    expect(message.title).toHaveLength(200);
    expect(message.title.endsWith('…')).toBe(true);
    expect(message.lines[1]).toHaveLength(500);
    expect(message.data['request']).toMatchObject({
      title: `${'x'.repeat(199)}…`,
    });
    const data = message.data['issues'] as unknown[];
    expect(data.length).toBeLessThanOrEqual(20);
    expect(message.data['issueCount']).toBe(40);
    expect(() => {
      assertMessage(message);
    }).not.toThrow();
  });

  it('writes its key with the report time in UTC with milliseconds', () => {
    expect(mergeRefusedKey(34, new Date('2026-03-12T11:00:00+01:00'))).toBe(
      'merge-refused:34:2026-03-12T10:00:00.000Z',
    );
  });
});
