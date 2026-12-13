import { describe, expect, it } from 'vitest';
import { MAX_DATA_BYTES, assertMessage } from './message.ts';
import {
  type MergedFact,
  type MergedIssue,
  cutTo,
  mergedKey,
  mergedMessage,
} from './merged-message.ts';

function issue(reference: string, extra: Partial<MergedIssue> = {}) {
  return {
    reference,
    title: `Issue ${reference}`,
    kind: 'feature' as const,
    ...extra,
  };
}

function fact(extra: Partial<MergedFact> = {}): MergedFact {
  return {
    gitHost: 'github',
    slug: 'shop',
    request: {
      number: 34,
      title: 'Add the basket',
      url: 'https://github.com/owner/shop/pull/34',
    },
    issues: [issue('12')],
    stage: 'merged',
    ...extra,
  };
}

describe('mergedMessage', () => {
  it('names the pull request, the issue it closes, its stage and links', () => {
    expect(mergedMessage(fact())).toEqual({
      title: 'Merged · Pull request #34 Add the basket',
      lines: ['Closes #12 Issue 12', 'Merged without a person'],
      links: [
        { label: 'Open #12', path: '/features/12?project=shop' },
        {
          label: 'Open the pull request',
          url: 'https://github.com/owner/shop/pull/34',
        },
      ],
      data: {
        request: {
          number: 34,
          title: 'Add the basket',
          url: 'https://github.com/owner/shop/pull/34',
        },
        issues: [{ reference: '12', title: 'Issue 12' }],
        issueCount: 1,
        stage: 'merged',
      },
    });
  });

  it('names a GitLab merge request and a bug page of a tracker key', () => {
    const message = mergedMessage(
      fact({
        gitHost: 'gitlab',
        slug: 'group/lab',
        request: {
          number: 7,
          title: 'Fix login',
          url: 'https://gitlab.com/group/lab/-/merge_requests/7',
        },
        issues: [issue('ENG-3', { kind: 'bug' })],
        stage: 'merged-by-person',
      }),
    );
    expect(message.title).toBe('Merged · Merge request !7 Fix login');
    expect(message.lines).toEqual([
      'Closes ENG-3 Issue ENG-3',
      'Merged by a person',
    ]);
    expect(message.links).toEqual([
      { label: 'Open ENG-3', path: '/bugs/ENG-3?project=group%2Flab' },
      {
        label: 'Open the merge request',
        url: 'https://gitlab.com/group/lab/-/merge_requests/7',
      },
    ]);
  });

  it('lists 3 issues then the count of the others, and the stage after a person', () => {
    const message = mergedMessage(
      fact({
        issues: ['1', '2', '3', '4', '5'].map((ref) => issue(ref)),
        stage: 'merged-after-person',
      }),
    );
    expect(message.lines).toEqual([
      'Closes #1 Issue 1',
      'Closes #2 Issue 2',
      'Closes #3 Issue 3',
      'and 2 more',
      'Merged after a person',
    ]);
    expect(message.data['issueCount']).toBe(5);
  });

  it('leaves out the request link when its URL is not http or https', () => {
    const message = mergedMessage(
      fact({ request: { number: 34, title: 'T', url: 'ftp://host/34' } }),
    );
    expect(message.links).toEqual([
      { label: 'Open #12', path: '/features/12?project=shop' },
    ]);
    expect(message.data['request']).toMatchObject({ url: 'ftp://host/34' });
  });

  it('cuts long titles and lines and keeps data within its bound', () => {
    const long = '€'.repeat(5000);
    const message = mergedMessage(
      fact({
        request: { number: 34, title: long, url: 'https://h.test/34' },
        issues: Array.from({ length: 40 }, (_, index) =>
          issue(String(index + 1), { title: long }),
        ),
      }),
    );
    assertMessage(message);
    expect(message.title).toHaveLength(200);
    expect(message.title.endsWith('€…')).toBe(true);
    expect(message.lines[0]).toHaveLength(500);
    expect(message.lines[0]?.endsWith('€…')).toBe(true);
    expect(message.lines[3]).toBe('and 37 more');
    const data = message.data as {
      request: { title: string };
      issues: { reference: string; title: string }[];
      issueCount: number;
    };
    expect(data.request.title).toBe(`${'€'.repeat(199)}…`);
    expect(data.issues[0]?.title).toBe(`${'€'.repeat(199)}…`);
    expect(data.issueCount).toBe(40);
    expect(data.issues.length).toBeLessThan(20);
    expect(data.issues.map((row) => row.reference)).toEqual(
      Array.from({ length: data.issues.length }, (_, index) =>
        String(index + 1),
      ),
    );
    expect(
      Buffer.byteLength(JSON.stringify(message.data), 'utf8'),
    ).toBeLessThanOrEqual(MAX_DATA_BYTES);
    const withOneMore = {
      ...message.data,
      issues: [
        ...data.issues,
        { reference: 'n', title: `${'€'.repeat(199)}…` },
      ],
    };
    expect(
      Buffer.byteLength(JSON.stringify(withOneMore), 'utf8'),
    ).toBeGreaterThan(MAX_DATA_BYTES);
  });

  it('keeps at most 20 issues in data', () => {
    const message = mergedMessage(
      fact({
        issues: Array.from({ length: 25 }, (_, index) =>
          issue(String(index + 1)),
        ),
      }),
    );
    expect(message.data['issues']).toHaveLength(20);
    expect(message.data['issueCount']).toBe(25);
  });
});

describe('cutTo', () => {
  it('keeps a text at the bound and cuts one over it', () => {
    expect(cutTo('a'.repeat(200), 200)).toBe('a'.repeat(200));
    expect(cutTo('a'.repeat(201), 200)).toBe(`${'a'.repeat(199)}…`);
  });

  it('never cuts inside a surrogate pair', () => {
    const text = `${'a'.repeat(198)}😀${'b'.repeat(10)}`;
    expect(cutTo(text, 200)).toBe(`${'a'.repeat(198)}…`);
  });
});

describe('mergedKey', () => {
  it('writes the merge time in UTC with milliseconds', () => {
    expect(mergedKey(34, new Date('2026-03-12T10:00:00Z'))).toBe(
      'merged:34:2026-03-12T10:00:00.000Z',
    );
  });
});
