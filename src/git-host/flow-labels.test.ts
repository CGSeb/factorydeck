import { describe, expect, it } from 'vitest';
import {
  type FlowLabelSettings,
  MAX_CLEANED_ISSUES,
  type StoredIssue,
  type StoredRequest,
  flowLabelRemovals,
} from './flow-labels.ts';
import { flowLabelsLine } from './flow-label-cleanup.ts';
import type { IssueCli, IssueCliResult } from './issue-cli.ts';
import { removeIssueLabels } from './issue-host.ts';

const SETTINGS: FlowLabelSettings = {
  labels: {
    ready: 'agent:ready',
    working: 'agent:working',
    needs_spec: 'agent:needs-spec',
    review: 'agent:review',
    blocked: 'agent:blocked',
  },
  specLabel: 'spec',
  autoMerge: true,
};

const MERGED_AT = new Date('2026-03-02T10:00:00Z');

function issue(
  number: number,
  labels: string[],
  state: 'open' | 'closed' = 'closed',
): StoredIssue {
  return {
    number,
    state,
    labels: labels.map((name) => ({ name, color: null })),
    reopened: false,
    needsSpec: [],
  };
}

function request(
  closes: number[],
  state: 'open' | 'merged' | 'closed' = 'merged',
  mergedAt: Date | null = MERGED_AT,
  updatedAt: Date = MERGED_AT,
): StoredRequest {
  return {
    state,
    mergedAt: state === 'merged' ? mergedAt : null,
    updatedAt,
    closes: closes.map(String),
    report: null,
    reports: [],
  };
}

describe('flowLabelRemovals', () => {
  it('removes each flow label of a merged issue, matched without spaces or letter case, in its stored spelling', () => {
    expect(
      flowLabelRemovals(
        [
          issue(1, [
            'spec',
            ' Agent:Review ',
            'agent:ready',
            'AGENT:WORKING',
            'agent:needs-spec',
            'agent:blocked',
          ]),
        ],
        [request([1])],
        SETTINGS,
      ),
    ).toEqual([
      {
        number: 1,
        labels: [
          ' Agent:Review ',
          'agent:ready',
          'AGENT:WORKING',
          'agent:needs-spec',
          'agent:blocked',
        ],
      },
    ]);
  });

  it('keeps the spec label, the bug label and any other label', () => {
    expect(
      flowLabelRemovals(
        [issue(1, ['spec', 'bug', 'feature', 'agent:review'])],
        [request([1])],
        SETTINGS,
      ),
    ).toEqual([{ number: 1, labels: ['agent:review'] }]);
  });

  it('keeps a flow label configured equal to the spec label', () => {
    expect(
      flowLabelRemovals([issue(1, ['Spec', 'agent:review'])], [request([1])], {
        ...SETTINGS,
        specLabel: ' SPEC',
        labels: { ...SETTINGS.labels, ready: 'spec' },
      }),
    ).toEqual([{ number: 1, labels: ['agent:review'] }]);
  });

  it('removes every flow label when the factory names no spec label', () => {
    expect(
      flowLabelRemovals([issue(1, ['spec', 'agent:review'])], [request([1])], {
        ...SETTINGS,
        specLabel: null,
      }),
    ).toEqual([{ number: 1, labels: ['agent:review'] }]);
  });

  it('leaves an issue closed without merge, an open issue at a merged stage, an open issue and an issue with no flow label', () => {
    expect(
      flowLabelRemovals(
        [
          issue(1, ['agent:review']),
          issue(2, ['agent:review'], 'open'),
          issue(3, ['agent:review'], 'open'),
          issue(4, ['spec']),
        ],
        [
          request([1], 'closed'),
          request([2]),
          request([3], 'open'),
          request([4]),
        ],
        SETTINGS,
      ),
    ).toEqual([]);
  });

  it(`attempts at most ${String(MAX_CLEANED_ISSUES)} issues, the most recently merged first, then the highest number`, () => {
    const issues = Array.from({ length: 60 }, (_, index) =>
      issue(index + 1, ['agent:review']),
    );
    const at = (hours: number) =>
      new Date(MERGED_AT.getTime() + hours * 3_600_000);
    const requests = issues.map(({ number }) =>
      number === 1
        ? request([1], 'merged', null, at(100))
        : request([number], 'merged', at(number % 3)),
    );
    const numbers = flowLabelRemovals(issues, requests, SETTINGS).map(
      (removal) => removal.number,
    );
    const descending = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) => from - index * 3);
    const expected = [
      1,
      ...descending(59, 20),
      ...descending(58, 19),
      ...descending(60, 10),
    ];
    expect(numbers).toEqual(expected);
    expect(numbers).toHaveLength(MAX_CLEANED_ISSUES);
  });

  it('takes the latest merged request of an issue as its merge time', () => {
    const numbers = flowLabelRemovals(
      [issue(1, ['agent:review']), issue(2, ['agent:review'])],
      [
        request([1], 'merged', new Date('2026-03-01T00:00:00Z')),
        request([1], 'merged', new Date('2026-03-04T00:00:00Z')),
        request([2], 'merged', new Date('2026-03-03T00:00:00Z')),
      ],
      SETTINGS,
    ).map((removal) => removal.number);
    expect(numbers).toEqual([1, 2]);
  });
});

function scripted(answers: Record<string, IssueCliResult>): {
  cli: IssueCli;
  calls: string[][];
} {
  const calls: string[][] = [];
  return {
    calls,
    cli: (args) => {
      calls.push(args);
      return Promise.resolve(
        answers[args.at(-1) ?? ''] ?? { ok: true, value: {} },
      );
    },
  };
}

function refused(status: number): IssueCliResult {
  return {
    ok: false,
    failure: status === 404 ? 'not-found' : 'forbidden',
    status,
    message: `gh: Error (HTTP ${String(status)})`,
  };
}

const GITHUB = {
  gitHost: 'github' as const,
  host: 'github.com',
  path: 'example-org/example-app',
  issue: 7,
};

const GITLAB = {
  gitHost: 'gitlab' as const,
  host: 'gitlab.example.test',
  path: 'example-group/example-api',
  issue: 7,
};

const BASE = 'repos/example-org/example-app/issues/7/labels';

describe('removeIssueLabels', () => {
  it('sends one GitHub DELETE per label, the name encoded, a 404 counted as removed', async () => {
    const { cli, calls } = scripted({
      [`${BASE}/agent%3Aready`]: refused(404),
    });
    await expect(
      removeIssueLabels(cli, GITHUB, ['agent:review', 'agent:ready']),
    ).resolves.toEqual({ ok: true, removed: ['agent:review', 'agent:ready'] });
    expect(calls).toEqual([
      ['api', '--method', 'DELETE', `${BASE}/agent%3Areview`],
      ['api', '--method', 'DELETE', `${BASE}/agent%3Aready`],
    ]);
  });

  it('stops at the first refused GitHub removal, naming those already removed', async () => {
    const { cli, calls } = scripted({
      [`${BASE}/agent%3Aready`]: refused(403),
    });
    await expect(
      removeIssueLabels(cli, GITHUB, [
        'agent:review',
        'agent:ready',
        'agent:working',
      ]),
    ).resolves.toEqual({
      ok: false,
      removed: ['agent:review'],
      failure: refused(403),
    });
    expect(calls).toHaveLength(2);
  });

  it('sends one GitLab update of the issue with the names joined by commas, a 404 counted as removed', async () => {
    const issuePath = 'projects/example-group%2Fexample-api/issues/7';
    const { cli, calls } = scripted({ [issuePath]: refused(404) });
    await expect(
      removeIssueLabels(cli, GITLAB, ['agent:review', 'Agent::Ready']),
    ).resolves.toEqual({
      ok: true,
      removed: ['agent:review', 'Agent::Ready'],
    });
    expect(calls).toEqual([
      [
        'api',
        '--method',
        'PUT',
        '--raw-field',
        'remove_labels=agent:review,Agent::Ready',
        issuePath,
      ],
    ]);
  });

  it('removes nothing when GitLab refuses', async () => {
    const { cli } = scripted({
      'projects/example-group%2Fexample-api/issues/7': refused(403),
    });
    await expect(
      removeIssueLabels(cli, GITLAB, ['agent:review']),
    ).resolves.toEqual({ ok: false, removed: [], failure: refused(403) });
  });
});

describe('flowLabelsLine', () => {
  it('names the project and the message', () => {
    expect(flowLabelsLine('app', 'Bad token')).toBe(
      'Could not remove flow labels of app: Bad token',
    );
  });
});
