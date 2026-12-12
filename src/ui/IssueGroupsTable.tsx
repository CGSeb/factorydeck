import { displayReference } from '../issues/reference.ts';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import type { FeatureList, FeatureRow } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { BuildCell } from './BuildControl.tsx';
import { AssigneeList } from './components/AssigneeList.tsx';
import {
  type GroupMarker,
  GroupMarkerDot,
  MISSING_CELL,
  NUMERIC_CELL,
  WASH_CLASS,
} from './components/DataTable.tsx';
import { GroupTable, GroupedScroll } from './components/GroupedTables.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { SerenityCell } from './components/SerenityBadge.tsx';
import { SplitBar } from './components/SplitBar.tsx';
import type { StageGroup } from './components/StageDot.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { projectColors } from './design/palette.ts';
import { featurePath } from './features-api.ts';
import {
  FEATURE_TABLE_MIN_WIDTH,
  featureColumns,
  groupTokens,
} from './features-table.ts';
import {
  type FeatureSortKey,
  LIST_GROUP_LABELS,
  type ListGroup,
  groupRows,
  issueKey,
  neverWorkedOn,
  roleSegments,
  rowRoleColors,
  useIssueWash,
} from './features-list.ts';
import {
  MISSING,
  formatActivity,
  formatCount,
  formatDateTimeWithYear,
} from './format.ts';
import { useGroupFolds } from './group-folds.ts';
import { ISSUE_GROUP_FOLDS } from './issue-groups-state.ts';
import { actionWaiting, issueAction } from './issue-build.ts';
import { IssueRowBadges } from './IssueRowBadges.tsx';
import { IssueTableOtherRows } from './IssueTableOtherRows.tsx';
import type { SkillFilters } from './skills-api.ts';
import { type Builds, NO_BUILDS } from './use-builds.ts';
import { useNow } from './use-now.ts';
import './features-page.css';

const OTHER_MARKERS: Record<'closed' | 'unknown', string> = {
  closed: 'var(--fd-danger)',
  unknown: 'var(--fd-muted)',
};

function markerOf(group: ListGroup): GroupMarker {
  return group === 'closed' || group === 'unknown'
    ? { color: OTHER_MARKERS[group] }
    : { stage: group };
}

function IssueName({ row }: { row: FeatureRow }): ReactElement {
  if (row.issue.status === 'found') {
    return (
      <>
        {row.issue.title}{' '}
        <span className="fd-issue-number">
          ({displayReference(row.reference)})
        </span>
      </>
    );
  }
  return (
    <>
      <span className="fd-issue-number">{displayReference(row.reference)}</span>
      {row.issue.status === 'not-found' ? ' (not found)' : ''}
    </>
  );
}

function IssueCell({
  row,
  filters,
  builds,
}: {
  row: FeatureRow;
  filters: SkillFilters;
  builds: Builds;
}): ReactElement {
  return (
    <th scope="row">
      <Link className="fd-issue-link" to={featurePath(row, filters)}>
        <IssueName row={row} />
      </Link>
      <IssueRowBadges row={row} period={filters.period} builds={builds} />
      <AssigneeList assignees={row.assignees} className="fd-issue-assignees" />
      {neverWorkedOn(row) && (
        <span className="fd-issue-no-session">No session yet</span>
      )}
    </th>
  );
}

function GroupTokens({ rows }: { rows: readonly FeatureRow[] }): ReactElement {
  const tokens = groupTokens(rows);
  return (
    <span className="fd-features-group-tokens">
      <TokenAmount
        counts={tokens.counts}
        costUsd={tokens.costUsd}
        unknownPriceCalls={tokens.unknownPriceCalls ?? 0}
      />{' '}
      tokens
    </span>
  );
}

function RoundsCell({ rounds }: { rounds: number | null }): ReactElement {
  return rounds === null ? (
    <td className={`${NUMERIC_CELL} ${MISSING_CELL}`}>{MISSING}</td>
  ) : (
    <td className={NUMERIC_CELL}>{formatCount(rounds)}</td>
  );
}

function LastActivityCell({
  at,
  now,
}: {
  at: string | null;
  now: Date;
}): ReactElement {
  return (
    <td className="fd-last-activity">
      {at === null ? (
        MISSING
      ) : (
        <time dateTime={at} title={formatDateTimeWithYear(at)}>
          {formatActivity(at, now)}
        </time>
      )}
    </td>
  );
}

function IssueBuildCell({
  row,
  builds,
}: {
  row: FeatureRow;
  builds: Builds;
}): ReactElement {
  const stage = row.outcome?.stage;
  return (
    <BuildCell
      issue={{ project: row.project, reference: row.reference }}
      job={row.job}
      action={issueAction(row, stage)}
      waiting={actionWaiting(row, stage)}
      builds={builds}
    />
  );
}

function IssueRow({
  row,
  position,
  filters,
  roleColors,
  projectColor,
  now,
  builds,
  washed,
}: {
  row: FeatureRow;
  position: number;
  filters: SkillFilters;
  roleColors: Map<string, string>;
  projectColor: string | undefined;
  now: Date;
  builds: Builds;
  washed: boolean;
}): ReactElement {
  const rounds = row.outcome?.report?.rounds ?? null;
  return (
    <tr className={washed ? WASH_CLASS : undefined}>
      <IssueCell row={row} filters={filters} builds={builds} />
      {projectColor !== undefined && (
        <td>
          <ProjectTag
            project={row.project}
            name={row.projectName}
            color={projectColor}
          />
        </td>
      )}
      <td>
        {row.roles.length === 0 ? (
          MISSING
        ) : (
          <div className="fd-split-cell">
            <SplitBar
              label={`Tokens by role for ${displayReference(row.reference)}`}
              height="thin"
              row={position}
              segments={roleSegments(row, roleColors)}
            />
          </div>
        )}
      </td>
      <td className={NUMERIC_CELL}>{formatCount(row.sessions)}</td>
      <RoundsCell rounds={rounds} />
      <SerenityCell report={row.outcome?.report ?? null} />
      <td className={NUMERIC_CELL}>
        <TokenAmount counts={row.tokenCounts} costUsd={row.costUsd} />
      </td>
      <LastActivityCell at={row.allTime.lastAt} now={now} />
      <IssueBuildCell row={row} builds={builds} />
    </tr>
  );
}

export interface IssueGroupsTableProps {
  list: FeatureList;
  filters: SkillFilters;
  sort: FeatureSortKey;
  stage: StageGroup | null;
  kind?: IssueKind | null;
  milestone?: string | null;
  now?: Date;
  builds?: Builds;
  previous?: FeatureList | undefined;
}

export function IssueGroupsTable({
  list,
  filters,
  sort,
  stage,
  kind = null,
  milestone = null,
  now: fixedNow,
  builds = NO_BUILDS,
  previous,
}: IssueGroupsTableProps): ReactElement {
  const now = useNow(fixedNow);
  const showProject = filters.project === undefined;
  const projects = projectColors(list.projects.map(({ project }) => project));
  const roleColors = rowRoleColors(list.rows);
  const columns = featureColumns(showProject);
  const foldOf = useGroupFolds(ISSUE_GROUP_FOLDS, stage);
  const isWashed = useIssueWash(list, previous, {
    sort,
    stage,
    isOpen: (group) => foldOf(group).expanded,
  });
  const colorOf = (project: string): string | undefined =>
    showProject ? (projects.get(project) ?? 'var(--fd-muted)') : undefined;
  return (
    <GroupedScroll label="Issues" minWidth={FEATURE_TABLE_MIN_WIDTH}>
      {groupRows(list.rows, sort, stage).map(({ group, rows }) => (
        <GroupTable
          key={group}
          name={LIST_GROUP_LABELS[group]}
          count={rows.length}
          marker={<GroupMarkerDot marker={markerOf(group)} />}
          note={<GroupTokens rows={rows} />}
          fold={foldOf(group)}
          columns={columns}
          className="fd-features-table"
        >
          {rows.map((row, position) => (
            <IssueRow
              key={issueKey(row)}
              row={row}
              washed={isWashed(issueKey(row), group)}
              position={position}
              filters={filters}
              roleColors={roleColors}
              now={now}
              builds={builds}
              projectColor={colorOf(row.project)}
            />
          ))}
        </GroupTable>
      ))}
      {stage === null && kind === null && milestone === null && (
        <IssueTableOtherRows list={list} columns={columns} />
      )}
    </GroupedScroll>
  );
}
