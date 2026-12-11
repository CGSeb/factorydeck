import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { pillStyle } from './components/label-styles.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { formatActivity, formatDateTime } from './format.ts';
import type { Job, JobRunItem } from './job-api.ts';
import type { JobActionsState } from './job-page-state.ts';
import {
  BACK_LABEL,
  backHref,
  issueHref,
  issueTitle,
  jobLead,
  startedBy,
} from './job-view.ts';
import { CancelJobPrompt, JobActions } from './JobActions.tsx';
import { JobDetails } from './JobDetails.tsx';
import { jobAction, stateBadge } from './jobs-view.ts';
import { renderRouterLink } from './Layout.tsx';
import { useNow } from './use-now.ts';
import './job-page.css';

function JobTitle({ job }: { job: Job }): ReactElement {
  const { link, reference } = issueTitle(job.issue);
  return (
    <>
      {jobAction(job)}{' '}
      <Link className="fd-job-issue" to={issueHref(job)}>
        {link}
      </Link>
      {reference !== undefined && (
        <>
          {' '}
          <span className="fd-job-issue-reference">{reference}</span>
        </>
      )}
    </>
  );
}

function JobLine({ job, now }: { job: Job; now: Date }): ReactElement {
  const badge = stateBadge(job);
  return (
    <span className="fd-job-line-summary">
      <span data-tone={badge.tone} style={pillStyle(badge.tone)}>
        {badge.label}
      </span>
      <span>
        {jobLead(job)} · {startedBy(job)} ·{' '}
        <time dateTime={job.createdAt} title={formatDateTime(job.createdAt)}>
          {formatActivity(job.createdAt, now)}
        </time>
      </span>
    </span>
  );
}

export function JobHeader({
  job,
  runs,
  run,
  fixedNow,
  project,
  actions,
}: {
  job: Job;
  runs: JobRunItem[];
  run: JobRunItem | undefined;
  fixedNow: Date | undefined;
  project: string | undefined;
  actions: JobActionsState;
}): ReactElement {
  const now = useNow(fixedNow);
  return (
    <>
      <Link className="fd-back" to={backHref(project)}>
        ← {BACK_LABEL}
      </Link>
      <PageHeader
        title={<JobTitle job={job} />}
        summary={<JobLine job={job} now={now} />}
        slot={
          <JobActions
            job={job}
            busy={actions.busy}
            message={actions.message}
            confirming={actions.confirming}
            onAsk={actions.ask}
            onRerun={actions.rerun}
          />
        }
        renderLink={renderRouterLink}
      >
        {actions.confirming && (
          <CancelJobPrompt
            busy={actions.busy === 'cancel'}
            onKeep={actions.keep}
            onConfirm={actions.confirm}
          />
        )}
        <JobDetails
          job={job}
          runs={runs}
          run={run}
          now={fixedNow}
          renderLink={renderRouterLink}
        />
      </PageHeader>
    </>
  );
}
