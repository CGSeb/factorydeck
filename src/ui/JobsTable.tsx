import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { displayReference } from '../issues/reference.ts';
import { JOB_LIST_LIMIT } from '../runners/job-types.ts';
import { AgentTag } from './components/AgentTag.tsx';
import { DataTable, GroupRows, WASH_CLASS } from './components/DataTable.tsx';
import { pillStyle } from './components/label-styles.ts';
import { LiveDot } from './components/LiveDot.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { type IsWashed, useGroupedWash } from './components/row-wash.ts';
import { MISSING } from './format.ts';
import { useGroupFolds } from './group-folds.ts';
import type { Job, JobCounts, JobFilter } from './jobs-api.ts';
import {
  JOBS_TITLE,
  JOB_GROUP_FOLDS,
  JOB_GROUP_LABELS,
  JOB_GROUP_MARKERS,
  LIMIT_LINE,
  jobGroups,
  jobPath,
  noteOf,
  resumeText,
  runsNow,
  stateBadge,
  starterName,
  waitingText,
  heldText,
  jobAction,
  whenText,
  whenTime,
  whenTooltip,
} from './jobs-view.ts';
import { withProject } from './project-param.ts';
import './components/controls.css';
import './features-page.css';
import './jobs.css';

function IssueCell({
  job,
  project,
}: {
  job: Job;
  project: string | undefined;
}): ReactElement {
  const note = noteOf(job);
  const { reference, title } = job.issue;
  const shown = displayReference(reference);
  return (
    <th scope="row">
      <Link
        className="fd-issue-link"
        to={withProject(jobPath(job.id), project)}
      >
        {jobAction(job)}{' '}
        {title === null ? (
          shown
        ) : (
          <>
            {title} <span className="fd-issue-number">({shown})</span>
          </>
        )}
      </Link>
      {note !== undefined && (
        <span className="fd-job-note" title={note}>
          {note}
        </span>
      )}
    </th>
  );
}

function StateCell({ job }: { job: Job }): ReactElement {
  const badge = stateBadge(job);
  const waiting = waitingText(job);
  const held = heldText(job);
  const resume = resumeText(job);
  return (
    <td>
      <div className="fd-job-state">
        <span data-tone={badge.tone} style={pillStyle(badge.tone)}>
          {runsNow(job) && <LiveDot />}
          {badge.label}
        </span>
        {waiting !== undefined && (
          <span className="fd-job-waiting">{waiting}</span>
        )}
        {resume !== undefined && (
          <span className="fd-job-waiting">{resume}</span>
        )}
        {held !== undefined && (
          <span className="fd-job-waiting">
            <span aria-hidden="true">{held.shown}</span>
            <span className="fd-visually-hidden">{held.spoken}</span>
          </span>
        )}
      </div>
    </td>
  );
}

function JobRow({
  job,
  project,
  projectColor,
  now,
  washed,
}: {
  job: Job;
  project: string | undefined;
  projectColor: ((project: string) => string) | undefined;
  now: Date;
  washed: boolean;
}): ReactElement {
  return (
    <tr className={washed ? WASH_CLASS : undefined}>
      <IssueCell job={job} project={project} />
      {projectColor !== undefined && (
        <td>
          <ProjectTag
            project={job.project}
            name={job.projectName}
            color={projectColor(job.project)}
          />
        </td>
      )}
      <StateCell job={job} />
      <td>
        <AgentTag agent={job.agent} />
      </td>
      <td>{job.runner ?? MISSING}</td>
      <td>{starterName(job)}</td>
      <td>
        <time dateTime={whenTime(job)} title={whenTooltip(job)}>
          {whenText(job, now)}
        </time>
      </td>
    </tr>
  );
}

function JobsTableHead({
  showProject,
}: {
  showProject: boolean;
}): ReactElement {
  return (
    <thead>
      <tr>
        <th scope="col">Issue</th>
        {showProject && <th scope="col">Project</th>}
        <th scope="col">State</th>
        <th scope="col">Agent</th>
        <th scope="col">Runner</th>
        <th scope="col">Started by</th>
        <th scope="col">When</th>
      </tr>
    </thead>
  );
}

export interface JobsTableProps {
  jobs: readonly Job[];
  counts: JobCounts;
  selected: JobFilter | null;
  project: string | undefined;
  projectColor?: ((project: string) => string) | undefined;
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

export function JobsTable({
  jobs,
  counts,
  selected,
  project,
  projectColor,
  now,
  previous,
}: JobsTableProps): ReactElement {
  const foldOf = useGroupFolds(JOB_GROUP_FOLDS, selected);
  const groups = jobGroups(jobs, selected);
  const columns = projectColor === undefined ? 6 : 7;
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
      <DataTable label={JOBS_TITLE}>
        <table
          className="fd-features-table fd-jobs-table"
          aria-label={JOBS_TITLE}
        >
          <JobsTableHead showProject={projectColor !== undefined} />
          {groups.map(({ group, jobs: rows }) => (
            <GroupRows
              key={group}
              name={JOB_GROUP_LABELS[group]}
              count={counts[group]}
              colSpan={columns}
              marker={JOB_GROUP_MARKERS[group]}
              fold={foldOf(group)}
            >
              {rows.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  project={project}
                  projectColor={projectColor}
                  now={now}
                  washed={isWashed(jobKey(job), group)}
                />
              ))}
            </GroupRows>
          ))}
        </table>
      </DataTable>
      {capped && <p className="fd-jobs-limit">{LIMIT_LINE}</p>}
    </>
  );
}
