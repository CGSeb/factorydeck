import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { AgentTag } from './components/AgentTag.tsx';
import { DataTable } from './components/DataTable.tsx';
import { pillStyle } from './components/label-styles.ts';
import { ProjectTag } from './components/ProjectTag.tsx';
import { MISSING } from './format.ts';
import type { Job } from './jobs-api.ts';
import {
  JOBS_TITLE,
  jobPath,
  noteOf,
  stateBadge,
  starterName,
  waitingText,
  jobAction,
  whenText,
  whenTime,
  whenTooltip,
} from './jobs-view.ts';
import { withProject } from './project-param.ts';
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
  const { number, title } = job.issue;
  return (
    <th scope="row">
      <Link
        className="fd-issue-link"
        to={withProject(jobPath(job.id), project)}
      >
        {jobAction(job)}{' '}
        {title === null ? (
          `#${String(number)}`
        ) : (
          <>
            {title} <span className="fd-issue-number">(#{number})</span>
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
  return (
    <td>
      <div className="fd-job-state">
        <span data-tone={badge.tone} style={pillStyle(badge.tone)}>
          {badge.label}
        </span>
        {waiting !== undefined && (
          <span className="fd-job-waiting">{waiting}</span>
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
}: {
  job: Job;
  project: string | undefined;
  projectColor: ((project: string) => string) | undefined;
  now: Date;
}): ReactElement {
  return (
    <tr>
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

export function JobsTable({
  jobs,
  project,
  projectColor,
  now,
}: {
  jobs: readonly Job[];
  project: string | undefined;
  projectColor?: ((project: string) => string) | undefined;
  now: Date;
}): ReactElement {
  return (
    <DataTable label={JOBS_TITLE}>
      <table
        className="fd-features-table fd-jobs-table"
        aria-label={JOBS_TITLE}
      >
        <thead>
          <tr>
            <th scope="col">Issue</th>
            {projectColor !== undefined && <th scope="col">Project</th>}
            <th scope="col">State</th>
            <th scope="col">Agent</th>
            <th scope="col">Runner</th>
            <th scope="col">Started by</th>
            <th scope="col">When</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              project={project}
              projectColor={projectColor}
              now={now}
            />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}
