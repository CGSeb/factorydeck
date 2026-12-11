// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runningFor } from './layout-outlet.ts';
import {
  type LoadSidebar,
  type SidebarCounts,
  type SidebarState,
  useSidebarCounts,
} from './sidebar-api.ts';

function countsOf({ runningJobs: _jobs, ...counts }: SidebarState) {
  return counts;
}

describe('useSidebarCounts', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function setUp(first: string | undefined) {
    const answers = new Map<
      string,
      ((counts: SidebarCounts | undefined) => void)[]
    >();
    const load: LoadSidebar = (project) =>
      new Promise((resolve) => {
        const key = project ?? '';
        answers.set(key, [...(answers.get(key) ?? []), resolve]);
      });
    const hook = renderHook(
      ({
        project,
        version,
      }: {
        project: string | undefined;
        version: number;
      }) => useSidebarCounts(load, project, 10, version),
      { initialProps: { project: first, version: 0 } },
    );
    async function answer(
      project: string | undefined,
      counts: SidebarCounts | undefined,
    ): Promise<void> {
      await act(async () => {
        answers.get(project ?? '')?.shift()?.(counts);
        await Promise.resolve();
      });
    }
    return { hook, answer, answers };
  }

  it('shows nothing before the first counts, nor when the database does not answer at first', async () => {
    const { hook, answer } = setUp(undefined);
    expect(countsOf(hook.result.current)).toEqual({});
    await answer(undefined, undefined);
    expect(countsOf(hook.result.current)).toEqual({});
  });

  it('keeps the last counts while another project loads', async () => {
    const { hook, answer } = setUp(undefined);
    await answer(undefined, { ready: { feature: 5, bug: 1 }, running: 4 });
    hook.rerender({ project: '/work/app', version: 0 });
    expect(countsOf(hook.result.current)).toEqual({
      ready: { feature: 5, bug: 1 },
      running: 4,
    });
    await answer('/work/app', { ready: { feature: 0, bug: 1 }, running: 4 });
    expect(countsOf(hook.result.current)).toEqual({
      ready: { feature: 0, bug: 1 },
      running: 4,
    });
  });

  it('ignores the answer of a project left before it arrived', async () => {
    const { hook, answer } = setUp('/work/app');
    hook.rerender({ project: '/work/lib', version: 0 });
    await answer('/work/lib', { ready: { feature: 2, bug: 0 }, running: 4 });
    await answer('/work/app', { ready: { feature: 9, bug: 9 }, running: 4 });
    expect(countsOf(hook.result.current)).toEqual({
      ready: { feature: 2, bug: 0 },
      running: 4,
    });
  });

  it('names the project its running jobs were counted for', async () => {
    vi.useFakeTimers();
    const { hook, answer } = setUp(undefined);
    expect(hook.result.current.runningJobs).toBeUndefined();
    await answer(undefined, { ready: { feature: 5, bug: 1 }, running: 4 });
    expect(hook.result.current.runningJobs).toEqual({
      project: undefined,
      running: 4,
    });
    hook.rerender({ project: '/work/app', version: 0 });
    expect(runningFor(hook.result.current.runningJobs, '/work/app')).toBe(
      undefined,
    );
    await answer('/work/app', { ready: { feature: 1, bug: 0 } });
    expect(runningFor(hook.result.current.runningJobs, '/work/app')).toBe(
      undefined,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await answer('/work/app', { running: 0 });
    expect(runningFor(hook.result.current.runningJobs, '/work/app')).toBe(0);
    expect(runningFor(hook.result.current.runningJobs, undefined)).toBe(
      undefined,
    );
  });

  it('keeps the last running jobs of a project while the database does not answer', async () => {
    vi.useFakeTimers();
    const { hook, answer } = setUp('/work/app');
    await answer('/work/app', { running: 2 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await answer('/work/app', undefined);
    expect(runningFor(hook.result.current.runningJobs, '/work/app')).toBe(2);
  });

  it('keeps the last counts while the database does not answer', async () => {
    vi.useFakeTimers();
    const { hook, answer } = setUp(undefined);
    await answer(undefined, { ready: { feature: 3, bug: 2 }, running: 4 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await answer(undefined, undefined);
    expect(countsOf(hook.result.current)).toEqual({
      ready: { feature: 3, bug: 2 },
      running: 4,
    });
  });

  it('refreshes on its own and after a collection', async () => {
    vi.useFakeTimers();
    const { hook, answer, answers } = setUp(undefined);
    await answer(undefined, { ready: { feature: 3, bug: 2 }, running: 4 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await answer(undefined, { ready: { feature: 2, bug: 2 }, running: 4 });
    expect(countsOf(hook.result.current)).toEqual({
      ready: { feature: 2, bug: 2 },
      running: 4,
    });
    hook.rerender({ project: undefined, version: 1 });
    expect(answers.get('')).toHaveLength(1);
    await answer(undefined, { ready: { feature: 1, bug: 0 }, running: 4 });
    expect(countsOf(hook.result.current)).toEqual({
      ready: { feature: 1, bug: 0 },
      running: 4,
    });
  });
});
