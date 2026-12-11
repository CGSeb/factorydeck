import type { ReactElement } from 'react';
import { agentLabel } from '../sessions/types.ts';
import { WASH_CLASS } from './components/DataTable.tsx';
import { IssueLink, JobProjectTag, StateBadge } from './JobRows.tsx';
import type { Job } from './jobs-api.ts';
import {
  noteOf,
  resumeText,
  runsNow,
  starterName,
  whenText,
  whenTime,
  whenTooltip,
} from './jobs-view.ts';
import './jobs.css';

export function JobCard({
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
  const note = noteOf(job);
  const resume = resumeText(job);
  const details = [agentLabel(job.agent), job.runner, starterName(job)].filter(
    (part) => part !== null,
  );
  return (
    <article className={washed ? `fd-job-card ${WASH_CLASS}` : 'fd-job-card'}>
      <div className="fd-job-card-head">
        <IssueLink job={job} project={project} className="fd-job-card-title" />
        <StateBadge job={job} />
      </div>
      {(note !== undefined || resume !== undefined) && (
        <div className="fd-job-card-action">
          <span
            aria-hidden="true"
            className={
              runsNow(job) ? 'fd-job-card-dot fd-pulse' : 'fd-job-card-dot'
            }
          />
          {note !== undefined && (
            <span className="fd-job-card-line">
              <span className="fd-job-card-label">Last action</span>{' '}
              <span className="fd-job-note" title={note}>
                {note}
              </span>
            </span>
          )}
          {resume !== undefined && (
            <span className="fd-job-waiting">{resume}</span>
          )}
        </div>
      )}
      <p className="fd-job-card-meta">
        {showProject && <JobProjectTag job={job} />}
        <span>{details.join(' · ')}</span>
        <time dateTime={whenTime(job)} title={whenTooltip(job)}>
          {whenText(job, now)}
        </time>
      </p>
    </article>
  );
}
