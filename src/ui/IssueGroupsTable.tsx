import { displayReference } from '../issues/reference.ts';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import type { FeatureList, FeatureRow } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { BuildCell } from './BuildControl.tsx';
import { AssigneeList } from './components/AssigneeList.tsx';
import {
  DataTable,
  type GroupMarker,
  GroupHeaderRow,
  NUMERIC_CELL,
} from './components/DataTable.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { SplitBar } from './components/SplitBar.tsx';
import type { StageGroup } from './components/StageDot.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { projectColors } from './design/palette.ts';
import { featurePath } from './features-api.ts';
import {
  type FeatureSortKey,
  LIST_GROUP_LABELS,
  type ListGroup,
  groupRows,
  neverWorkedOn,
  rowRoleColors,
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

export function SerenityCell({
  report,
}: {
  report: { score: number; threshold: number } | null;
}): ReactElement {
  if (report === null) return <td className={NUMERIC_CELL}>{MISSING}</td>;
  const passed = report.score >= report.threshold;
  return (
    <td
      className={`${NUMERIC_CELL} fd-serenity`}
      data-tone={passed ? 'success' : 'warning'}
    >
      {passed ? report.score : `${String(report.score)} below threshold`}
    </td>
  );
}

function IssueTableHead({
  showProject,
}: {
  showProject: boolean;
}): ReactElement {
  return (
    <thead>
      <tr>
        <th scope="col">Issue</th>
        {showProject && <th scope="col">Project</th>}
        <th scope="col">Split by role</th>
        <th scope="col" className={NUMERIC_CELL}>
          Sessions
        </th>
        <th scope="col" className={NUMERIC_CELL}>
          Rounds
        </th>
        <th scope="col" className={NUMERIC_CELL}>
          Serenity
        </th>
        <th scope="col" className={NUMERIC_CELL}>
          Tokens
        </th>
        <th scope="col">Last activity</th>
        <th scope="col">Job</th>
      </tr>
    </thead>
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
  filters,
  roleColors,
  projectColor,
  now,
  builds,
}: {
  row: FeatureRow;
  filters: SkillFilters;
  roleColors: Map<string, string>;
  projectColor: string | undefined;
  now: Date;
  builds: Builds;
}): ReactElement {
  const rounds = row.outcome?.report?.rounds ?? null;
  return (
    <tr>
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
              segments={row.roles.map((share) => ({
                label: share.role,
                value: share.tokens,
                color: roleColors.get(share.role) ?? 'var(--fd-line)',
              }))}
            />
          </div>
        )}
      </td>
      <td className={NUMERIC_CELL}>{formatCount(row.sessions)}</td>
      <td className={NUMERIC_CELL}>
        {rounds === null ? MISSING : formatCount(rounds)}
      </td>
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
}: IssueGroupsTableProps): ReactElement {
  const now = useNow(fixedNow);
  const showProject = filters.project === undefined;
  const projects = projectColors(list.projects.map(({ project }) => project));
  const roleColors = rowRoleColors(list.rows);
  const columns = showProject ? 9 : 8;
  const foldOf = useGroupFolds(ISSUE_GROUP_FOLDS, stage);
  return (
    <DataTable label="Issues">
      <table className="fd-features-table">
        <IssueTableHead showProject={showProject} />
        {groupRows(list.rows, sort, stage).map(({ group, rows }) => {
          const fold = foldOf(group);
          return (
            <tbody key={group}>
              <GroupHeaderRow
                name={LIST_GROUP_LABELS[group]}
                count={rows.length}
                colSpan={columns}
                marker={markerOf(group)}
                {...fold}
              />
              {fold.expanded &&
                rows.map((row) => (
                  <IssueRow
                    key={`${row.project} ${row.reference}`}
                    row={row}
                    filters={filters}
                    roleColors={roleColors}
                    now={now}
                    builds={builds}
                    projectColor={
                      showProject
                        ? (projects.get(row.project) ?? 'var(--fd-muted)')
                        : undefined
                    }
                  />
                ))}
            </tbody>
          );
        })}
        {stage === null && kind === null && milestone === null && (
          <IssueTableOtherRows list={list} blanks={showProject ? 2 : 1} />
        )}
      </table>
    </DataTable>
  );
}
