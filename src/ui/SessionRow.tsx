import type { ReactElement } from 'react';
import { Link } from 'react-router';
import type { SessionSummary } from '../sessions/types.ts';
import { AgentTag } from './components/AgentTag.tsx';
import { NUMERIC_CELL, WASH_CLASS } from './components/DataTable.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { columnClass } from './components/grouped-columns.ts';
import type { IsWashed } from './components/row-wash.ts';
import { SESSION_STATE_BADGES } from './components/SessionStateBadge.tsx';
import { formatAgo, formatDuration } from './format.ts';
import { IssueNumberLink } from './IssueNumberLink.tsx';
import { sessionHref, sessionTitle } from './session-links.ts';
import type { SessionFilters } from './sessions-api.ts';
import { ThreadTokensCell } from './ThreadTokens.tsx';
import './sessions.css';

export interface RowContext {
  filters: SessionFilters;
  colors: Map<string, string>;
  now: Date;
  showAgent: boolean;
  isWashed: IsWashed;
}

function RowProject({
  row,
  colors,
}: {
  row: SessionSummary;
  colors: Map<string, string>;
}): ReactElement {
  return (
    <span className="fd-row-project">
      <ProjectTag
        project={row.project}
        name={row.projectName}
        color={colors.get(row.project) ?? 'var(--fd-muted)'}
      />
    </span>
  );
}

export function SessionRow({
  row,
  filters,
  colors,
  now,
  showAgent,
  isWashed,
}: RowContext & { row: SessionSummary }): ReactElement {
  const scope = { project: filters.project, period: filters.period };
  return (
    <tr className={isWashed(row.id, row.state) ? WASH_CLASS : undefined}>
      <th scope="row" className={columnClass('title')}>
        <Link to={sessionHref(row.id, scope)}>
          {row.state === 'working' && (
            <span
              aria-hidden="true"
              className="fd-pulse fd-session-pulse"
              style={{ background: SESSION_STATE_BADGES.working.dot }}
            />
          )}
          {sessionTitle(row)}
        </Link>
        {filters.project === undefined && (
          <RowProject row={row} colors={colors} />
        )}
      </th>
      {showAgent && (
        <td className={columnClass('agent')}>
          <AgentTag agent={row.agent} />
        </td>
      )}
      <td className={columnClass('work')}>
        <IssueNumberLink
          reference={row.workItemReference}
          issue={row.issue}
          kind={row.kind}
          project={row.project}
          scope={scope}
        />
      </td>
      <td className={columnClass('activity')}>{formatAgo(row.lastAt, now)}</td>
      <td className={columnClass('duration')} data-label="Duration">
        {formatDuration(row.firstAt, row.lastAt)}
      </td>
      <td
        className={`${columnClass('tokens')} ${NUMERIC_CELL}`}
        data-label="Tokens"
      >
        <ThreadTokensCell
          counts={row.tokenCounts}
          costUsd={row.costUsd}
          threadTokens={row.threadTokens}
        />
      </td>
    </tr>
  );
}
