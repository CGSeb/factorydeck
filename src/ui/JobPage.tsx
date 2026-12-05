import { type ReactElement, useId } from 'react';
import { Link, Route, useParams } from 'react-router';
import { agentLabel } from '../sessions/types.ts';
import { pillStyle } from './components/label-styles.ts';
import type { RenderLink } from './components/link.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { formatActivity, formatDateTime } from './format.ts';
import type {
  Job,
  JobAction,
  JobRunItem,
  LoadJob,
  LoadRunEvents,
} from './job-api.ts';
import { useRunEvents } from './job-events.ts';
import { useJob, useJobActions, useRunChoice } from './job-page-state.ts';
import {
  BACK_LABEL,
  JOB_NOT_FOUND,
  backHref,
  emptyOutput,
  issueHref,
  jobIdOf,
  runTabs,
  startedBy,
  summaryRun,
} from './job-view.ts';
import { CancelJobDialog, JobActions } from './JobActions.tsx';
import { EarlierRunLine, JobDetails, JobResult } from './JobDetails.tsx';
import { JobOutput } from './JobOutput.tsx';
import { JobRunTabs } from './JobRunTabs.tsx';
import {
  jobAction,
  jobIssueText,
  jobSubject,
  stateBadge,
} from './jobs-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useProject } from './project-param.ts';
import { useTabItem } from './tab-title.ts';
import { useNow } from './use-now.ts';
import './jobs.css';
import './job-page.css';

export interface JobPageProps {
  loadJob: LoadJob;
  loadRunEvents: LoadRunEvents;
  cancelJob: JobAction;
  rerunJob: JobAction;
  now?: Date | undefined;
  eventsPollMs?: number | undefined;
}

const LOADING = 'Loading…';

const routerLink: RenderLink = ({ href, ...props }) => (
  <Link to={href} {...props} />
);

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
        {agentLabel(job.agent)} · {job.projectName} · {startedBy(job)} ·{' '}
        <time dateTime={job.createdAt} title={formatDateTime(job.createdAt)}>
          {formatActivity(job.createdAt, now)}
        </time>
      </span>
    </span>
  );
}

function OutputBlock({
  job,
  runs,
  loadRunEvents,
  eventsPollMs,
}: {
  job: Job;
  runs: readonly JobRunItem[];
  loadRunEvents: LoadRunEvents;
  eventsPollMs: number | undefined;
}): ReactElement {
  const headingId = useId();
  const panelId = useId();
  const tabs = runTabs(job, runs);
  const [tab, choose] = useRunChoice(tabs);
  const run = tab?.run;
  const earlier = run !== undefined && run !== summaryRun(job, runs);
  const output = useRunEvents(loadRunEvents, job.id, run?.id, eventsPollMs);
  const idOf = (attempt: number) => `${panelId}-tab-${String(attempt)}`;
  const withTabs = tabs.length >= 2 && tab !== undefined;
  return (
    <section
      className="fd-panel fd-job-output-block"
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="fd-panel-heading fd-job-output-heading">
        Output
      </h2>
      {withTabs && (
        <JobRunTabs
          tabs={tabs}
          selected={tab.attempt}
          idOf={idOf}
          panelId={panelId}
          onSelect={choose}
        />
      )}
      <div
        id={panelId}
        {...(withTabs
          ? { role: 'tabpanel', 'aria-labelledby': idOf(tab.attempt) }
          : {})}
      >
        {earlier && <EarlierRunLine run={run} renderLink={routerLink} />}
        <JobOutput
          key={`${String(job.id)}:${String(tab?.attempt)}`}
          lines={output.lines}
          dropped={output.dropped}
          total={output.total}
          empty={
            run === undefined || output.loaded
              ? emptyOutput(job, run)
              : undefined
          }
          labelledBy={headingId}
        />
      </div>
    </section>
  );
}

function JobContent({
  job,
  runs,
  props,
  state,
  project,
}: {
  job: Job;
  runs: JobRunItem[];
  props: JobPageProps;
  state: ReturnType<typeof useJob>;
  project: string | undefined;
}): ReactElement {
  const now = useNow(props.now);
  useTabItem(jobSubject(job));
  const actions = useJobActions(
    job,
    { cancel: props.cancelJob, rerun: props.rerunJob },
    state,
  );
  return (
    <div className="fd-job-page">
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
        renderLink={routerLink}
      />
      <JobDetails
        job={job}
        runs={runs}
        now={props.now}
        renderLink={routerLink}
      />
      <JobResult job={job} />
      <OutputBlock
        job={job}
        runs={runs}
        loadRunEvents={props.loadRunEvents}
        eventsPollMs={props.eventsPollMs}
      />
      {actions.confirming && (
        <CancelJobDialog
          busy={actions.busy === 'cancel'}
          onKeep={actions.keep}
          onConfirm={actions.confirm}
        />
      )}
    </div>
  );
}

export function JobPage(props: JobPageProps): ReactElement {
  const { id: param } = useParams();
  const id = jobIdOf(param);
  const project = useProject();
  const state = useJob(props.loadJob, id);
  const { view } = state;
  if (id === undefined || view?.status !== 'ok') {
    const text =
      id === undefined || view?.status === 'not-found'
        ? JOB_NOT_FOUND
        : view === undefined
          ? LOADING
          : UNREACHABLE_MESSAGE;
    return (
      <div className="fd-job-page">
        <Link className="fd-back" to={backHref(project)}>
          ← {BACK_LABEL}
        </Link>
        <StatusLine>{text}</StatusLine>
      </div>
    );
  }
  return (
    <JobContent
      key={view.job.id}
      job={view.job}
      runs={view.runs}
      props={props}
      state={state}
      project={project}
    />
  );
}

export interface JobSources {
  loadJob?: LoadJob | undefined;
  loadRunEvents?: LoadRunEvents | undefined;
  cancelJob?: JobAction | undefined;
  rerunJob?: JobAction | undefined;
}

export function jobRoute({
  loadJob,
  loadRunEvents,
  cancelJob,
  rerunJob,
}: JobSources): ReactElement | undefined {
  if (
    loadJob === undefined ||
    loadRunEvents === undefined ||
    cancelJob === undefined ||
    rerunJob === undefined
  ) {
    return undefined;
  }
  return (
    <Route
      path="jobs/:id"
      element={
        <JobPage
          loadJob={loadJob}
          loadRunEvents={loadRunEvents}
          cancelJob={cancelJob}
          rerunJob={rerunJob}
        />
      }
    />
  );
}
