import { describe, expect, it } from 'vitest';
import { failedJobsSpokenText } from './components/failed-jobs.ts';
import {
  startsOnceText,
  waitingOfReferences,
  waitingShortText,
  waitingSpokenText,
} from './components/waiting-on.ts';
import { featurePath } from './features-api.ts';
import { frictionFiltersOf, frictionsHref } from './frictions-api.ts';
import { chipText, issueText } from './frictions-view.ts';
import { actionLabel, jobBadgeLabel } from './issue-build.ts';
import { issueHref as jobIssueHref } from './job-view.ts';
import { job } from './jobs-fixtures.ts';
import { heldText, jobIssueText } from './jobs-view.ts';
import { issueHref } from './session-links.ts';
import { issueTabName, pathTitle } from './tab-title.ts';

describe('links to an issue', () => {
  it('use the reference of a number and of a key', () => {
    const period = { period: 'all' } as const;
    expect(featurePath({ project: 'app', reference: '12' }, period)).toBe(
      '/features/12?project=app&period=all',
    );
    expect(
      featurePath({ project: 'app', reference: 'ENG-7', kind: 'bug' }, period),
    ).toBe('/bugs/ENG-7?project=app&period=all');
    expect(issueHref('12', 'app', { period: undefined })).toBe(
      '/features/12?project=app',
    );
    expect(issueHref('ENG-7', 'app', { period: 'all' }, 'feature')).toBe(
      '/features/ENG-7?project=app&period=all',
    );
    expect(
      jobIssueHref(
        job(1, { issue: { number: 12, reference: '12', title: null } }),
      ),
    ).toBe('/features/12?project=example-app');
    expect(
      jobIssueHref(
        job(2, { issue: { number: null, reference: 'ENG-7', title: null } }),
      ),
    ).toBe('/features/ENG-7?project=example-app');
  });

  it('keep the reference in the frictions filter', () => {
    const href = frictionsHref({
      period: 'all',
      project: 'app',
      issue: 'ENG-7',
    });
    expect(href).toBe('/frictions?period=all&project=app&issue=ENG-7');
    const filters = frictionFiltersOf(new URLSearchParams(href.split('?')[1]));
    expect(filters.issue).toBe('ENG-7');
    expect(chipText(filters, null)).toBe('Issue: ENG-7');
    expect(chipText({ issue: '12' }, null)).toBe('Issue: #12');
    expect(
      frictionFiltersOf(new URLSearchParams('project=app&issue=eng-7')).issue,
    ).toBeUndefined();
  });
});

describe('the tab title of an issue page', () => {
  it('shows the reference as it is shown on the page', () => {
    expect(pathTitle('/features/12')).toBe('#12');
    expect(pathTitle('/bugs/12')).toBe('#12');
    expect(pathTitle('/features/ENG-7')).toBe('ENG-7');
    expect(pathTitle('/bugs/ENG-7')).toBe('ENG-7');
    expect(issueTabName('12', 'Export menu')).toBe('#12 Export menu');
    expect(issueTabName('ENG-7', ' Tracker ticket ')).toBe(
      'ENG-7 Tracker ticket',
    );
    expect(issueTabName('ENG-7', null)).toBeUndefined();
  });

  it('keeps the path with # when it is not a reference', () => {
    expect(pathTitle('/features/x12')).toBe('#x12');
    expect(pathTitle('/features/eng-7')).toBe('#eng-7');
  });
});

describe('texts that name an issue', () => {
  it('write a number with # and a key as it is', () => {
    expect(issueText('12', { status: 'not-collected' })).toBe('#12');
    expect(issueText('ENG-7', { status: 'not-collected' })).toBe('ENG-7');
    expect(jobIssueText({ number: null, reference: 'ENG-7', title: 'T' })).toBe(
      'T (ENG-7)',
    );
    expect(actionLabel('build', 'ENG-7')).toBe('Build issue ENG-7');
    expect(actionLabel('fix', '12')).toBe('Fix bug #12');
    expect(
      jobBadgeLabel(
        {
          id: 1,
          state: 'queued',
          cancelRequested: false,
          kind: 'build',
          pausedUntil: null,
        },
        'ENG-7',
      ),
    ).toBe('Queued job of issue ENG-7');
    expect(failedJobsSpokenText(2, 'ENG-7')).toBe(
      'Failed jobs, 2 failed jobs of issue ENG-7',
    );
  });

  it('read a key as issue ENG-7 where a number reads issue 12', () => {
    const waiting = waitingOfReferences(['ENG-7', '12']);
    expect(waiting).toEqual({ reference: '12', more: 1 });
    const keys = waitingOfReferences(['ENG-9', 'ENG-7']);
    expect(keys).toEqual({ reference: 'ENG-7', more: 1 });
    if (keys === null) throw new Error('Expected a waiting issue');
    expect(waitingShortText(keys)).toBe('Waiting on ENG-7 +1');
    expect(waitingSpokenText(keys)).toBe('Waiting on issue ENG-7 and 1 more');
    expect(startsOnceText(keys)).toBe(
      'Starts once ENG-7 +1 is merged or closed',
    );
    expect(
      heldText(
        job(3, {
          state: 'queued',
          waitingOn: [],
          waitingOnReferences: ['ENG-7'],
        }),
      ),
    ).toEqual({ shown: 'Waiting on ENG-7', spoken: 'Waiting on issue ENG-7' });
  });
});
