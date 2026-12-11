import type { ReactElement } from 'react';
import type { RenderLink } from './components/link.ts';
import { jobIssueText } from './jobs-view.ts';
import type { RunningJob } from './runners-api.ts';
import {
  runningJobHref,
  runningJobMeta,
  runningJobPhase,
  runningJobStatus,
  runningJobSubject,
} from './runners-view.ts';
import './runners.css';

export function RunningJobLine({
  job,
  now,
  renderLink,
}: {
  job: RunningJob;
  now: Date;
  renderLink: RenderLink;
}): ReactElement {
  const status = runningJobStatus(job, now);
  const phase = runningJobPhase(job);
  const title = jobIssueText(job.issue);
  return renderLink({
    href: runningJobHref(job),
    className: 'fd-runner-job',
    'aria-label': runningJobSubject(job),
    children: (
      <>
        <span
          aria-hidden="true"
          className="fd-runner-job-dot"
          data-phase={phase}
        />
        <span className="fd-runner-job-title" title={title}>
          {title}
        </span>
        <span className="fd-runner-job-status" data-tone={status.tone}>
          {status.text}
        </span>
        <span className="fd-runner-job-meta">{runningJobMeta(job)}</span>
      </>
    ),
  });
}
