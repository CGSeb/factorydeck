import { displayReference } from '../issues/reference.ts';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import {
  BUG_GROUPS,
  type BugGroup,
  type BugList,
  type BugRow,
} from '../bugs/types.ts';
import {
  DataTable,
  GroupRows,
  NUMERIC_CELL,
  WASH_CLASS,
} from './components/DataTable.tsx';
import { FailedJobsBadge } from './components/FailedJobsBadge.tsx';
import { shownFailedJobs } from './components/failed-jobs.ts';
import { ProjectTag } from './components/ProjectTag.tsx';
import { type IsWashed, useGroupedWash } from './components/row-wash.ts';
import { ShowMore } from './components/ShowMore.tsx';
import { SerenityCell } from './components/SerenityBadge.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { projectColors } from './design/palette.ts';
import { BuildCell } from './BuildControl.tsx';
import {
  BUG_GROUP_LABELS,
  BUG_GROUP_MARKERS,
  type ShownRows,
  ageText,
} from './bugs-view.ts';
import { featurePath } from './features-api.ts';
import { ReproducedValue } from './FixBlock.tsx';
import type { GroupFoldView } from './group-folds.ts';
import { renderRouterLink } from './Layout.tsx';
import type { SkillFilters } from './skills-api.ts';
import { type Builds, NO_BUILDS } from './use-builds.ts';
import './features-page.css';
import './bugs-page.css';

function ReproducedCell({ row }: { row: BugRow }): ReactElement {
  return (
    <td>
      <ReproducedValue fix={row.fix} />
    </td>
  );
}

function StageCell({ row }: { row: BugRow }): ReactElement {
  return (
    <td>
      <StageBadge stage={row.stage} />
    </td>
  );
}

function BugBuildCell({
  row,
  builds,
}: {
  row: BugRow;
  builds: Builds;
}): ReactElement {
  return (
    <BuildCell
      issue={{ project: row.project, reference: row.reference }}
      job={row.job}
      action={row.stage === 'ready' && row.job === null ? 'fix' : null}
      builds={builds}
    />
  );
}

function BugFailedJobs({ row }: { row: BugRow }): ReactElement | null {
  const failed = shownFailedJobs(row);
  if (failed === 0) return null;
  return (
    <>
      {' '}
      <FailedJobsBadge
        count={failed}
        project={row.project}
        reference={row.reference}
        renderLink={renderRouterLink}
      />
    </>
  );
}

function BugTableHead({ showProject }: { showProject: boolean }): ReactElement {
  return (
    <thead>
      <tr>
        <th scope="col">Bug</th>
        {showProject && <th scope="col">Project</th>}
        <th scope="col">Stage</th>
        <th scope="col">Age</th>
        <th scope="col">Reproduced</th>
        <th scope="col" className={NUMERIC_CELL}>
          Serenity
        </th>
        <th scope="col" className={NUMERIC_CELL}>
          Tokens
        </th>
        <th scope="col">Job</th>
      </tr>
    </thead>
  );
}

interface RowContext {
  filters: SkillFilters;
  group: BugGroup;
  now: Date;
  projectColor: (project: string) => string | undefined;
  builds: Builds;
  isWashed: IsWashed;
}

function rowKey(row: BugRow): string {
  return `${row.project} ${row.reference}`;
}

function BugTableRow({
  row,
  context,
}: {
  row: BugRow;
  context: RowContext;
}): ReactElement {
  const color = context.projectColor(row.project);
  const shown = displayReference(row.reference);
  const washed = context.isWashed(rowKey(row), context.group);
  return (
    <tr className={washed ? WASH_CLASS : undefined}>
      <th scope="row">
        <Link
          className="fd-issue-link"
          to={featurePath({ ...row, kind: 'bug' }, context.filters)}
        >
          {row.title} <span className="fd-issue-number">({shown})</span>
          {row.version.number > 1 && (
            <>
              {' '}
              <span className="fd-bug-version" aria-hidden="true">
                v{row.version.number}
              </span>
              <span className="fd-visually-hidden">
                Version {row.version.number}
              </span>
            </>
          )}
        </Link>
        <BugFailedJobs row={row} />
      </th>
      {color !== undefined && (
        <td>
          <ProjectTag
            project={row.project}
            name={row.projectName}
            color={color}
          />
        </td>
      )}
      <StageCell row={row} />
      <td className="fd-bugs-age">
        {ageText(row, context.group, context.now)}
      </td>
      <ReproducedCell row={row} />
      <SerenityCell
        report={
          row.score === null || row.threshold === null
            ? null
            : { score: row.score, threshold: row.threshold }
        }
      />
      <td className={NUMERIC_CELL}>
        <TokenAmount counts={row.tokenCounts} costUsd={row.costUsd} />
      </td>
      <BugBuildCell row={row} builds={context.builds} />
    </tr>
  );
}

function BugGroupRows({
  rows,
  columns,
  fold,
  shown,
  onMore,
  context,
}: {
  rows: readonly BugRow[];
  columns: number;
  fold: GroupFoldView;
  shown: number;
  onMore: () => void;
  context: RowContext;
}): ReactElement {
  const visible = rows.slice(0, shown);
  return (
    <GroupRows
      name={BUG_GROUP_LABELS[context.group]}
      count={rows.length}
      colSpan={columns}
      marker={BUG_GROUP_MARKERS[context.group]}
      fold={fold}
    >
      {visible.map((row) => (
        <BugTableRow key={rowKey(row)} row={row} context={context} />
      ))}
      {rows.length > shown && (
        <tr className="fd-bugs-more">
          <td colSpan={columns}>
            <ShowMore
              shown={visible.length}
              total={rows.length}
              onShowMore={onMore}
            />
          </td>
        </tr>
      )}
    </GroupRows>
  );
}

export interface ListView {
  filters: SkillFilters;
  stage: BugGroup | null;
  now: Date;
  shown: ShownRows;
  onMore: (group: BugGroup) => void;
  foldOf: (group: BugGroup) => GroupFoldView;
  previous?: BugList | undefined;
}

export function BugsTable({
  list,
  groups,
  view: { filters, now, shown, onMore, foldOf, previous },
  builds = NO_BUILDS,
}: {
  list: BugList;
  groups: readonly BugGroup[];
  view: ListView;
  builds?: Builds;
}): ReactElement {
  const showProject = filters.project === undefined;
  const colors = projectColors(list.projects.map(({ project }) => project));
  const columns = showProject ? 8 : 7;
  const projectColor = (project: string): string | undefined =>
    showProject ? (colors.get(project) ?? 'var(--fd-muted)') : undefined;
  const isWashed = useGroupedWash(
    groups
      .filter((group) => foldOf(group).expanded)
      .map((group) => ({
        group,
        rows: list.groups[group].slice(0, shown[group]),
      })),
    previous === undefined
      ? undefined
      : BUG_GROUPS.map((group) => ({ group, rows: previous.groups[group] })),
    rowKey,
    list,
  );
  return (
    <DataTable label="Bugs">
      <table className="fd-features-table fd-bugs-table">
        <BugTableHead showProject={showProject} />
        {groups.map((group) => (
          <BugGroupRows
            key={group}
            rows={list.groups[group]}
            columns={columns}
            fold={foldOf(group)}
            shown={shown[group]}
            onMore={() => {
              onMore(group);
            }}
            context={{ filters, group, now, projectColor, builds, isWashed }}
          />
        ))}
      </table>
    </DataTable>
  );
}
