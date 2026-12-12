import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { displayReference } from '../issues/reference.ts';
import { UNASSIGNED_PROJECT, projectText } from '../projects/label.ts';
import { agentLabel } from '../sessions/types.ts';
import { MISSING_CELL, WASH_CLASS } from './components/DataTable.tsx';
import { FigureText } from './components/FigureText.tsx';
import { columnClass } from './components/grouped-columns.ts';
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
  showProject,
}: {
  job: Job;
  project: string | undefined;
  showProject: boolean;
}): ReactElement {
  const note = noteOf(job);
  return (
    <th scope="row" className={columnClass('title')}>
      <IssueLink job={job} project={project} className="fd-issue-link" />
      {note !== undefined && (
        <span className="fd-job-note" title={note}>
          {note}
        </span>
      )}
      {showProject && (
        <span className="fd-row-project">
          <JobProjectTag job={job} />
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
    <td className={columnClass('state')}>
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
      <IssueCell job={job} project={project} showProject={showProject} />
      <StateCell job={job} />
      <td className={columnClass('agent')}>{agentLabel(job.agent)}</td>
      <td
        className={
          job.runner === null
            ? `${columnClass('runner')} fd-job-none ${MISSING_CELL}`
            : columnClass('runner')
        }
        data-label="Runner"
      >
        {job.runner ?? MISSING}
      </td>
      <td className={columnClass('starter')} data-label="Started by">
        {starterName(job)}
      </td>
      <td className={columnClass('when')}>
        <time dateTime={whenTime(job)} title={whenTooltip(job)}>
          <FigureText text={whenText(job, now)} />
        </time>
      </td>
    </tr>
  );
}

export interface JobRowsProps {
  group: JobFilter;
  jobs: readonly Job[];
  project: string | undefined;
  showProject: boolean;
  now: Date;
  isWashed: IsWashed;
}

export function JobRows({
  group,
  jobs,
  project,
  showProject,
  now,
  isWashed,
}: JobRowsProps): ReactElement {
  return (
    <>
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
    </>
  );
}
