import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { DEFAULT_PERIOD, isPeriod } from '../overview/types.ts';
import {
  SESSION_STATES,
  type SessionList,
  type SessionListResponse,
  type SessionState,
  type SessionSummary,
  type StateCounts,
  isSessionState,
} from '../sessions/types.ts';
import type { GroupStripItem } from './components/GroupStrip.tsx';
import {
  type ShownColumn,
  shownColumns,
} from './components/grouped-columns.ts';
import { SESSION_STATE_BADGES } from './components/SessionStateBadge.tsx';
import { type IsWashed, useGroupedWash } from './components/row-wash.ts';
import { noteAnswer, useTableRise } from './components/table-rise.ts';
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
  previous?: SessionListResponse | undefined;
}

export const SESSION_TABLE_MIN_WIDTH = '900px';

export function sessionColumns(
  showAgent: boolean,
  showProject: boolean,
): ShownColumn[] {
  return shownColumns([
    { label: 'Title', width: 36 },
    { label: 'Agent', width: 13, shown: showAgent },
    { label: 'Project', width: 9, shown: showProject },
    { label: 'Work item', width: 8 },
    { label: 'Last activity', width: 11 },
    { label: 'Duration', width: 10 },
    { label: 'Tokens', width: 13, numeric: true },
  ]);
}

export function okList(
  response: SessionListResponse | undefined,
): SessionList | undefined {
  return response?.status === 'ok' ? response.list : undefined;
}

export function useSessionWash(
  list: SessionList,
  previous: SessionList | undefined,
  isOpen: (state: SessionState) => boolean,
): IsWashed {
  const asGroups = (sessions: SessionSummary[]) =>
    sessionGroups(sessions).map(({ state, rows }) => ({ group: state, rows }));
  const known = new Set(previous?.sessions.map(({ id }) => id));
  const cutInactive =
    previous !== undefined &&
    previous.counts.inactive >
      previous.sessions.filter((row) => row.state === 'inactive').length;
  const slidIn = (row: SessionSummary): boolean =>
    cutInactive && row.state === 'inactive' && !known.has(row.id);
  return useGroupedWash(
    asGroups(list.sessions.filter((row) => !slidIn(row))).filter(({ group }) =>
      isOpen(group),
    ),
    previous === undefined ? undefined : asGroups(previous.sessions),
    (row) => row.id,
    list,
  );
}

interface LoadedList {
  key: string;
  response: SessionListResponse;
  previous: SessionListResponse | undefined;
}

function loadedAfter(
  key: string,
  response: SessionListResponse,
  gap: boolean,
): (before: LoadedList | undefined) => LoadedList {
  return (before) => ({
    key,
    response,
    previous: before?.key === key && !gap ? before.response : undefined,
  });
}

export function useSessionList(
  loadSessions: LoadSessions,
  { period, project, state }: SessionFilters,
  limit: number,
): SessionListView {
  const choice = JSON.stringify({ period, project, state });
  const key = JSON.stringify({ period, project, state, limit });
  const rise = useTableRise();
  const [loaded, setLoaded] = useState<LoadedList>();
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
    let gap = true;
    async function refresh(): Promise<void> {
      const next = await loadSessions(current, limit);
      if (!active) return;
      if (next === undefined) gap = true;
      else {
        noteAnswer(rise, next);
        setLoaded(loadedAfter(currentKey, next, gap));
        gap = false;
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
    previous: fresh ? loaded.previous : undefined,
    counts,
    reloading: !fresh && last !== undefined && last.choice !== choice,
  };
}
