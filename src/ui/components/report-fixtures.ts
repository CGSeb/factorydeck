import type { TimelineMilestone } from './IssueTimeline.tsx';
import type { TimelineReport } from './SerenityReportDialog.tsx';

export const REPORT_REQUEST = {
  href: 'https://git.example.com/demo/pull/57',
  text: '#57',
};

export const REFUSED_BODY = [
  '## Serenity 64/100',
  '',
  '| Item | Points |',
  '| --- | --- |',
  '| Undeclared shared change | -20 |',
  '| Partial proof | -16 |',
  '',
  'See the [checks](https://git.example.com/demo/pull/57/checks) and the [notes](notes.md).',
  '',
  '<b>raw html</b>',
].join('\n');

export const REFUSED_REPORT: TimelineReport = {
  key: '57@2026-03-02T14:30:00.000Z',
  title: 'Serenity 64/100 (threshold 80)',
  dateTime: '2 Mar, 14:30',
  verdict: 'merge refused: below threshold, gates failed',
  request: REPORT_REQUEST,
  body: REFUSED_BODY,
  commentUrl: 'https://git.example.com/demo/pull/57#issuecomment-1',
};

export const ALLOWED_REPORT: TimelineReport = {
  key: '57@2026-03-02T15:10:00.000Z',
  title: 'Serenity 88/100 (threshold 80)',
  dateTime: '2 Mar, 15:10',
  verdict: 'merge allowed',
  request: REPORT_REQUEST,
  body: '## Serenity 88/100\n\nEvery criterion is proven by a test.',
  commentUrl: 'https://git.example.com/demo/pull/57#issuecomment-2',
};

export const LONG_BODY = [
  '## Serenity 64/100',
  '',
  ...Array.from(
    { length: 30 },
    (_, index) =>
      `- Point ${String(index + 1)}: a finding the reviewer explains in a full sentence.`,
  ),
  '',
  '```',
  `const line = '${'x'.repeat(200)}';`,
  '```',
  '',
  `| ${Array.from({ length: 10 }, (_, index) => `Column ${String(index + 1)}`).join(' | ')} |`,
  `| ${Array.from({ length: 10 }, () => '---').join(' | ')} |`,
  `| ${Array.from({ length: 10 }, () => 'value').join(' | ')} |`,
].join('\n');

export const LONG_REPORT: TimelineReport = {
  ...REFUSED_REPORT,
  body: LONG_BODY,
};

export const REPORT_WITHOUT_URL: TimelineReport = {
  ...ALLOWED_REPORT,
  commentUrl: null,
};

export const SEVERAL_REPORTS: TimelineMilestone[] = [
  {
    id: 'milestone-0',
    afterStep: 'step-1',
    tone: 'warning',
    title: 'Serenity 52/100 (threshold 80) · merge refused: below threshold',
    detail: '2 Mar, 11:05',
    link: REPORT_REQUEST,
  },
  {
    id: 'milestone-1',
    afterStep: 'step-2',
    tone: 'warning',
    title: `${REFUSED_REPORT.title} · ${REFUSED_REPORT.verdict}`,
    detail: REFUSED_REPORT.dateTime,
    link: REPORT_REQUEST,
    report: REFUSED_REPORT,
  },
  {
    id: 'milestone-2',
    afterStep: 'step-2',
    tone: 'success',
    title: `${ALLOWED_REPORT.title} · ${ALLOWED_REPORT.verdict}`,
    detail: ALLOWED_REPORT.dateTime,
    link: REPORT_REQUEST,
    report: ALLOWED_REPORT,
  },
];
