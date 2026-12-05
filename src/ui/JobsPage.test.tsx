// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobsView, LoadJobs } from './jobs-api.ts';
import {
  JOBS_NOW,
  countsOf,
  finishedJob,
  queuedJob,
  runningJob,
} from './jobs-fixtures.ts';
import { JobsPage } from './JobsPage.tsx';

function sequence(views: (JobsView | undefined)[]): {
  load: LoadJobs;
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

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function show(load: LoadJobs): void {
  render(
    <MemoryRouter initialEntries={['/jobs']}>
      <JobsPage loadJobs={load} now={JOBS_NOW} />
    </MemoryRouter>,
  );
}

describe('JobsPage refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('reloads every 5 seconds while a job is queued', async () => {
    const { load, calls } = sequence([countsOf([queuedJob])]);
    show(load);
    await flush();
    expect(calls()).toBe(1);
    await flush(4900);
    expect(calls()).toBe(1);
    await flush(100);
    expect(calls()).toBe(2);
  });

  it('reloads every 5 seconds while a job is running, whatever the state', async () => {
    const view = { ...countsOf([runningJob]), jobs: [] };
    const { load, calls } = sequence([view]);
    show(load);
    await flush(5000);
    expect(calls()).toBe(2);
  });

  it('reloads every refreshSeconds when nothing is queued or running', async () => {
    const idle = { ...countsOf([finishedJob]), refreshSeconds: 30 };
    const { load, calls } = sequence([idle]);
    show(load);
    await flush(5000);
    expect(calls()).toBe(1);
    await flush(25_000);
    expect(calls()).toBe(2);
  });

  it('keeps the last rows when a reload fails or the database stops answering', async () => {
    const { load } = sequence([
      countsOf([queuedJob]),
      undefined,
      { status: 'unreachable', refreshSeconds: 10 },
    ]);
    show(load);
    await flush();
    expect(
      screen.getByRole('link', { name: 'Build Export the board as CSV (#41)' }),
    ).toBeTruthy();
    await flush(5000);
    expect(
      screen.getByRole('link', { name: 'Build Export the board as CSV (#41)' }),
    ).toBeTruthy();
    await flush(10_000);
    await flush(10_000);
    expect(
      screen.getByRole('link', { name: 'Build Export the board as CSV (#41)' }),
    ).toBeTruthy();
    expect(screen.queryByText(/Database unreachable/)).toBeNull();
  });

  it('says the database is unreachable when another state loads while it is down', async () => {
    const { load } = sequence([
      countsOf([queuedJob]),
      { status: 'unreachable', refreshSeconds: 10 },
    ]);
    show(load);
    await flush();
    expect(
      screen.getByRole('link', { name: 'Build Export the board as CSV (#41)' }),
    ).toBeTruthy();
    await act(async () => {
      within(screen.getByRole('group', { name: 'States' }))
        .getByRole('button', { name: /^Ended/ })
        .click();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText(/Database unreachable/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Export the board/ })).toBeNull();
  });

  it('says the database is unreachable before any row was shown', async () => {
    const { load } = sequence([{ status: 'unreachable', refreshSeconds: 10 }]);
    show(load);
    await flush();
    expect(screen.getByText(/Database unreachable/)).toBeTruthy();
  });
});
