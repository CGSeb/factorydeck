import type { ReactElement } from 'react';
import type { Period } from '../overview/types.ts';
import type { JobStats, JobStatsResponse } from '../stats/types.ts';
import { CountBars } from './components/CountBars.tsx';
import { Panel } from './components/Panel.tsx';
import { StackBars } from './components/StackBars.tsx';
import { StatFigure } from './components/StatFigure.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { isEnough } from './components/stats-math.ts';
import { formatElapsed } from './format.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useRefreshing, useSkillFilters } from './skills-api.ts';
import { useStatsHeader } from './stats-header.ts';
import { JOB_HELP } from './stats-help.ts';
import type { LoadJobStats } from './stats-api.ts';
import {
  FAILED_RUN_NOUN,
  JOB_NOUN,
  RUN_NOUN,
  causeRows,
  deliveryFigures,
  jobFigures,
  jobsSummary,
  runBuckets,
  runsEnded,
} from './stats-jobs-view.ts';
import { comparer, wholePercent } from './stats-view.ts';
import { KindsTable, NOT_ENOUGH, RunnersTable } from './StatsJobsTables.tsx';
import { StatsSection } from './StatsSection.tsx';

const NO_RUN = 'No run ended in this period.';
const SERIES = [
  { label: 'Finished', color: 'var(--fd-stage-merged)' },
  { label: 'Failed', color: 'var(--fd-danger)' },
  { label: 'Cancelled', color: 'var(--fd-muted)' },
] as const;

function RunFigures({
  jobs,
  period,
}: {
  jobs: JobStats;
  period: Period;
}): ReactElement {
  const now = jobFigures(jobs.current);
  const before =
    jobs.previous === undefined ? undefined : jobFigures(jobs.previous);
  const compare = comparer(period);
  return (
    <>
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
    </>
  );
}

function DeliveryFigures({
  jobs,
  period,
}: {
  jobs: JobStats;
  period: Period;
}): ReactElement {
  const delivery = deliveryFigures(jobs.delivered.current, jobs.oneRun.current);
  const earlier =
    jobs.delivered.previous === undefined || jobs.oneRun.previous === undefined
      ? undefined
      : deliveryFigures(jobs.delivered.previous, jobs.oneRun.previous);
  const compare = comparer(period);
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
  return (
    <div className="fd-stats-figures">
      <RunFigures jobs={jobs} period={period} />
      <DeliveryFigures jobs={jobs} period={period} />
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
  if (runsEnded(jobs.current) === 0) return <StatusLine>{NO_RUN}</StatusLine>;
  const trend = `Runs by ${jobs.unit}`;
  return (
    <div className="fd-stats-jobs">
      <FiguresRow jobs={jobs} period={period} />
      <StatsSection title={trend}>
        <StackBars
          label={trend}
          series={SERIES}
          buckets={runBuckets(jobs, now)}
          height={64}
        />
      </StatsSection>
      <StatsSection title="Why runs fail">
        <Causes jobs={jobs} />
      </StatsSection>
      <StatsSection title="By kind">
        <KindsTable jobs={jobs} />
      </StatsSection>
      <StatsSection title="Runners">
        <RunnersTable jobs={jobs} />
      </StatsSection>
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
  if (response === undefined) return <StatusLine>Loading…</StatusLine>;
  if (response.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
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
  const response = useRefreshing(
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
  });
  return (
    <div className="fd-stats-jobs-page">
      <Panel heading="Jobs">
        <JobsContent response={response} period={filters.period} now={now} />
      </Panel>
    </div>
  );
}
