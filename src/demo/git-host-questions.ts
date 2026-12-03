import type { DemoIssue } from './demo-items.ts';

type Row = Record<string, unknown>;

const DAY = 86_400_000;
const LEAD_DAYS = 0.01;

function ago(now: Date, ms: number): string {
  return new Date(now.getTime() - ms).toISOString();
}

export const DEMO_QUESTIONS_AUTHOR = 'example-bot';

function questionsBody(issue: DemoIssue): string {
  return [
    `## Questions on #${String(issue.number)}`,
    '',
    'The spec leaves two choices open:',
    '',
    '1. Should archived rows be included? Options: **yes**, **no**. I recommend no.',
    '2. Which date format: `YYYY-MM-DD` or the locale format?',
    '',
    '- [x] Columns agreed',
    '- [ ] Archived rows',
    '',
    'See the [spec format](https://example.com/specs) for context.',
  ].join('\n');
}

function githubQuestionComments(
  now: Date,
  repository: string,
  issues: readonly DemoIssue[],
): Record<string, Row[]> {
  return Object.fromEntries(
    issues.flatMap((issue) => {
      const at = issue.needsSpecAt;
      if (at === undefined || at.removedDaysAgo !== null) return [];
      const id = 9_000 + issue.number;
      return [
        [
          String(issue.number),
          [
            {
              id,
              html_url: `https://github.com/${repository}/issues/${String(issue.number)}#issuecomment-${String(id)}`,
              user: { login: DEMO_QUESTIONS_AUTHOR },
              created_at: ago(now, (at.addedDaysAgo + LEAD_DAYS) * DAY),
              body: questionsBody(issue),
            },
          ],
        ],
      ];
    }),
  );
}

function labelEvent(now: Date, added: boolean, daysAgo: number): Row {
  return {
    __typename: added ? 'LabeledEvent' : 'UnlabeledEvent',
    createdAt: ago(now, daysAgo * DAY),
    label: { name: 'agent:needs-spec' },
  };
}

function needsSpecEvents(now: Date, issue: DemoIssue): Row[] {
  const at = issue.needsSpecAt;
  if (at !== undefined) {
    return [
      labelEvent(now, true, at.addedDaysAgo),
      ...(at.removedDaysAgo === null
        ? []
        : [labelEvent(now, false, at.removedDaysAgo)]),
    ];
  }
  if (issue.needsSpec !== true) return [];
  return [
    {
      __typename: 'LabeledEvent',
      createdAt: ago(now, (issue.daysAgo - 0.5) * DAY),
      label: { name: 'agent:needs-spec' },
    },
    {
      __typename: 'UnlabeledEvent',
      createdAt: ago(now, (issue.daysAgo - 0.75) * DAY),
      label: { name: 'agent:needs-spec' },
    },
  ];
}

export function needsSpecData(
  now: Date,
  repository: string,
  issues: readonly DemoIssue[],
): {
  issueComments: Record<string, Row[]>;
  labelEvents: Record<string, Row[]>;
} {
  return {
    issueComments: githubQuestionComments(now, repository, issues),
    labelEvents: Object.fromEntries(
      issues.map((issue) => [
        String(issue.number),
        needsSpecEvents(now, issue),
      ]),
    ),
  };
}
