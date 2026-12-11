// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { BUG_GROUPS, type BugList, type BugRow } from '../bugs/types.ts';
import { BUGS_NOW, bugList, bugRow } from './bug-fixtures.ts';
import { BugsTable } from './BugsTable.tsx';
import { FIRST_SHOWN_ROWS } from './bugs-view.ts';
import { WASH_CLASS } from './components/DataTable.tsx';
import type { Job } from './jobs-api.ts';
import { JOBS_NOW, countsOf, job } from './jobs-fixtures.ts';
import { JobsTable } from './JobsTable.tsx';

afterEach(cleanup);

function washedRows(): string[] {
  return [...document.querySelectorAll(`tr.${WASH_CLASS}`)].map(
    (row) => row.querySelector('th')?.textContent ?? '',
  );
}

function washedCards(): string[] {
  return [...document.querySelectorAll(`article.${WASH_CLASS}`)].map(
    (card) => card.querySelector('a')?.textContent ?? '',
  );
}

function jobs(list: readonly Job[], previous?: readonly Job[]): ReactElement {
  const view = countsOf(list);
  return (
    <MemoryRouter>
      <JobsTable
        jobs={view.jobs}
        counts={view.counts}
        selected={null}
        project="/work/app"
        now={JOBS_NOW}
        previous={previous}
      />
    </MemoryRouter>
  );
}

const waiting = job(1, {
  issue: { number: 41, reference: '41', title: 'Sort by day' },
  state: 'queued',
});
const started = { ...waiting, state: 'running' as const };
const other = job(2, {
  issue: { number: 42, reference: '42', title: 'Group by week' },
  state: 'queued',
});
const added = job(3, {
  issue: { number: 43, reference: '43', title: 'Count the runs' },
  state: 'queued',
});
const ended = job(4, {
  issue: { number: 44, reference: '44', title: 'Drop old runs' },
  state: 'succeeded',
});

describe('the wash of the jobs table', () => {
  it('washes a job that moved to another group and a new job', () => {
    const before = [waiting, other];
    const { rerender } = render(jobs(before));
    expect(washedRows()).toEqual([]);
    rerender(jobs([started, other, added], before));
    expect(washedCards()).toEqual([expect.stringContaining('Sort by day')]);
    expect(washedRows()).toEqual([expect.stringContaining('Count the runs')]);
  });

  it('washes nothing when the refresh changes nothing', () => {
    const before = [waiting, other];
    const { rerender } = render(jobs(before));
    rerender(jobs([waiting, other], before));
    expect(washedRows()).toEqual([]);
  });

  it('does not wash a job that lands in a folded group, even once opened', () => {
    const before = [waiting];
    const { rerender } = render(jobs(before));
    rerender(jobs([waiting, ended], before));
    fireEvent.click(screen.getByRole('button', { name: /^Ended/ }));
    expect(
      screen.getByRole('rowheader', { name: /Drop old runs/ }),
    ).toBeTruthy();
    expect(washedRows()).toEqual([]);
  });

  it('washes nothing without data loaded before for the same key', () => {
    const { rerender } = render(jobs([waiting]));
    rerender(jobs([started, added]));
    expect(washedRows()).toEqual([]);
  });
});

function bugs(list: BugList, previous?: BugList): ReactElement {
  return (
    <MemoryRouter>
      <BugsTable
        list={list}
        groups={BUG_GROUPS}
        view={{
          filters: { period: '7d', project: undefined },
          stage: null,
          now: BUGS_NOW,
          shown: { ...FIRST_SHOWN_ROWS, open: 1 },
          onMore: () => undefined,
          foldOf: () => ({ expanded: true }),
          previous,
        }}
      />
    </MemoryRouter>
  );
}

const first: BugRow = bugRow(71, 'Lost filter', { stage: 'ready' });
const second: BugRow = bugRow(72, 'Wrong total', { stage: 'ready' });

describe('the wash of the bugs list', () => {
  it('washes a bug that moved to another group', () => {
    const before = bugList({ open: [first, second] });
    const { rerender } = render(bugs(before));
    rerender(
      bugs(
        bugList({
          open: [second],
          fixing: [{ ...first, stage: 'working' }],
        }),
        before,
      ),
    );
    expect(washedRows()).toEqual([expect.stringContaining('Lost filter')]);
  });

  it('does not wash a new bug behind Show more', () => {
    const before = bugList({ open: [first] });
    const { rerender } = render(bugs(before));
    rerender(bugs(bugList({ open: [first, second] }), before));
    expect(washedRows()).toEqual([]);
  });
});
