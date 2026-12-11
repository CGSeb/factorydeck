import { type ReactElement, useId } from 'react';
import { Link, Route, useParams } from 'react-router';
import type { RenderLink } from './components/link.ts';
import { JobHeader } from './JobHeader.tsx';
import { JobSkeleton } from './JobSkeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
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
  jobIdOf,
  type RunTab,
  runTabs,
  summaryRun,
} from './job-view.ts';
import { CancelJobDialog } from './JobActions.tsx';
import { EarlierRunLine, JobResult } from './JobDetails.tsx';
import { JobOutput } from './JobOutput.tsx';
import { JobRunTabs } from './JobRunTabs.tsx';
import { jobSubject } from './jobs-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useProject } from './project-param.ts';
import { useTabItem } from './tab-title.ts';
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

const routerLink: RenderLink = ({ href, ...props }) => (
  <Link to={href} {...props} />
);

function OutputHead({
  headingId,
  panelId,
  idOf,
  tabs,
  selected,
  choose,
}: {
  headingId: string;
  panelId: string;
  idOf: (attempt: number) => string;
  tabs: readonly RunTab[];
  selected: number | undefined;
  choose: (tab: RunTab) => void;
}): ReactElement {
  return (
    <div className="fd-job-output-head">
      <h2 id={headingId} className="fd-panel-heading fd-job-output-heading">
        Output
      </h2>
      {selected !== undefined && (
        <JobRunTabs
          tabs={tabs}
          selected={selected}
          idOf={idOf}
          panelId={panelId}
          onSelect={choose}
        />
      )}
    </div>
  );
}

function OutputBlock({
  job,
  runs,
  tabs,
  tab,
  choose,
  loadRunEvents,
  eventsPollMs,
}: {
  job: Job;
  runs: readonly JobRunItem[];
  tabs: readonly RunTab[];
  tab: RunTab | undefined;
  choose: (tab: RunTab) => void;
  loadRunEvents: LoadRunEvents;
  eventsPollMs: number | undefined;
}): ReactElement {
  const headingId = useId();
  const panelId = useId();
  const idOf = (attempt: number) => `${panelId}-tab-${String(attempt)}`;
  const withTabs = tabs.length >= 2 && tab !== undefined;
  const run = tab?.run;
  const earlier = run !== undefined && run !== summaryRun(job, runs);
  const output = useRunEvents(loadRunEvents, job.id, run?.id, eventsPollMs);
  return (
    <section
      className="fd-panel fd-job-output-block"
      aria-labelledby={headingId}
    >
      <OutputHead
        headingId={headingId}
        panelId={panelId}
        idOf={idOf}
        tabs={tabs}
        selected={withTabs ? tab.attempt : undefined}
        choose={choose}
      />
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
  useTabItem(jobSubject(job));
  const actions = useJobActions(
    job,
    { cancel: props.cancelJob, rerun: props.rerunJob },
    state,
  );
  const tabs = runTabs(job, runs);
  const [tab, choose] = useRunChoice(tabs);
  return (
    <div className="fd-job-page">
      <JobHeader
        job={job}
        runs={runs}
        run={tab?.run}
        fixedNow={props.now}
        project={project}
        actions={actions}
      />
      <JobResult job={job} />
      <OutputBlock
        job={job}
        runs={runs}
        tabs={tabs}
        tab={tab}
        choose={choose}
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
  if (id !== undefined && view === undefined) {
    return <JobSkeleton project={project} />;
  }
  if (id === undefined || view?.status !== 'ok') {
    const text =
      id === undefined || view?.status === 'not-found'
        ? JOB_NOT_FOUND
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
