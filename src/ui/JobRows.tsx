import type { ComponentProps, ReactElement, Ref } from 'react';
import { Link } from 'react-router';
import { displayReference } from '../issues/reference.ts';
import { UNASSIGNED_PROJECT, projectText } from '../projects/label.ts';
import { agentLabel } from '../sessions/types.ts';
import { DataTable, WASH_CLASS } from './components/DataTable.tsx';
import { pillStyle } from './components/label-styles.ts';
import type { IsWashed } from './components/row-wash.ts';
import { MISSING } from './format.ts';
import type { Job, JobFilter } from './jobs-api.ts';
import {
  heldText,
  jobAction,
  jobPath,
  noteOf,
  stateBadge,
  starterName,
  waitingText,
  whenText,
  whenTime,
  whenTooltip,
} from './jobs-view.ts';
import { withProject } from './project-param.ts';
import './features-page.css';
import './jobs.css';

export function IssueLink({
  job,
  project,
  className,
}: {
  job: Job;
  project: string | undefined;
  className: string;
}): ReactElement {
  const { reference, title } = job.issue;
  const shown = displayReference(reference);
  return (
    <Link className={className} to={withProject(jobPath(job.id), project)}>
      {jobAction(job)}{' '}
      {title === null ? (
        shown
      ) : (
        <>
          {title} <span className="fd-issue-number">({shown})</span>
        </>
      )}
    </Link>
  );
}

function IssueCell({
  job,
  project,
}: {
  job: Job;
  project: string | undefined;
}): ReactElement {
  const note = noteOf(job);
  return (
    <th scope="row">
      <IssueLink job={job} project={project} className="fd-issue-link" />
      {note !== undefined && (
        <span className="fd-job-note" title={note}>
          {note}
        </span>
      )}
    </th>
  );
}

export function JobProjectTag({ job }: { job: Job }): ReactElement {
  const { text, title } = projectText(job.project, job.projectName);
  return (
    <span
      className="fd-job-tag"
      title={job.project === UNASSIGNED_PROJECT ? undefined : title}
    >
      {text}
    </span>
  );
}

export function StateBadge({ job }: { job: Job }): ReactElement {
  const badge = stateBadge(job);
  return (
    <span data-tone={badge.tone} style={pillStyle(badge.tone)}>
      {badge.label}
    </span>
  );
}

function StateCell({ job }: { job: Job }): ReactElement {
  const waiting = waitingText(job);
  const held = heldText(job);
  return (
    <td>
      <div className="fd-job-state">
        <StateBadge job={job} />
        {waiting !== undefined && (
          <span className="fd-job-waiting">{waiting}</span>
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
  showProject,
  now,
  washed,
}: {
  job: Job;
  project: string | undefined;
  showProject: boolean;
  now: Date;
  washed: boolean;
}): ReactElement {
  return (
    <tr className={washed ? WASH_CLASS : undefined}>
      <IssueCell job={job} project={project} />
      {showProject && (
        <td>
          <JobProjectTag job={job} />
        </td>
      )}
      <StateCell job={job} />
      <td>{agentLabel(job.agent)}</td>
      <td className={job.runner === null ? 'fd-job-none' : undefined}>
        {job.runner ?? MISSING}
      </td>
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

export interface JobRowsProps {
  label: string;
  group: JobFilter;
  jobs: readonly Job[];
  project: string | undefined;
  showProject: boolean;
  now: Date;
  isWashed: IsWashed;
  bodyRef?: Ref<HTMLTableSectionElement> | undefined;
  bodyProps?: ComponentProps<'tbody'> | undefined;
}

export function JobRows({
  label,
  group,
  jobs,
  project,
  showProject,
  now,
  isWashed,
  bodyRef,
  bodyProps,
}: JobRowsProps): ReactElement {
  return (
    <DataTable label={label}>
      <table className="fd-features-table fd-jobs-table" aria-label={label}>
        <JobsTableHead showProject={showProject} />
        <tbody ref={bodyRef} {...bodyProps}>
          {jobs.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              project={project}
              showProject={showProject}
              now={now}
              washed={isWashed(String(job.id), group)}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}
