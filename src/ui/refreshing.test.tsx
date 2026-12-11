// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type TableRise, TableRiseContext } from './components/table-rise.ts';
import { useRefreshing, useRefreshingState } from './skills-api.ts';

interface Response {
  refreshSeconds: number;
  value: string;
}

function deferred(): {
  promise: Promise<Response>;
  resolve: (value: string) => void;
} {
  let resolve: (value: string) => void = () => undefined;
  const promise = new Promise<Response>((done) => {
    resolve = (value) => done({ refreshSeconds: 3600, value });
  });
  return { promise, resolve };
}

function setUp(first: { key: string; scope: string }) {
  const loads = new Map<string, ReturnType<typeof deferred>>();
  const hook = renderHook(
    ({ key, scope }: { key: string; scope: string }) =>
      useRefreshing(
        key,
        () => {
          const load = deferred();
          loads.set(key, load);
          return load.promise;
        },
        scope,
      ),
    { initialProps: first },
  );
  async function settle(key: string, value: string): Promise<void> {
    await act(async () => {
      loads.get(key)?.resolve(value);
      await Promise.resolve();
    });
  }
  return { hook, settle };
}

describe('useRefreshing', () => {
  afterEach(cleanup);

  it('keeps the last data on screen while a new period loads in the same scope', async () => {
    const { hook, settle } = setUp({ key: '7d', scope: 'sessions' });
    await settle('7d', 'last week');
    hook.rerender({ key: '30d', scope: 'sessions' });
    expect(hook.result.current?.value).toBe('last week');
    await settle('30d', 'last month');
    expect(hook.result.current?.value).toBe('last month');
  });

  it('never shows the data of another scope', async () => {
    const { hook, settle } = setUp({ key: 'issue 1', scope: 'issue 1' });
    await settle('issue 1', 'first issue');
    hook.rerender({ key: 'issue 2', scope: 'issue 2' });
    expect(hook.result.current).toBeUndefined();
  });
});

interface StateProps {
  choice: string;
  counter?: number;
  scope?: string;
}

function setUpState(first: StateProps) {
  const loads = new Map<string, (value: string | undefined) => void>();
  const hook = renderHook(
    ({ choice, counter, scope = 'list' }: StateProps) =>
      useRefreshingState(
        choice,
        () =>
          new Promise<Response | undefined>((done) => {
            loads.set(`${choice}#${String(counter)}`, (value) => {
              done(
                value === undefined
                  ? undefined
                  : { refreshSeconds: 3600, value },
              );
            });
          }),
        scope,
        { counter },
      ),
    { initialProps: first },
  );
  async function settle(
    choice: string,
    value: string | undefined,
    counter?: number,
  ): Promise<void> {
    await act(async () => {
      loads.get(`${choice}#${String(counter)}`)?.(value);
      await Promise.resolve();
    });
  }
  return { hook, settle };
}

describe('useRefreshingState', () => {
  afterEach(cleanup);

  it('is not reloading on the first load', () => {
    const { hook } = setUpState({ choice: '7d' });
    expect(hook.result.current).toEqual({
      response: undefined,
      reloading: false,
    });
  });

  it('reloads while the data on screen was loaded under another choice', async () => {
    const { hook, settle } = setUpState({ choice: '7d' });
    await settle('7d', 'last week');
    expect(hook.result.current.reloading).toBe(false);
    hook.rerender({ choice: '30d' });
    expect(hook.result.current).toEqual({
      response: { refreshSeconds: 3600, value: 'last week' },
      reloading: true,
    });
    await settle('30d', 'last month');
    expect(hook.result.current.reloading).toBe(false);
    expect(hook.result.current.response?.value).toBe('last month');
  });

  it('does not count a change of the reload counter alone', async () => {
    const { hook, settle } = setUpState({ choice: '7d', counter: 0 });
    await settle('7d', 'last week', 0);
    hook.rerender({ choice: '7d', counter: 1 });
    expect(hook.result.current.response?.value).toBe('last week');
    expect(hook.result.current.reloading).toBe(false);
  });

  it('counts a choice change made with the counter', async () => {
    const { hook, settle } = setUpState({ choice: '7d', counter: 0 });
    await settle('7d', 'last week', 0);
    hook.rerender({ choice: '30d', counter: 1 });
    expect(hook.result.current.reloading).toBe(true);
  });

  it('keeps reloading while the new choice fails to load', async () => {
    const { hook, settle } = setUpState({ choice: '7d' });
    await settle('7d', 'last week');
    hook.rerender({ choice: '30d' });
    await settle('30d', undefined);
    expect(hook.result.current.reloading).toBe(true);
  });

  it('keeps one reload through a second change', async () => {
    const { hook, settle } = setUpState({ choice: '7d' });
    await settle('7d', 'last week');
    hook.rerender({ choice: '30d' });
    hook.rerender({ choice: 'all' });
    await settle('30d', 'last month');
    expect(hook.result.current.reloading).toBe(true);
    expect(hook.result.current.response?.value).toBe('last week');
    await settle('all', 'all time');
    expect(hook.result.current).toEqual({
      response: { refreshSeconds: 3600, value: 'all time' },
      reloading: false,
    });
  });

  it('is not reloading when another scope hides the data', async () => {
    const { hook, settle } = setUpState({ choice: 'issue 1', scope: '1' });
    await settle('issue 1', 'first issue');
    hook.rerender({ choice: 'issue 2', scope: '2' });
    expect(hook.result.current).toEqual({
      response: undefined,
      reloading: false,
    });
  });
});

describe('useRefreshingState previous data', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  async function refreshAfter(seconds: number): Promise<void> {
    await act(async () => {
      vi.advanceTimersByTime(seconds * 1000);
      await Promise.resolve();
    });
  }

  it('gives an automatic refresh of the same key the data it replaces', async () => {
    const { hook, settle } = setUpState({ choice: '7d', counter: 0 });
    await settle('7d', 'first', 0);
    expect(hook.result.current.previous).toBeUndefined();
    await refreshAfter(3600);
    await settle('7d', 'second', 0);
    expect(hook.result.current.response?.value).toBe('second');
    expect(hook.result.current.previous?.value).toBe('first');
  });

  it('gives no previous data to the first answer of another choice', async () => {
    const { hook, settle } = setUpState({ choice: '7d' });
    await settle('7d', 'last week');
    hook.rerender({ choice: '30d' });
    expect(hook.result.current.previous).toBeUndefined();
    await settle('30d', 'last month');
    expect(hook.result.current.previous).toBeUndefined();
  });

  it('gives no previous data to the reload that follows an action', async () => {
    const { hook, settle } = setUpState({ choice: '7d', counter: 0 });
    await settle('7d', 'before', 0);
    hook.rerender({ choice: '7d', counter: 1 });
    await settle('7d', 'after', 1);
    expect(hook.result.current.response?.value).toBe('after');
    expect(hook.result.current.previous).toBeUndefined();
  });

  it('gives no previous data after a change of choice and back before the other choice loads', async () => {
    const { hook, settle } = setUpState({ choice: '7d' });
    await settle('7d', 'before');
    hook.rerender({ choice: '30d' });
    hook.rerender({ choice: '7d' });
    await settle('7d', 'again');
    expect(hook.result.current.response?.value).toBe('again');
    expect(hook.result.current.previous).toBeUndefined();
  });

  it('gives no previous data to the first answer after a failed load', async () => {
    const { hook, settle } = setUpState({ choice: '7d' });
    await settle('7d', 'before');
    await refreshAfter(3600);
    await settle('7d', undefined);
    await refreshAfter(10);
    await settle('7d', 'after');
    expect(hook.result.current.response?.value).toBe('after');
    expect(hook.result.current.previous).toBeUndefined();
  });
});

describe('useRefreshingState and the first paint of tables', () => {
  afterEach(cleanup);

  function renderWith(rise: TableRise, status: string) {
    let answer: (value: {
      refreshSeconds: number;
      status: string;
    }) => void = () => undefined;
    const hook = renderHook(
      () =>
        useRefreshingState(
          'all',
          () =>
            new Promise<{ refreshSeconds: number; status: string }>((done) => {
              answer = done;
            }),
          'list',
        ),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <TableRiseContext value={rise}>{children}</TableRiseContext>
        ),
      },
    );
    return {
      hook,
      settle: async () => {
        await act(async () => {
          answer({ refreshSeconds: 3600, status });
          await Promise.resolve();
        });
      },
    };
  }

  it('quiets the rise of the page once the database was unreachable', async () => {
    const rise = { quiet: false };
    const { settle } = renderWith(rise, 'unreachable');
    await settle();
    expect(rise.quiet).toBe(true);
  });

  it('keeps the rise for an answer with data', async () => {
    const rise = { quiet: false };
    const { settle } = renderWith(rise, 'ok');
    await settle();
    expect(rise.quiet).toBe(false);
  });
});
