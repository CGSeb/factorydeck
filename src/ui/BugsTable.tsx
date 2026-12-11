import type { ReactElement } from 'react';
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
import { ProjectTag } from './components/ProjectTag.tsx';
import { type IsWashed, useGroupedWash } from './components/row-wash.ts';
import { ShowMore } from './components/ShowMore.tsx';
import { SerenityCell } from './components/SerenityBadge.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { projectColors } from './design/palette.ts';
import { BugAgeCell, BugTitleCell } from './BugCells.tsx';
import { BuildCell } from './BuildControl.tsx';
import {
  BUG_GROUP_LABELS,
  BUG_GROUP_MARKERS,
  type ShownRows,
  ageShares,
  groupNote,
} from './bugs-view.ts';
import { ReproducedValue } from './FixBlock.tsx';
import type { GroupFoldView } from './group-folds.ts';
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
  ageShare: (row: BugRow) => number | null;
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
  const washed = context.isWashed(rowKey(row), context.group);
  return (
    <tr className={washed ? WASH_CLASS : undefined}>
      <BugTitleCell row={row} filters={context.filters} />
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
      <BugAgeCell
        row={row}
        group={context.group}
        now={context.now}
        share={context.ageShare(row)}
      />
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
  context: Omit<RowContext, 'ageShare'>;
}): ReactElement {
  const ageShare = ageShares(rows, context.group, context.now);
  const visible = rows.slice(0, shown);
  return (
    <GroupRows
      name={BUG_GROUP_LABELS[context.group]}
      count={rows.length}
      colSpan={columns}
      marker={BUG_GROUP_MARKERS[context.group]}
      note={groupNote(context.group, context.filters.period)}
      fold={fold}
    >
      {visible.map((row) => (
        <BugTableRow
          key={rowKey(row)}
          row={row}
          context={{ ...context, ageShare }}
        />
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
