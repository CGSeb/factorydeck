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
  jobLead,
  startedBy,
} from './job-view.ts';
import { JobActions } from './JobActions.tsx';
import { JobDetails } from './JobDetails.tsx';
import { jobAction, jobIssueText, stateBadge } from './jobs-view.ts';
import { renderRouterLink } from './Layout.tsx';
import { useNow } from './use-now.ts';
import './job-page.css';

function JobTitle({ job }: { job: Job }): ReactElement {
  return (
    <>
      {jobAction(job)}{' '}
      <Link className="fd-job-issue" to={issueHref(job)}>
        {jobIssueText(job.issue)}
      </Link>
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
    <PageHeader
      back={{ label: BACK_LABEL, href: backHref(project) }}
      title={<JobTitle job={job} />}
      summary={<JobLine job={job} now={now} />}
      slot={
        <JobActions
          job={job}
          busy={actions.busy}
          message={actions.message}
          onAsk={actions.ask}
          onRerun={actions.rerun}
        />
      }
      renderLink={renderRouterLink}
    >
      <JobDetails
        job={job}
        runs={runs}
        run={run}
        now={fixedNow}
        renderLink={renderRouterLink}
      />
    </PageHeader>
  );
}
