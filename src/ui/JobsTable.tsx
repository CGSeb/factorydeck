import { type ReactElement, useId } from 'react';
import { JOB_LIST_LIMIT } from '../runners/job-types.ts';
import type { GroupMarker } from './components/DataTable.tsx';
import { useFoldMotion } from './components/fold-motion.ts';
import {
  GroupHeading,
  GroupTable,
  GroupedScroll,
} from './components/GroupedTables.tsx';
import { type IsWashed, useGroupedWash } from './components/row-wash.ts';
import { STAGE_GROUP_COLORS } from './components/StageDot.tsx';
import { useGroupFolds } from './group-folds.ts';
import { JobCard } from './JobCard.tsx';
import { JobRows } from './JobRows.tsx';
import type { Job, JobCounts, JobFilter } from './jobs-api.ts';
import {
  JOBS_TITLE,
  JOB_GROUP_FOLDS,
  JOB_GROUP_LABELS,
  JOB_GROUP_MARKERS,
  JOB_TABLE_MIN_WIDTH,
  LIMIT_LINE,
  endedBreakdown,
  jobColumns,
  jobGroups,
} from './jobs-view.ts';
import './jobs.css';

export interface JobsTableProps {
  jobs: readonly Job[];
  counts: JobCounts;
  selected: JobFilter | null;
  project: string | undefined;
  showProject?: boolean;
  now: Date;
  previous?: readonly Job[] | undefined;
}

function jobKey(job: Job): string {
  return String(job.id);
}

function asRowGroups(
  groups: ReturnType<typeof jobGroups>,
): { group: string; rows: readonly Job[] }[] {
  return groups.map(({ group, jobs: rows }) => ({ group, rows }));
}

function useJobsWash(
  jobs: readonly Job[],
  previous: readonly Job[] | undefined,
  selected: JobFilter | null,
  isOpen: (group: JobFilter) => boolean,
): IsWashed {
  return useGroupedWash(
    asRowGroups(jobGroups(jobs, selected).filter(({ group }) => isOpen(group))),
    previous === undefined
      ? undefined
      : asRowGroups(jobGroups(previous, selected)),
    jobKey,
    jobs,
  );
}

interface GroupSectionProps {
  group: JobFilter;
  rows: readonly Job[];
  count: number;
  note: string | undefined;
  fold: { expanded: boolean; onToggle?: (() => void) | undefined };
  project: string | undefined;
  showProject: boolean;
  now: Date;
  isWashed: IsWashed;
}

function markerColor(marker: GroupMarker): string {
  return 'stage' in marker ? STAGE_GROUP_COLORS[marker.stage] : marker.color;
}

function GroupDot({ group }: { group: JobFilter }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="fd-jobs-group-dot"
      style={{ background: markerColor(JOB_GROUP_MARKERS[group]) }}
    />
  );
}

function CardsGroup(props: GroupSectionProps): ReactElement {
  const { group, rows, fold, project, showProject, now, isWashed } = props;
  const nameId = useId();
  const motion = useFoldMotion<HTMLDivElement>(fold);
  const closing = motion.phase === 'closing';
  return (
    <div className="fd-jobs-group">
      <GroupHeading
        name={JOB_GROUP_LABELS[group]}
        nameId={nameId}
        count={props.count}
        marker={<GroupDot group={group} />}
        note={props.note}
        expanded={fold.expanded}
        onToggle={motion.onToggle}
      />
      {motion.shown && (
        <div
          ref={motion.rows}
          className="fd-job-cards fd-table-group-rows"
          data-fold={motion.phase === 'still' ? undefined : motion.phase}
          aria-hidden={closing || undefined}
          inert={closing}
        >
          {rows.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              project={project}
              showProject={showProject}
              now={now}
              washed={isWashed(jobKey(job), group)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TableGroup(props: GroupSectionProps): ReactElement {
  const { group, rows, fold, project, showProject, now, isWashed } = props;
  return (
    <GroupTable
      name={JOB_GROUP_LABELS[group]}
      count={props.count}
      marker={<GroupDot group={group} />}
      note={props.note}
      fold={fold}
      columns={jobColumns(showProject)}
      className="fd-jobs-table"
    >
      <JobRows
        group={group}
        jobs={rows}
        project={project}
        showProject={showProject}
        now={now}
        isWashed={isWashed}
      />
    </GroupTable>
  );
}

export function JobsTable({
  jobs,
  counts,
  selected,
  project,
  showProject = false,
  now,
  previous,
}: JobsTableProps): ReactElement {
  const foldOf = useGroupFolds(JOB_GROUP_FOLDS, selected);
  const groups = jobGroups(jobs, selected);
  const capped = groups.some(
    ({ group, jobs: rows }) =>
      group === 'ended' &&
      rows.length >= JOB_LIST_LIMIT &&
      foldOf(group).expanded,
  );
  const isWashed = useJobsWash(
    jobs,
    previous,
    selected,
    (group) => foldOf(group).expanded,
  );
  const section = (group: JobFilter, rows: readonly Job[]): ReactElement => {
    const Section = group === 'running' ? CardsGroup : TableGroup;
    return (
      <Section
        key={group}
        group={group}
        rows={rows}
        count={counts[group]}
        note={group === 'ended' ? endedBreakdown(counts) : undefined}
        fold={foldOf(group)}
        project={project}
        showProject={showProject}
        now={now}
        isWashed={isWashed}
      />
    );
  };
  const tables = groups.filter(({ group }) => group !== 'running');
  return (
    <>
      {groups
        .filter(({ group }) => group === 'running')
        .map(({ group, jobs: rows }) => section(group, rows))}
      {tables.length > 0 && (
        <GroupedScroll label={JOBS_TITLE} minWidth={JOB_TABLE_MIN_WIDTH}>
          {tables.map(({ group, jobs: rows }) => section(group, rows))}
        </GroupedScroll>
      )}
      {capped && <p className="fd-jobs-limit">{LIMIT_LINE}</p>}
    </>
  );
}
