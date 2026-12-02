import { type ReactElement, useRef } from 'react';
import { Route, useSearchParams } from 'react-router';
import { JOB_LIST_LIMIT } from '../runners/job-types.ts';
import { FilterPills } from './components/FilterPills.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { projectColors } from './design/palette.ts';
import {
  type JobFilter,
  type JobsQuery,
  type JobsView,
  type LoadJobs,
  STATE_PARAM,
  stateOf,
} from './jobs-api.ts';
import {
  ALL_STATES,
  JOBS_TITLE,
  LIMIT_LINE,
  NO_JOB,
  NO_JOB_HINT,
  NO_JOB_IN_STATE,
  type StateChoice,
  jobsRefreshSeconds,
  jobsSummary,
  queueLine,
  stateOptions,
} from './jobs-view.ts';
import { JobsTable } from './JobsTable.tsx';
import { useProjectOptions } from './layout-outlet.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { projectOf } from './project-param.ts';
import { useRefreshing } from './skills-api.ts';
import './jobs.css';

export interface JobsPageProps {
  loadJobs: LoadJobs;
  now?: Date | undefined;
}

const LOADING = 'Loading…';

function useJobsQuery(): [JobsQuery, (state: JobFilter | undefined) => void] {
  const [params, setParams] = useSearchParams();
  const query = { project: projectOf(params), state: stateOf(params) };
  return [
    query,
    (state) => {
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (state === undefined) next.delete(STATE_PARAM);
        else next.set(STATE_PARAM, state);
        return next;
      });
    },
  ];
}

function useJobs(query: JobsQuery, load: LoadJobs): JobsView | undefined {
  const shown = useRef<string>(undefined);
  const key = JSON.stringify(query);
  const view = useRefreshing(
    key,
    async () => {
      const next = await load(query);
      if (next === undefined) return undefined;
      if (next.status === 'unreachable' && shown.current === key) {
        return undefined;
      }
      shown.current = next.status === 'ok' ? key : undefined;
      return { ...next, refreshSeconds: jobsRefreshSeconds(next) };
    },
    'jobs',
  );
  return view;
}

function QueueLine({
  view,
  now,
}: {
  view: JobsView | undefined;
  now: Date;
}): ReactElement {
  const line = view?.status === 'ok' ? queueLine(view.queue, now) : undefined;
  return (
    <p className="fd-jobs-queue" aria-hidden={line === undefined || undefined}>
      {line ?? ' '}
    </p>
  );
}

function JobsContent({
  view,
  project,
  now,
  colorOf,
}: {
  view: JobsView | undefined;
  project: string | undefined;
  now: Date;
  colorOf: (jobs: JobsView & { status: 'ok' }) => (slug: string) => string;
}): ReactElement {
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (view.counts.all === 0) {
    return (
      <div className="fd-jobs-empty">
        <StatusLine>{NO_JOB}</StatusLine>
        <p className="fd-jobs-limit">{NO_JOB_HINT}</p>
      </div>
    );
  }
  if (view.jobs.length === 0) return <StatusLine>{NO_JOB_IN_STATE}</StatusLine>;
  return (
    <>
      <JobsTable
        jobs={view.jobs}
        project={project}
        projectColor={project === undefined ? colorOf(view) : undefined}
        now={now}
      />
      {view.jobs.length >= JOB_LIST_LIMIT && (
        <p className="fd-jobs-limit">{LIMIT_LINE}</p>
      )}
    </>
  );
}

export function JobsPage({
  loadJobs,
  now: fixedNow,
}: JobsPageProps): ReactElement {
  const now = fixedNow ?? new Date();
  const [query, setState] = useJobsQuery();
  const view = useJobs(query, loadJobs);
  const options = useProjectOptions();
  const counts = view?.status === 'ok' ? view.counts : undefined;
  const colorOf = (list: JobsView & { status: 'ok' }) => {
    const colors = projectColors([
      ...options.map(({ project }) => project),
      ...list.jobs.map(({ project }) => project),
    ]);
    return (slug: string) => colors.get(slug) ?? 'var(--fd-muted)';
  };
  return (
    <div className="fd-jobs-page">
      <PageHeader
        title={JOBS_TITLE}
        {...(counts === undefined ? {} : { summary: jobsSummary(counts) })}
        pending={counts === undefined}
        controls={
          <FilterPills<StateChoice>
            label="State"
            options={stateOptions(counts)}
            value={query.state ?? ALL_STATES}
            onChange={(choice) => {
              setState(choice === ALL_STATES ? undefined : choice);
            }}
          />
        }
      />
      <QueueLine view={view} now={now} />
      <JobsContent
        view={view}
        project={query.project}
        now={now}
        colorOf={colorOf}
      />
    </div>
  );
}

export interface JobsSources {
  loadJobs?: LoadJobs | undefined;
}

export function jobsRoute({ loadJobs }: JobsSources): ReactElement | undefined {
  if (loadJobs === undefined) return undefined;
  return <Route path="jobs" element={<JobsPage loadJobs={loadJobs} />} />;
}
