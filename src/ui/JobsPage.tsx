import { type ReactElement, useRef } from 'react';
import { Route, useSearchParams } from 'react-router';
import { GroupedCard, GroupedCardFrame } from './components/GroupedTables.tsx';
import { GroupStrip } from './components/GroupStrip.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { Skeleton, SkeletonSwap } from './components/Skeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import {
  type JobFilter,
  type JobsQuery,
  type JobsView,
  type LoadJobs,
  STATE_PARAM,
  stateOf,
} from './jobs-api.ts';
import {
  JOBS_TITLE,
  NO_JOB,
  NO_JOB_HINT,
  NO_JOB_IN_STATE,
  STATE_HINT,
  jobsRefreshSeconds,
  jobsSummary,
  queueLine,
  stripItems,
} from './jobs-view.ts';
import { JobsTable } from './JobsTable.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { projectOf } from './project-param.ts';
import { type RefreshingState, useRefreshingState } from './skills-api.ts';
import './jobs.css';

export interface JobsPageProps {
  loadJobs: LoadJobs;
  now?: Date | undefined;
}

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

type ShownJobs = JobsView & { query: JobsQuery };

function useJobs(query: JobsQuery, load: LoadJobs): RefreshingState<ShownJobs> {
  const shown = useRef<string>(undefined);
  const key = JSON.stringify(query);
  return useRefreshingState(
    key,
    async () => {
      const next = await load(query);
      if (next === undefined) return undefined;
      if (next.status === 'unreachable' && shown.current === key) {
        return undefined;
      }
      shown.current = next.status === 'ok' ? key : undefined;
      return { ...next, refreshSeconds: jobsRefreshSeconds(next), query };
    },
    'jobs',
  );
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
    <p className="fd-jobs-queue-row">
      {line !== undefined && (
        <span className="fd-jobs-queue">
          <span aria-hidden="true" className="fd-jobs-queue-dot" />
          {line}
        </span>
      )}
      <span className="fd-jobs-hint">{STATE_HINT}</span>
    </p>
  );
}

function JobsContent({
  view,
  previous,
  now,
}: {
  view: ShownJobs;
  previous: ShownJobs | undefined;
  now: Date;
}): ReactElement {
  return (
    <GroupedCard label={JOBS_TITLE} look="plain">
      <JobsCardContent view={view} previous={previous} now={now} />
    </GroupedCard>
  );
}

function JobsCardContent({
  view,
  previous,
  now,
}: {
  view: ShownJobs;
  previous: ShownJobs | undefined;
  now: Date;
}): ReactElement {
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
  const { project, state } = view.query;
  return (
    <JobsTable
      jobs={view.jobs}
      counts={view.counts}
      selected={state ?? null}
      project={project}
      showProject={project === undefined}
      now={now}
      previous={previous?.status === 'ok' ? previous.jobs : undefined}
    />
  );
}

const SKELETON_ROWS = 2;
const SKELETON_CARDS = 2;
const SKELETON_COLUMNS = ['38%', '10%', '12%', '10%', '10%'] as const;

function SkeletonHeading(): ReactElement {
  return (
    <div aria-hidden="true" className="fd-jobs-skeleton-heading">
      <Skeleton.Line width="9rem" />
    </div>
  );
}

function JobsSkeleton(): ReactElement {
  return (
    <GroupedCardFrame look="plain">
      <Skeleton>
        <div className="fd-jobs-skeleton-group">
          <SkeletonHeading />
          <div className="fd-jobs-skeleton-cards">
            {Array.from({ length: SKELETON_CARDS }, (_, card) => (
              <Skeleton.Card key={card} height="116px" />
            ))}
          </div>
        </div>
        <div className="fd-jobs-skeleton-group">
          <SkeletonHeading />
          {Array.from({ length: SKELETON_ROWS }, (_, row) => (
            <Skeleton.Row key={row} columns={SKELETON_COLUMNS} />
          ))}
        </div>
      </Skeleton>
    </GroupedCardFrame>
  );
}

export function JobsPage({
  loadJobs,
  now: fixedNow,
}: JobsPageProps): ReactElement {
  const now = fixedNow ?? new Date();
  const [query, setState] = useJobsQuery();
  const { response: view, reloading, previous } = useJobs(query, loadJobs);
  const counts = view?.status === 'ok' ? view.counts : undefined;
  return (
    <div className="fd-jobs-page">
      <PageHeader
        title={JOBS_TITLE}
        {...(counts === undefined
          ? view === undefined
            ? { summary: <Skeleton.Text width="11rem" /> }
            : {}
          : { summary: jobsSummary(counts) })}
        pending={counts === undefined}
        reloading={reloading}
      >
        <GroupStrip
          label="States"
          items={stripItems(counts)}
          value={query.state ?? null}
          pending={view === undefined}
          onChange={(group) => {
            setState(group ?? undefined);
          }}
        />
        <QueueLine view={view} now={now} />
      </PageHeader>
      <ReloadVeil reloading={reloading} stack>
        <SkeletonSwap ready={view !== undefined} skeleton={<JobsSkeleton />}>
          {view !== undefined && (
            <JobsContent view={view} previous={previous} now={now} />
          )}
        </SkeletonSwap>
      </ReloadVeil>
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
