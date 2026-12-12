import type { ReactElement } from 'react';
import type { Period } from '../overview/types.ts';
import type {
  AutonomyResponse,
  AutonomyStats,
  FlowResponse,
  QualityResponse,
  QualityStats,
} from '../stats/types.ts';
import type { RenderLink } from './components/link.ts';
import { Panel } from './components/Panel.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import { StatMeter } from './components/StatMeter.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { TrendBars } from './components/TrendBars.tsx';
import { mergedCaption } from './merged-caption.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { FIGURE_HELP, MERGED_NOUN, REPORTED_NOUN } from './stats-help.ts';
import {
  autonomyFigures,
  comparer,
  mergedBuckets,
  mergedTitle,
  qualityFigures,
  wholePercent,
} from './stats-view.ts';
import './overview-page.css';

export interface OverviewHealthProps {
  autonomy: AutonomyResponse | undefined;
  quality: QualityResponse | undefined;
  flow: FlowResponse | undefined;
  period: Period;
  statsHref: string;
  now: Date;
  renderLink?: RenderLink;
}

function Figures({
  autonomy,
  quality,
  period,
}: {
  autonomy: AutonomyStats;
  quality: QualityStats;
  period: Period;
}): ReactElement {
  const compare = comparer(period);
  const merged = autonomyFigures(autonomy.current);
  const mergedBefore =
    autonomy.previous === undefined
      ? undefined
      : autonomyFigures(autonomy.previous);
  const first = qualityFigures(quality.current);
  const firstBefore =
    quality.previous === undefined
      ? undefined
      : qualityFigures(quality.previous);
  return (
    <>
      <StatMeter
        label="Merged without a person"
        help={FIGURE_HELP['Merged without a person']}
        value={merged.withoutPerson}
        format={wholePercent}
        kind="share"
        n={autonomy.current.merged}
        noun={MERGED_NOUN}
        better="higher"
        {...compare(mergedBefore?.withoutPerson, autonomy.previous?.merged)}
      />
      <StatMeter
        label="Right the first time"
        help={FIGURE_HELP['Right the first time']}
        value={first.firstTime}
        format={wholePercent}
        kind="share"
        n={quality.current.mergedWithReport}
        noun={REPORTED_NOUN}
        better="higher"
        {...compare(firstBefore?.firstTime, quality.previous?.mergedWithReport)}
      />
    </>
  );
}

const SKELETON_METERS = ['1', '2'];

export function HealthSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-overview-health">
        {SKELETON_METERS.map((key) => (
          <div key={key} className="fd-stat-meter">
            <Skeleton.Line width="70%" />
            <Skeleton.Bar />
            <Skeleton.Line width="45%" />
          </div>
        ))}
        <div className="fd-overview-health-trend">
          <Skeleton.Card height="98px" />
        </div>
      </div>
    </Skeleton>
  );
}

function Content({
  autonomy,
  quality,
  flow,
  period,
  now,
}: Omit<OverviewHealthProps, 'statsHref' | 'renderLink'>): ReactElement {
  const responses = [autonomy, quality, flow];
  if (responses.some((response) => response?.status === 'unreachable')) {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (
    autonomy?.status !== 'ok' ||
    quality?.status !== 'ok' ||
    flow?.status !== 'ok'
  ) {
    return <HealthSkeleton />;
  }
  const title = mergedTitle(flow.flow.unit);
  const buckets = mergedBuckets(flow.flow, now);
  return (
    <div className="fd-overview-health">
      <Figures
        autonomy={autonomy.autonomy}
        quality={quality.quality}
        period={period}
      />
      <div className="fd-overview-health-trend">
        <TrendBars
          label={title}
          buckets={buckets}
          scale="count"
          color="var(--fd-stage-merged)"
          height={64}
        />
        <p className="fd-overview-health-caption">
          {mergedCaption(flow.flow.unit, buckets)}
        </p>
      </div>
    </div>
  );
}

export function OverviewHealth({
  statsHref,
  renderLink,
  ...props
}: OverviewHealthProps): ReactElement {
  return (
    <Panel
      heading="Health"
      link={{ label: 'Stats', href: statsHref }}
      {...(renderLink === undefined ? {} : { renderLink })}
    >
      <Content {...props} />
    </Panel>
  );
}
