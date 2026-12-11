import type { ReactElement } from 'react';
import { dotStyle, pillStyle } from './components/label-styles.ts';
import type { RenderLink } from './components/link.ts';
import { LiveDot } from './components/LiveDot.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { jobIssueText } from './jobs-view.ts';
import type { RunningJob } from './runners-api.ts';
import {
  KIND_LABELS,
  runningJobHref,
  runningJobPhase,
  runningJobStatus,
  runningJobSubject,
} from './runners-view.ts';
import './runners.css';

const PHASE_DOTS = {
  paused: 'var(--fd-warning)',
  cancelling: 'var(--fd-danger)',
} as const;

function JobDot({ job }: { job: RunningJob }): ReactElement {
  const phase = runningJobPhase(job);
  if (phase === 'running') return <LiveDot color="var(--fd-info)" />;
  return (
    <span
      aria-hidden="true"
      className="fd-live-dot"
      style={dotStyle(7, '50%', PHASE_DOTS[phase])}
    />
  );
}

export function RunningJobLine({
  job,
  now,
  colorOf,
  renderLink,
}: {
  job: RunningJob;
  now: Date;
  colorOf: (project: string) => string;
  renderLink: RenderLink;
}): ReactElement {
  const status = runningJobStatus(job, now);
  const title = jobIssueText(job.issue);
  return renderLink({
    href: runningJobHref(job),
    className: 'fd-runner-job',
    'aria-label': runningJobSubject(job),
    children: (
      <>
        <JobDot job={job} />
        <span className="fd-runner-job-main">
          <span data-tone="neutral" style={pillStyle('neutral')}>
            {KIND_LABELS[job.kind]}
          </span>
          <span className="fd-runner-job-title" title={title}>
            {title}
          </span>
        </span>
        <span className="fd-runner-job-meta">
          <ProjectTag
            project={job.project}
            name={job.projectName}
            color={colorOf(job.project)}
          />
          <span className="fd-runner-job-status" data-tone={status.tone}>
            {status.text}
          </span>
        </span>
      </>
    ),
  });
}
