import { displayReference } from '../issues/reference.ts';
import { type ReactElement, useState } from 'react';
import { Link } from 'react-router';
import type { IssueKind } from '../git-host/kind.ts';
import type { WorkItemIssue } from '../git-host/types.ts';
import {
  SESSION_PAGE_SIZE,
  type SessionList,
  type SessionState,
  type SessionSummary,
} from '../sessions/types.ts';
import { AgentTag } from './components/AgentTag.tsx';
import {
  DataTable,
  GroupHeaderRow,
  NUMERIC_CELL,
} from './components/DataTable.tsx';
import { GroupStrip } from './components/GroupStrip.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { Panel } from './components/Panel.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { SESSION_STATE_BADGES } from './components/SessionStateBadge.tsx';
import { ShowMore } from './components/ShowMore.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { projectColors } from './design/palette.ts';
import { MISSING, formatAgo, formatDuration } from './format.ts';
import { type GroupFoldView, useGroupFolds } from './group-folds.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  type LinkScope,
  issueHref,
  sessionHref,
  sessionTitle,
} from './session-links.ts';
import {
  SESSION_GROUP_FOLDS,
  type SessionGroup,
  sessionCountText,
  sessionGroups,
  stateItems,
  useFilters,
  useSessionList,
} from './session-list.ts';
import { canShowMore, nextLimit } from './session-paging.ts';
import type { LoadSessions, SessionFilters } from './sessions-api.ts';
import './sessions.css';

export interface SessionsPageProps {
  loadSessions: LoadSessions;
}

export function IssueNumberLink({
  reference,
  issue,
  kind,
  project,
  scope,
}: {
  reference: string | null;
  issue: WorkItemIssue | null;
  kind: IssueKind | null;
  project: string;
  scope: Pick<LinkScope, 'period'>;
}): ReactElement {
  if (reference === null) return <>{MISSING}</>;
  return (
    <Link
      to={issueHref(reference, project, scope, kind)}
      title={issue?.status === 'found' ? issue.title : undefined}
    >
      {displayReference(reference)}
    </Link>
  );
}

interface RowContext {
  filters: SessionFilters;
  colors: Map<string, string>;
  now: Date;
  showAgent: boolean;
}

function SessionRow({
  row,
  filters,
  colors,
  now,
  showAgent,
}: RowContext & { row: SessionSummary }): ReactElement {
  const scope = { project: filters.project, period: filters.period };
  return (
    <tr>
      <th scope="row">
        <Link to={sessionHref(row.id, scope)}>{sessionTitle(row)}</Link>
      </th>
      {showAgent && (
        <td>
          <AgentTag agent={row.agent} />
        </td>
      )}
      {filters.project === undefined && (
        <td>
          <ProjectTag
            project={row.project}
            name={row.projectName}
            color={colors.get(row.project) ?? 'var(--fd-muted)'}
          />
        </td>
      )}
      <td>
        <IssueNumberLink
          reference={row.workItemReference}
          issue={row.issue}
          kind={row.kind}
          project={row.project}
          scope={scope}
        />
      </td>
      <td className={NUMERIC_CELL}>{formatAgo(row.lastAt, now)}</td>
      <td className={NUMERIC_CELL}>
        {formatDuration(row.firstAt, row.lastAt)}
      </td>
      <td className={NUMERIC_CELL}>
        <TokenAmount counts={row.tokenCounts} costUsd={row.costUsd} />
      </td>
    </tr>
  );
}

interface TableProps {
  list: SessionList;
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
    <tbody>
      <GroupHeaderRow
        name={SESSION_STATE_BADGES[state].text}
        count={total}
        colSpan={columns}
        marker={{ color: SESSION_STATE_BADGES[state].dot }}
        {...fold}
      />
      {fold.expanded &&
        rows.map((row) => <SessionRow key={row.id} row={row} {...context} />)}
      {fold.expanded &&
        state === 'inactive' &&
        canShowMore(rows.length, total) && (
          <tr>
            <td colSpan={columns}>
              <ShowMore shown={rows.length} total={total} onShowMore={onMore} />
            </td>
          </tr>
        )}
    </tbody>
  );
}

function SessionsTable({
  list,
  foldOf,
  onMore,
  ...context
}: RowContext & TableProps): ReactElement {
  const columns =
    5 +
    (context.showAgent ? 1 : 0) +
    (context.filters.project === undefined ? 1 : 0);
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
    </Panel>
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
  const { response, counts, reloading } = useSessionList(
    loadSessions,
    filters,
    limit,
  );
  const list = response?.status === 'ok' ? response.list : undefined;
  const foldOf = useGroupFolds(SESSION_GROUP_FOLDS, filters.state ?? null);

  return (
    <div className="fd-sessions">
      <PageHeader
        title="Sessions"
        summary={list === undefined ? undefined : sessionCountText(list.total)}
        pending={response === undefined}
        reloading={reloading}
        slot={
          <PeriodPills
            value={filters.period}
            onChange={(period) => setFilters({ ...filters, period })}
          />
        }
      />
      <GroupStrip
        label="States"
        items={stateItems(counts)}
        value={filters.state ?? null}
        onChange={(state) =>
          setFilters({ ...filters, state: state ?? undefined })
        }
      />
      {response === undefined ? (
        <StatusLine>Loading…</StatusLine>
      ) : (
        <ReloadVeil reloading={reloading} stack>
          {response.status === 'unreachable' && (
            <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
          )}
          {list !== undefined && (
            <SessionRows
              list={list}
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
