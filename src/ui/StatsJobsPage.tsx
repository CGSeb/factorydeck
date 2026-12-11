import type { ReactElement } from 'react';
import type { Period } from '../overview/types.ts';
import type { JobStats, JobStatsResponse } from '../stats/types.ts';
import { CountBars } from './components/CountBars.tsx';
import { Panel } from './components/Panel.tsx';
import { StackBars } from './components/StackBars.tsx';
import { StatFigure } from './components/StatFigure.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { countText, isEnough } from './components/stats-math.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { StatsJobsSkeleton } from './StatsPanelSkeleton.tsx';
import { formatElapsed, formatTokens } from './format.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useRefreshingState, useSkillFilters } from './skills-api.ts';
import { useStatsHeader } from './stats-header.ts';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { JOB_HELP } from './stats-help.ts';
import type { LoadJobStats } from './stats-api.ts';
import {
  FAILED_RUN_NOUN,
  JOB_NOUN,
  NOT_ENOUGH,
  RUN_NOUN,
  causeRows,
  deliveryFigures,
  jobFigures,
  jobsSummary,
  runBuckets,
  runsEnded,
} from './stats-jobs-view.ts';
import { comparer, wholePercent } from './stats-view.ts';
import { KindsTable, RunnersTable } from './StatsJobsTables.tsx';

const NO_RUN = 'No run ended in this period.';
const SERIES = [
  { label: 'Finished', color: 'var(--fd-stage-merged)' },
  { label: 'Failed', color: 'var(--fd-danger)' },
  { label: 'Cancelled', color: 'var(--fd-muted)' },
] as const;

type Compare = ReturnType<typeof comparer>;

interface FigureProps {
  jobs: JobStats;
  compare: Compare;
}

function FinishedFigure({ jobs, compare }: FigureProps): ReactElement {
  const now = jobFigures(jobs.current);
  const before =
    jobs.previous === undefined ? undefined : jobFigures(jobs.previous);
  return (
    <StatFigure
      label="Finished runs"
      help={JOB_HELP['Finished runs']}
      value={now.finished}
      format={wholePercent}
      kind="share"
      n={now.settled}
      noun={RUN_NOUN}
      better="higher"
      {...compare(before?.finished, before?.settled)}
    />
  );
}

function DurationFigure({ jobs, compare }: FigureProps): ReactElement {
  const now = jobFigures(jobs.current);
  const before =
    jobs.previous === undefined ? undefined : jobFigures(jobs.previous);
  return (
    <StatFigure
      label="Run duration"
      help={JOB_HELP['Run duration']}
      value={now.median}
      format={formatElapsed}
      kind="amount"
      n={now.timed}
      noun={RUN_NOUN}
      better="lower"
      {...(now.p90 !== null && isEnough(now.timed)
        ? { note: `p90 ${formatElapsed(now.p90)}` }
        : {})}
      {...compare(before?.median, before?.timed)}
    />
  );
}

function QueueFigure({ jobs, compare }: FigureProps): ReactElement {
  const { value, p90, n, previous } = jobs.queueTime;
  return (
    <StatFigure
      label="Time in queue"
      help={JOB_HELP['Time in queue']}
      value={value}
      format={formatElapsed}
      kind="amount"
      n={n}
      noun={RUN_NOUN}
      better="lower"
      {...(p90 !== null && isEnough(n)
        ? { note: `p90 ${formatElapsed(p90)}` }
        : {})}
      {...compare(previous?.value, previous?.n)}
    />
  );
}

function TokensFigure({ jobs, compare }: FigureProps): ReactElement {
  const { value, total, n, previous } = jobs.tokensPerRun;
  return (
    <StatFigure
      label="Tokens per run"
      help={JOB_HELP['Tokens per run']}
      value={value}
      format={formatTokens}
      kind="amount"
      n={n}
      noun={RUN_NOUN}
      better="lower"
      {...(isEnough(n)
        ? { note: `${formatTokens(total)} tokens in total` }
        : {})}
      {...compare(previous?.value, previous?.n)}
    />
  );
}

function DeliveryFigures({ jobs, compare }: FigureProps): ReactElement {
  const delivery = deliveryFigures(jobs.delivered.current, jobs.oneRun.current);
  const earlier =
    jobs.delivered.previous === undefined || jobs.oneRun.previous === undefined
      ? undefined
      : deliveryFigures(jobs.delivered.previous, jobs.oneRun.previous);
  return (
    <>
      <StatFigure
        label="Delivered jobs"
        help={JOB_HELP['Delivered jobs']}
        value={delivery.delivered}
        format={wholePercent}
        kind="share"
        n={delivery.deliveredJobs}
        noun={JOB_NOUN}
        better="higher"
        {...compare(earlier?.delivered, earlier?.deliveredJobs)}
      />
      <StatFigure
        label="Done in one run"
        help={JOB_HELP['Done in one run']}
        value={delivery.oneRun}
        format={wholePercent}
        kind="share"
        n={delivery.oneRunJobs}
        noun={JOB_NOUN}
        better="higher"
        {...compare(earlier?.oneRun, earlier?.oneRunJobs)}
      />
    </>
  );
}

function FiguresRow({
  jobs,
  period,
}: {
  jobs: JobStats;
  period: Period;
}): ReactElement {
  const compare = comparer(period);
  return (
    <div className="fd-stats-figures">
      <FinishedFigure jobs={jobs} compare={compare} />
      <DurationFigure jobs={jobs} compare={compare} />
      <QueueFigure jobs={jobs} compare={compare} />
      <TokensFigure jobs={jobs} compare={compare} />
      <DeliveryFigures jobs={jobs} compare={compare} />
    </div>
  );
}

function Causes({ jobs }: { jobs: JobStats }): ReactElement {
  const failed = jobs.current.failed;
  if (!isEnough(failed)) return <p className="fd-stats-note">{NOT_ENOUGH}</p>;
  return (
    <CountBars
      rows={causeRows(jobs.causes)}
      total={failed}
      noun={FAILED_RUN_NOUN}
    />
  );
}

function JobsBody({
  jobs,
  period,
  now,
}: {
  jobs: JobStats;
  period: Period;
  now: Date;
}): ReactElement {
  if (runsEnded(jobs.current) === 0) {
    return (
      <Panel>
        <StatusLine>{NO_RUN}</StatusLine>
      </Panel>
    );
  }
  const trend = `Runs by ${jobs.unit}`;
  return (
    <div className="fd-stats-jobs">
      <div className="fd-stats-jobs-figures">
        <FiguresRow jobs={jobs} period={period} />
      </div>
      <Panel heading={trend}>
        <StackBars
          label={trend}
          series={SERIES}
          buckets={runBuckets(jobs, now)}
          height={150}
        />
      </Panel>
      <div className="fd-stats-jobs-pair">
        <Panel heading="Why runs fail">
          <p className="fd-stats-panel-sub">
            {countText(jobs.current.failed, FAILED_RUN_NOUN)}
          </p>
          <Causes jobs={jobs} />
        </Panel>
        <Panel heading="By kind">
          <KindsTable jobs={jobs} />
        </Panel>
      </div>
      <Panel heading="Runners">
        <RunnersTable jobs={jobs} />
      </Panel>
    </div>
  );
}

function JobsContent({
  response,
  period,
  now,
}: {
  response: JobStatsResponse | undefined;
  period: Period;
  now: Date;
}): ReactElement {
  if (response === undefined) return <StatsJobsSkeleton />;
  if (response.status === 'unreachable') {
    return (
      <Panel>
        <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
      </Panel>
    );
  }
  return <JobsBody jobs={response.jobs} period={period} now={now} />;
}

export interface StatsJobsPageProps {
  loadJobStats: LoadJobStats;
  now?: Date | undefined;
}

export function StatsJobsPage({
  loadJobStats,
  now = new Date(),
}: StatsJobsPageProps): ReactElement {
  const [filters] = useSkillFilters();
  const { response, reloading } = useRefreshingState(
    JSON.stringify(filters),
    () => loadJobStats(filters),
    'stats-jobs',
  );
  useStatsHeader({
    summary:
      response?.status === 'ok'
        ? jobsSummary(response.jobs.current)
        : undefined,
    pending: response === undefined,
    reloading,
  });
  return (
    <ReloadVeil reloading={reloading}>
      <div className="fd-stats-jobs-page">
        <SkeletonSwap
          ready={response !== undefined}
          skeleton={<StatsJobsSkeleton />}
        >
          <JobsContent response={response} period={filters.period} now={now} />
        </SkeletonSwap>
      </div>
    </ReloadVeil>
  );
}
