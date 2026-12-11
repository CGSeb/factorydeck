import type { ReactElement } from 'react';
import { JOB_LIST_LIMIT } from '../runners/job-types.ts';
import type { GroupMarker } from './components/DataTable.tsx';
import { type FoldMotion, useFoldMotion } from './components/fold-motion.ts';
import { Icon } from './components/Icon.tsx';
import { type IsWashed, useGroupedWash } from './components/row-wash.ts';
import { STAGE_GROUP_COLORS } from './components/StageDot.tsx';
import { useGroupFolds } from './group-folds.ts';
import { JobCard } from './JobCard.tsx';
import { JobRows } from './JobRows.tsx';
import type { Job, JobCounts, JobFilter } from './jobs-api.ts';
import {
  JOB_GROUP_FOLDS,
  JOB_GROUP_LABELS,
  JOB_GROUP_MARKERS,
  LIMIT_LINE,
  endedBreakdown,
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

function GroupHeading({
  group,
  count,
  note,
  expanded,
  onToggle,
}: Pick<GroupSectionProps, 'group' | 'count' | 'note'> & {
  expanded: boolean;
  onToggle: (() => void) | undefined;
}): ReactElement {
  const label = (
    <>
      <span
        aria-hidden="true"
        className="fd-jobs-group-dot"
        style={{ background: markerColor(JOB_GROUP_MARKERS[group]) }}
      />
      {JOB_GROUP_LABELS[group]}
      <span className="fd-jobs-group-count">{count}</span>
      {note !== undefined && <span className="fd-jobs-group-note">{note}</span>}
    </>
  );
  return (
    <h2 className="fd-jobs-group-heading">
      {onToggle === undefined ? (
        <span className="fd-jobs-group-toggle">{label}</span>
      ) : (
        <button
          type="button"
          className="fd-jobs-group-toggle"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <Icon name="chevron" size={14} className="fd-jobs-group-chevron" />
          {label}
        </button>
      )}
    </h2>
  );
}

function foldProps(motion: Pick<FoldMotion, 'phase'>): {
  className: string;
  'data-fold': string | undefined;
  'aria-hidden': true | undefined;
  inert: boolean;
} {
  const closing = motion.phase === 'closing';
  return {
    className: 'fd-table-group-rows',
    'data-fold': motion.phase === 'still' ? undefined : motion.phase,
    'aria-hidden': closing || undefined,
    inert: closing,
  };
}

function CardsGroup(props: GroupSectionProps): ReactElement {
  const { group, rows, fold, project, showProject, now, isWashed } = props;
  const motion = useFoldMotion<HTMLDivElement>(fold);
  const shown = foldProps(motion);
  return (
    <div className="fd-jobs-group">
      <GroupHeading
        {...props}
        expanded={fold.expanded}
        onToggle={motion.onToggle}
      />
      {motion.shown && (
        <div
          ref={motion.rows}
          {...shown}
          className={`fd-job-cards ${shown.className}`}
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
  const motion = useFoldMotion(fold);
  const label = `${JOB_GROUP_LABELS[group]} jobs`;
  return (
    <div className="fd-jobs-group">
      <GroupHeading
        {...props}
        expanded={fold.expanded}
        onToggle={motion.onToggle}
      />
      {motion.shown && (
        <JobRows
          label={label}
          group={group}
          jobs={rows}
          project={project}
          showProject={showProject}
          now={now}
          isWashed={isWashed}
          bodyRef={motion.rows}
          bodyProps={foldProps(motion)}
        />
      )}
    </div>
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
  return (
    <>
      {groups.map(({ group, jobs: rows }) => {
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
      })}
      {capped && <p className="fd-jobs-limit">{LIMIT_LINE}</p>}
    </>
  );
}
