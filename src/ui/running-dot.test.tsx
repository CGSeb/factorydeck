// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ANSWERING_JOB,
  CANCELLING_JOB,
  FIXING_JOB,
  PAUSED_JOB,
  QUEUED_JOB,
  REVISING_JOB,
  RUNNING_JOB,
} from './build-fixtures.ts';
import { DataTable, GroupHeaderRow } from './components/DataTable.tsx';
import { SessionStateBadge } from './components/SessionStateBadge.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { jobBadge, jobRunning } from './issue-build.ts';
import {
  JOBS_NOW,
  cancellingJob,
  countsOf,
  pausedJob,
  queuedJob,
  runningJob,
} from './jobs-fixtures.ts';
import { JobsTable } from './JobsTable.tsx';
import { runsNow } from './jobs-view.ts';

afterEach(cleanup);

function pulsing(): Element[] {
  return [...document.querySelectorAll('.fd-pulse')];
}

describe('the running dot', () => {
  it('shows in every running-job pill only', () => {
    expect(
      [RUNNING_JOB, FIXING_JOB, ANSWERING_JOB, REVISING_JOB].map((job) => [
        jobBadge(job).label,
        jobRunning(job),
      ]),
    ).toEqual([
      ['Building', true],
      ['Fixing', true],
      ['Answering', true],
      ['Revising', true],
    ]);
    expect(
      [QUEUED_JOB, CANCELLING_JOB, PAUSED_JOB].map((job) => [
        jobBadge(job).label,
        jobRunning(job),
      ]),
    ).toEqual([
      ['Queued', false],
      ['Cancelling…', false],
      [jobBadge(PAUSED_JOB).label, false],
    ]);
  });

  it('pulses in the last action of a running job card only', () => {
    expect(
      [runningJob, queuedJob, cancellingJob, pausedJob].map(runsNow),
    ).toEqual([true, false, false, false]);
    const view = countsOf([runningJob, queuedJob, cancellingJob, pausedJob]);
    render(
      <MemoryRouter>
        <JobsTable
          jobs={view.jobs}
          counts={view.counts}
          selected={null}
          project="/work/app"
          now={JOBS_NOW}
        />
      </MemoryRouter>,
    );
    expect(pulsing().map((dot) => dot.closest('article')?.textContent)).toEqual(
      [expect.stringContaining(runningJob.lastAction ?? '')],
    );
  });

  it('pulses the dot of a working session, not the others', () => {
    render(
      <>
        <SessionStateBadge state="working" />
        <SessionStateBadge state="waiting" />
        <SessionStateBadge state="inactive" />
      </>,
    );
    expect(pulsing().map((dot) => dot.parentElement?.textContent)).toEqual([
      'Working',
    ]);
  });

  it('never pulses a stage badge or a group marker', () => {
    render(
      <>
        <StageBadge stage="working" />
        <DataTable label="Issues">
          <table>
            <tbody>
              <GroupHeaderRow
                name="Working"
                count={1}
                colSpan={1}
                marker={{ stage: 'working' }}
              />
              <GroupHeaderRow
                name="Fixing"
                count={1}
                colSpan={1}
                marker={{ color: 'var(--fd-stage-working)' }}
              />
            </tbody>
          </table>
        </DataTable>
      </>,
    );
    expect(screen.getAllByText('Working')).toHaveLength(2);
    expect(pulsing()).toEqual([]);
  });
});
