import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { DEFAULT_PERIOD, isPeriod } from '../overview/types.ts';
import {
  SESSION_STATES,
  type SessionListResponse,
  type SessionState,
  type SessionSummary,
  type StateCounts,
  isSessionState,
} from '../sessions/types.ts';
import type { GroupStripItem } from './components/GroupStrip.tsx';
import { SESSION_STATE_BADGES } from './components/SessionStateBadge.tsx';
import { formatCount } from './format.ts';
import type { GroupFoldsConfig } from './group-folds.ts';
import { projectOf } from './project-param.ts';
import type { LoadSessions, SessionFilters } from './sessions-api.ts';

const RETRY_SECONDS = 10;

export const SESSION_GROUP_FOLDS: GroupFoldsConfig<SessionState> = {
  page: 'sessions',
  groups: SESSION_STATES,
  folded: ['inactive'],
};

export function sessionCountText(count: number): string {
  return `${formatCount(count)} ${count === 1 ? 'session' : 'sessions'}`;
}

export function stateItems(
  counts: StateCounts | undefined,
): GroupStripItem<SessionState>[] {
  return SESSION_STATES.map((state) => ({
    group: state,
    label: SESSION_STATE_BADGES[state].text,
    marker: { color: SESSION_STATE_BADGES[state].dot },
    ...(counts === undefined ? {} : { count: counts[state] }),
  }));
}

export interface SessionGroup {
  state: SessionState;
  rows: SessionSummary[];
}

export function sessionGroups(sessions: SessionSummary[]): SessionGroup[] {
  return SESSION_STATES.map((state) => ({
    state,
    rows: sessions.filter((row) => row.state === state),
  })).filter(({ rows }) => rows.length > 0);
}

export function sessionStateOf(
  params: URLSearchParams,
): SessionState | undefined {
  const state = params.get('state');
  return isSessionState(state) ? state : undefined;
}

export function useFilters(): [SessionFilters, (next: SessionFilters) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const period = searchParams.get('period');
  const filters: SessionFilters = {
    period: isPeriod(period) ? period : DEFAULT_PERIOD,
    project: projectOf(searchParams),
    state: sessionStateOf(searchParams),
  };
  const update = (next: SessionFilters): void => {
    const params = new URLSearchParams({ period: next.period });
    if (next.project !== undefined) params.set('project', next.project);
    if (next.state !== undefined) params.set('state', next.state);
    setSearchParams(params);
  };
  return [filters, update];
}

export interface SessionListView {
  response: SessionListResponse | undefined;
  counts: StateCounts | undefined;
  reloading: boolean;
}

export function useSessionList(
  loadSessions: LoadSessions,
  { period, project, state }: SessionFilters,
  limit: number,
): SessionListView {
  const choice = JSON.stringify({ period, project, state });
  const key = JSON.stringify({ period, project, state, limit });
  const [loaded, setLoaded] = useState<{
    key: string;
    response: SessionListResponse;
  }>();
  const [last, setLast] = useState<{
    choice: string;
    response: SessionListResponse;
  }>();
  const [counts, setCounts] = useState<StateCounts>();

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const current: SessionFilters = { period, project, state };
    const currentChoice = JSON.stringify(current);
    const currentKey = JSON.stringify({ ...current, limit });
    async function refresh(): Promise<void> {
      const next = await loadSessions(current, limit);
      if (!active) return;
      if (next !== undefined) {
        setLoaded({ key: currentKey, response: next });
        setLast({ choice: currentChoice, response: next });
        if (next.status === 'ok') {
          setCounts(next.list.counts);
        }
      }
      timer = setTimeout(
        () => void refresh(),
        (next?.refreshSeconds ?? RETRY_SECONDS) * 1000,
      );
    }
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadSessions, period, project, state, limit]);

  const fresh = loaded?.key === key;
  return {
    response: fresh ? loaded.response : last?.response,
    counts,
    reloading: !fresh && last !== undefined && last.choice !== choice,
  };
}
