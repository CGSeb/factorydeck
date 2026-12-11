// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  JobAction,
  JobView,
  LoadJob,
  LoadRunEvents,
  RunEventsPage,
} from './job-api.ts';
import {
  JOB_NOW,
  answering,
  event,
  eventsOf,
  failedRun,
  okView,
  refusing,
  run,
  runningJob,
} from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';

function sequence(views: (JobView | undefined)[]): {
  load: LoadJob;
  calls: () => number;
} {
  let count = 0;
  return {
    load: () => {
      const view = views[Math.min(count, views.length - 1)];
      count += 1;
      return Promise.resolve(view);
    },
    calls: () => count,
  };
}

function eventPages(pages: (RunEventsPage | undefined)[]): {
  load: LoadRunEvents;
  afters: number[];
} {
  const afters: number[] = [];
  return {
    load: (_job, _run, after) => {
      afters.push(after);
      return Promise.resolve(
        pages[Math.min(afters.length - 1, pages.length - 1)],
      );
    },
    afters,
  };
}

function page(from: number, count: number, ended: boolean): RunEventsPage {
  const events = Array.from({ length: count }, (_, index) =>
    event(from + index, 'text', `Line ${String(from + index)}`),
  );
  return { cursor: from + count - 1, events, ended };
}

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function Address(): React.ReactElement {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{`${pathname}${search}`}</output>;
}

function show(
  props: Partial<Parameters<typeof JobPage>[0]> & { loadJob: LoadJob },
  path = '/jobs/3',
): void {
  const fallback: JobAction = refusing('unused');
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/jobs/:id"
          element={
            <JobPage
              loadRunEvents={eventsOf([])}
              cancelJob={fallback}
              rerunJob={fallback}
              now={JOB_NOW}
              {...props}
            />
          }
        />
      </Routes>
      <Address />
    </MemoryRouter>,
  );
}

const ended = { ...runningJob, state: 'succeeded' as const };

describe('JobPage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('reloads every 5 seconds while running, then every refreshSeconds', async () => {
    const { load, calls } = sequence([
      okView(runningJob, [run(3)]),
      okView(ended, [{ ...run(3), endedAt: '2026-03-12T09:59:00Z' }]),
    ]);
    show({ loadJob: load });
    await flush();
    expect(calls()).toBe(1);
    await flush(5000);
    expect(calls()).toBe(2);
    expect(screen.getByText('Finished')).toBeTruthy();
    await flush(60_000);
    expect(calls()).toBe(2);
    await flush(3600_000);
    expect(calls()).toBe(3);
  });

  it('keeps the last job when a reload fails', async () => {
    const { load } = sequence([
      okView(runningJob, [run(3)]),
      { status: 'unreachable', refreshSeconds: 10 },
      undefined,
    ]);
    show({ loadJob: load });
    await flush();
    await flush(5000);
    await flush(10_000);
    expect(
      screen.getByText('Running', { selector: '[data-tone]' }),
    ).toBeTruthy();
  });

  it('sends no request for an id that is not a positive whole number', async () => {
    const { load, calls } = sequence([okView(runningJob)]);
    show({ loadJob: load }, '/jobs/0');
    await flush(10_000);
    expect(calls()).toBe(0);
    expect(screen.getByText('Job not found.')).toBeTruthy();
  });

  it('reads the events by pages of 500, then every 2 seconds until the run ends', async () => {
    const { load, afters } = eventPages([
      page(1, 500, false),
      page(501, 10, false),
      page(511, 0, false),
      page(511, 2, true),
    ]);
    show({
      loadJob: sequence([okView(runningJob, [run(3)])]).load,
      loadRunEvents: load,
    });
    await flush();
    expect(afters).toEqual([0, 500]);
    await flush(2000);
    expect(afters).toEqual([0, 500, 510]);
    await flush(2000);
    expect(afters).toEqual([0, 500, 510, 510]);
    await flush(10_000);
    expect(afters).toHaveLength(4);
    expect(screen.getByRole('log').textContent).toContain('Line 512');
  });

  it('retries a failed events request from the last cursor, keeping the lines', async () => {
    const { load, afters } = eventPages([
      page(1, 3, false),
      undefined,
      page(4, 1, true),
    ]);
    show({
      loadJob: sequence([okView(runningJob, [run(3)])]).load,
      loadRunEvents: load,
    });
    await flush();
    await flush(2000);
    expect(screen.getByRole('log').textContent).toContain('Line 3');
    await flush(2000);
    expect(afters).toEqual([0, 3, 3]);
    expect(screen.getByRole('log').textContent).toContain('Line 4');
  });

  it('shows at most the last 5,000 events', async () => {
    const pages = Array.from({ length: 11 }, (_, index) =>
      page(index * 500 + 1, 500, true),
    );
    const { load } = eventPages([...pages, page(5501, 3, true)]);
    show({
      loadJob: sequence([okView(ended, [failedRun])]).load,
      loadRunEvents: load,
    });
    await flush();
    const log = screen.getByRole('log');
    expect(log.querySelectorAll('.fd-job-line')).toHaveLength(5000);
    expect(log.textContent).toContain('503 earlier lines not shown.');
  });

  it('shows the answer of a cancel at once and reloads 5 seconds later', async () => {
    const { load, calls } = sequence([okView(runningJob, [run(3)])]);
    show({
      loadJob: load,
      cancelJob: answering({ ...runningJob, cancelRequested: true }),
    });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancel job',
      }),
    );
    await flush();
    expect(screen.getByText('Cancelling…')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls()).toBe(1);
    await flush(4900);
    expect(calls()).toBe(1);
    await flush(100);
    expect(calls()).toBe(2);
  });

  it('reloads 5 seconds after a cancel whose answer is an ended job', async () => {
    const queued = { ...runningJob, state: 'queued' as const, startedAt: null };
    const { load, calls } = sequence([okView(queued)]);
    show({
      loadJob: load,
      cancelJob: answering({ ...queued, state: 'cancelled' }),
    });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancel job',
      }),
    );
    await flush();
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(calls()).toBe(1);
    await flush(4900);
    expect(calls()).toBe(1);
    await flush(100);
    expect(calls()).toBe(2);
  });

  it('keeps the dialog open when the job ends meanwhile', async () => {
    const { load } = sequence([
      okView(runningJob, [run(3)]),
      okView(ended, [{ ...run(3), endedAt: '2026-03-12T09:59:00Z' }]),
    ]);
    show({
      loadJob: load,
      cancelJob: refusing('This job has already ended'),
    });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await flush(5000);
    expect(screen.getByText('Finished')).toBeTruthy();
    const dialog = screen.getByRole('alertdialog', {
      name: 'Cancel this job?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel job' }));
    await flush();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(
      'This job has already ended',
    );
  });

  it('reloads the job at once after a refusal', async () => {
    const { load, calls } = sequence([okView(ended, [failedRun])]);
    show({ loadJob: load, rerunJob: refusing('Issue #43 is closed') });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Run again' }));
    await flush();
    expect(calls()).toBe(2);
    expect(screen.getByRole('alert').textContent).toBe('Issue #43 is closed');
  });

  it('removes a run that names no run of the job from the address', async () => {
    show(
      { loadJob: sequence([okView(runningJob, [run(3)])]).load },
      '/jobs/3?run=4',
    );
    await flush();
    expect(screen.getByRole('status', { name: 'Address' }).textContent).toBe(
      '/jobs/3',
    );
  });

  it('follows a new run without a chosen run', async () => {
    const { load } = sequence([
      okView({ ...runningJob, state: 'queued' }, [failedRun]),
      okView(runningJob, [failedRun, run(3, { attempt: 2 })]),
    ]);
    show({ loadJob: load });
    await flush();
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe(
      'Run 2',
    );
    await flush(5000);
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe(
      'Run 2',
    );
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });
});
