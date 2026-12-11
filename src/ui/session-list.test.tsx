// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SessionList,
  SessionListResponse,
  SessionSummary,
} from '../sessions/types.ts';
import { WASH_MS } from './components/row-wash.ts';
import {
  inactiveSession,
  listResponse,
  manySessions,
  sessionList,
  someSessions,
  workingSession,
} from './session-fixtures.ts';
import { useSessionList, useSessionWash } from './session-list.ts';
import type { LoadSessions, SessionFilters } from './sessions-api.ts';

interface Props {
  filters: SessionFilters;
  limit: number;
}

const WEEK: SessionFilters = {
  period: '7d',
  project: undefined,
  state: undefined,
};

function setUp(first: Props) {
  const answers = new Map<string, (answer: boolean) => void>();
  const load: LoadSessions = (filters, limit) =>
    new Promise<SessionListResponse | undefined>((done) => {
      answers.set(JSON.stringify({ ...filters, limit }), (answer) => {
        done(
          answer
            ? listResponse(sessionList(someSessions, filters, limit))
            : undefined,
        );
      });
    });
  const hook = renderHook(
    ({ filters, limit }: Props) => useSessionList(load, filters, limit),
    { initialProps: first },
  );
  async function settle(
    { filters, limit }: Props,
    answer = true,
  ): Promise<void> {
    await act(async () => {
      answers.get(JSON.stringify({ ...filters, limit }))?.(answer);
      await Promise.resolve();
    });
  }
  return { hook, settle };
}

describe('useSessionList', () => {
  afterEach(cleanup);

  it('keeps reloading while a new period fails to load', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    expect(hook.result.current.reloading).toBe(false);
    await settle(first);
    const month = { filters: { ...WEEK, period: '30d' as const }, limit: 10 };
    hook.rerender(month);
    expect(hook.result.current.reloading).toBe(true);
    await settle(month, false);
    expect(hook.result.current.reloading).toBe(true);
  });

  it('does not count showing more sessions as a reload', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    await settle(first);
    hook.rerender({ filters: WEEK, limit: 20 });
    expect(hook.result.current.response).toBeDefined();
    expect(hook.result.current.reloading).toBe(false);
  });

  it('counts a state filter as a reload', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    await settle(first);
    const working = {
      filters: { ...WEEK, state: 'working' as const },
      limit: 10,
    };
    hook.rerender(working);
    expect(hook.result.current.reloading).toBe(true);
    await settle(working);
    expect(hook.result.current.reloading).toBe(false);
  });
});

describe('useSessionList previous data', () => {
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

  it('gives an automatic refresh of the same key the list it replaces', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    await settle(first);
    expect(hook.result.current.previous).toBeUndefined();
    const before = hook.result.current.response;
    await refreshAfter(3600);
    await settle(first);
    expect(hook.result.current.response).not.toBe(before);
    expect(hook.result.current.previous).toBe(before);
  });

  it('gives no previous list to the first answer after a failed load', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    await settle(first);
    await refreshAfter(3600);
    await settle(first, false);
    await refreshAfter(10);
    await settle(first);
    expect(hook.result.current.previous).toBeUndefined();
    await refreshAfter(3600);
    await settle(first);
    expect(hook.result.current.previous).toBeDefined();
  });

  it('gives no previous list after a change of period and back before the other period loads', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    await settle(first);
    const before = hook.result.current.response;
    hook.rerender({ filters: { ...WEEK, period: '30d' as const }, limit: 10 });
    hook.rerender(first);
    await settle(first);
    expect(hook.result.current.response).not.toBe(before);
    expect(hook.result.current.previous).toBeUndefined();
  });

  it('gives no previous list after the state filter or Show more changes the key', async () => {
    const first = { filters: WEEK, limit: 10 };
    const { hook, settle } = setUp(first);
    await settle(first);
    const more = { filters: WEEK, limit: 20 };
    hook.rerender(more);
    expect(hook.result.current.previous).toBeUndefined();
    await settle(more);
    expect(hook.result.current.previous).toBeUndefined();
    const working = {
      filters: { ...WEEK, state: 'working' as const },
      limit: 20,
    };
    hook.rerender(working);
    await settle(working);
    expect(hook.result.current.previous).toBeUndefined();
  });
});

describe('useSessionWash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  interface WashProps {
    list: SessionList;
    previous: SessionList | undefined;
  }

  function listOf(sessions: SessionSummary[], limit = 50): SessionList {
    return sessionList(sessions, WEEK, limit);
  }

  function washOf(first: SessionList) {
    const initialProps: WashProps = { list: first, previous: undefined };
    return renderHook(
      ({ list, previous }: WashProps) =>
        useSessionWash(list, previous, (state) => state !== 'waiting'),
      { initialProps },
    );
  }

  const fresh: SessionSummary = {
    ...workingSession,
    id: 'f0000000-0000-4000-8000-00000000000f',
  };

  it('washes a new session and a session that changed state, for 1.6 s', () => {
    const before = listOf(someSessions);
    const hook = washOf(before);
    const moved = { ...inactiveSession, state: 'working' as const };
    hook.rerender({
      list: listOf([workingSession, fresh, moved]),
      previous: before,
    });
    expect(hook.result.current(fresh.id, 'working')).toBe(true);
    expect(hook.result.current(moved.id, 'working')).toBe(true);
    expect(hook.result.current(workingSession.id, 'working')).toBe(false);
    act(() => {
      vi.advanceTimersByTime(WASH_MS);
    });
    expect(hook.result.current(fresh.id, 'working')).toBe(false);
  });

  it('washes nothing without a previous list or in a folded group', () => {
    const hook = washOf(listOf(someSessions));
    const waiting = { ...fresh, state: 'waiting' as const };
    hook.rerender({
      list: listOf([...someSessions, fresh]),
      previous: undefined,
    });
    expect(hook.result.current(fresh.id, 'working')).toBe(false);
    const before = listOf(someSessions);
    hook.rerender({
      list: listOf([...someSessions, waiting]),
      previous: before,
    });
    expect(hook.result.current(waiting.id, 'waiting')).toBe(false);
  });

  it('does not wash an inactive session that only slides into the limit', () => {
    const before = listOf(manySessions, 50);
    const hook = washOf(before);
    const [, , , firstInactive] = manySessions;
    const back = manySessions.map((row) =>
      row === firstInactive ? { ...row, state: 'working' as const } : row,
    );
    const after = listOf(back, 50);
    const slid = after.sessions.find(
      (row) =>
        row.state === 'inactive' &&
        !before.sessions.some(({ id }) => id === row.id),
    );
    expect(slid).toBeDefined();
    hook.rerender({ list: after, previous: before });
    expect(hook.result.current(slid?.id ?? '', 'inactive')).toBe(false);
    expect(hook.result.current(firstInactive?.id ?? '', 'working')).toBe(true);
  });
});
