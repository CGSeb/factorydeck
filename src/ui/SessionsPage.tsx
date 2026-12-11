import { type ReactElement, useState } from 'react';
import {
  SESSION_PAGE_SIZE,
  type SessionList,
  type SessionListResponse,
  type SessionState,
  type StateCounts,
} from '../sessions/types.ts';
import { DataTable, GroupRows, NUMERIC_CELL } from './components/DataTable.tsx';
import { GroupStrip } from './components/GroupStrip.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { Panel } from './components/Panel.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { SESSION_STATE_BADGES } from './components/SessionStateBadge.tsx';
import { ShowMore } from './components/ShowMore.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { projectColors } from './design/palette.ts';
import { type GroupFoldView, useGroupFolds } from './group-folds.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  SESSION_GROUP_FOLDS,
  type SessionGroup,
  sessionCountText,
  sessionGroups,
  stateItems,
  useFilters,
  okList,
  sessionColumns,
  useSessionWash,
  useSessionList,
} from './session-list.ts';
import { canShowMore, nextLimit } from './session-paging.ts';
import {
  SessionListSkeleton,
  SessionsSummarySkeleton,
} from './SessionsSkeleton.tsx';
import { type RowContext, SessionRow } from './SessionRow.tsx';
import { ThreadLegend } from './ThreadTokens.tsx';
import { showsThreadBar } from './thread-tokens.ts';
import type { LoadSessions, SessionFilters } from './sessions-api.ts';
import './sessions.css';

export interface SessionsPageProps {
  loadSessions: LoadSessions;
}

interface TableProps {
  list: SessionList;
  previous: SessionList | undefined;
  foldOf: (state: SessionState) => GroupFoldView;
  onMore: () => void;
}

function SessionGroupBody({
  group: { state, rows },
  total,
  columns,
  fold,
  onMore,
  ...context
}: RowContext & {
  group: SessionGroup;
  total: number;
  columns: number;
  fold: GroupFoldView;
  onMore: () => void;
}): ReactElement {
  return (
    <GroupRows
      name={SESSION_STATE_BADGES[state].text}
      count={total}
      colSpan={columns}
      marker={{ color: SESSION_STATE_BADGES[state].dot }}
      fold={fold}
    >
      {rows.map((row) => (
        <SessionRow key={row.id} row={row} {...context} />
      ))}
      {state === 'inactive' && canShowMore(rows.length, total) && (
        <tr>
          <td colSpan={columns}>
            <ShowMore shown={rows.length} total={total} onShowMore={onMore} />
          </td>
        </tr>
      )}
    </GroupRows>
  );
}

function SessionsTable({
  list,
  previous,
  foldOf,
  onMore,
  ...context
}: Omit<RowContext, 'isWashed'> & TableProps): ReactElement {
  const columns = sessionColumns(
    context.showAgent,
    context.filters.project === undefined,
  );
  const isWashed = useSessionWash(
    list,
    previous,
    (state) => foldOf(state).expanded,
  );
  return (
    <DataTable label="Sessions">
      <table className="fd-session-list-table">
        <thead>
          <tr>
            <th scope="col">Title</th>
            {context.showAgent && <th scope="col">Agent</th>}
            {context.filters.project === undefined && (
              <th scope="col">Project</th>
            )}
            <th scope="col">Work item</th>
            <th scope="col" className={NUMERIC_CELL}>
              Last activity
            </th>
            <th scope="col" className={NUMERIC_CELL}>
              Duration
            </th>
            <th scope="col" className={NUMERIC_CELL}>
              Tokens
            </th>
          </tr>
        </thead>
        {sessionGroups(list.sessions).map((group) => (
          <SessionGroupBody
            key={group.state}
            group={group}
            total={list.counts[group.state]}
            columns={columns}
            fold={foldOf(group.state)}
            onMore={onMore}
            isWashed={isWashed}
            {...context}
          />
        ))}
      </table>
    </DataTable>
  );
}

function SessionRows({
  list,
  filters,
  ...table
}: Omit<TableProps, 'list'> & {
  list: SessionList;
  filters: SessionFilters;
}): ReactElement {
  if (list.sessions.length === 0) {
    return <StatusLine>No sessions match these filters.</StatusLine>;
  }
  const withBars = list.sessions.some(
    (row) =>
      table.foldOf(row.state).expanded && showsThreadBar(row.threadTokens),
  );
  return (
    <Panel>
      <SessionsTable
        list={list}
        filters={filters}
        colors={projectColors(list.projects.map((row) => row.project))}
        now={new Date()}
        showAgent={list.agents.length > 1}
        {...table}
      />
      {withBars && <ThreadLegend />}
    </Panel>
  );
}

function SessionsHeader({
  response,
  counts,
  reloading,
  filters,
  setFilters,
}: {
  response: SessionListResponse | undefined;
  counts: StateCounts | undefined;
  reloading: boolean;
  filters: SessionFilters;
  setFilters: (next: SessionFilters) => void;
}): ReactElement {
  const list = okList(response);
  return (
    <PageHeader
      title="Sessions"
      summary={
        response === undefined ? (
          <SessionsSummarySkeleton />
        ) : list === undefined ? undefined : (
          sessionCountText(list.total)
        )
      }
      pending={response === undefined}
      reloading={reloading}
      slot={
        <PeriodPills
          value={filters.period}
          onChange={(period) => setFilters({ ...filters, period })}
        />
      }
      controls={
        <GroupStrip
          label="States"
          items={stateItems(counts)}
          value={filters.state ?? null}
          onChange={(state) =>
            setFilters({ ...filters, state: state ?? undefined })
          }
        />
      }
    />
  );
}

export function SessionsPage({
  loadSessions,
}: SessionsPageProps): ReactElement {
  const [filters, setFilters] = useFilters();
  const filterKey = JSON.stringify(filters);
  const [shown, setShown] = useState({ filterKey, limit: SESSION_PAGE_SIZE });
  if (shown.filterKey !== filterKey) {
    setShown({ filterKey, limit: SESSION_PAGE_SIZE });
  }
  const limit = shown.filterKey === filterKey ? shown.limit : SESSION_PAGE_SIZE;
  const { response, counts, reloading, previous } = useSessionList(
    loadSessions,
    filters,
    limit,
  );
  const list = okList(response);
  const foldOf = useGroupFolds(SESSION_GROUP_FOLDS, filters.state ?? null);

  return (
    <div
      className={
        response === undefined
          ? 'fd-sessions fd-sessions-pending'
          : 'fd-sessions'
      }
    >
      <SessionsHeader
        response={response}
        counts={counts}
        reloading={reloading}
        filters={filters}
        setFilters={setFilters}
      />
      {response === undefined ? (
        <SessionListSkeleton />
      ) : (
        <ReloadVeil reloading={reloading} stack>
          {response.status === 'unreachable' && (
            <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
          )}
          {list !== undefined && (
            <SessionRows
              list={list}
              previous={okList(previous)}
              filters={filters}
              foldOf={foldOf}
              onMore={() => setShown({ filterKey, limit: nextLimit(limit) })}
            />
          )}
        </ReloadVeil>
      )}
    </div>
  );
}
