// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { SessionListResponse } from '../sessions/types.ts';
import { listResponse, sessionList, someSessions } from './session-fixtures.ts';
import { useSessionList } from './session-list.ts';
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
