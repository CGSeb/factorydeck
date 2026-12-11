import type { ReactElement } from 'react';
import type { Period } from '../overview/types.ts';
import type { QualityResponse, QualityStats } from '../stats/types.ts';
import { Panel } from './components/Panel.tsx';
import { ScoreHistogram } from './components/ScoreHistogram.tsx';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { StatFigure } from './components/StatFigure.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { TrendBars } from './components/TrendBars.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  FIGURE_HELP,
  MERGED_NOUN,
  PALE_BARS_NOTE,
  REPORTED_NOUN,
} from './stats-help.ts';
import {
  comparer,
  oneDecimal,
  qualityBuckets,
  qualityFigures,
  signedPoints,
  trendTitle,
  wholePercent,
} from './stats-view.ts';
import { StatsPanelSkeleton } from './StatsPanelSkeleton.tsx';
import { StatsSection } from './StatsSection.tsx';
import './stats-page.css';

const QUALITY_TREND_BASE = 'Right the first time';
const HISTOGRAM_TITLE = 'First serenity score';
const REVIEWED_NOUN = {
  one: 'merged issue reviewed twice or more',
  other: 'merged issues reviewed twice or more',
};

function QualityFiguresRow({
  quality,
  period,
}: {
  quality: QualityStats;
  period: Period;
}): ReactElement {
  const { current, previous } = quality;
  const now = qualityFigures(current);
  const before = previous === undefined ? undefined : qualityFigures(previous);
  const compare = comparer(period);
  return (
    <div className="fd-stats-figures">
      <StatFigure
        label="Right the first time"
        help={FIGURE_HELP['Right the first time']}
        value={now.firstTime}
        format={wholePercent}
        kind="share"
        n={current.mergedWithReport}
        noun={REPORTED_NOUN}
        better="higher"
        {...compare(before?.firstTime, previous?.mergedWithReport)}
      />
      <StatFigure
        label="Review rounds"
        help={FIGURE_HELP['Review rounds']}
        value={now.rounds}
        format={oneDecimal}
        kind="amount"
        n={current.roundsCount}
        noun={MERGED_NOUN}
        better="lower"
        {...compare(before?.rounds, previous?.roundsCount)}
      />
      <StatFigure
        label="Score gain"
        help={FIGURE_HELP['Score gain']}
        value={now.gain}
        format={signedPoints}
        kind="points"
        n={current.gainCount}
        noun={REVIEWED_NOUN}
        better="higher"
        {...compare(before?.gain, previous?.gainCount)}
      />
    </div>
  );
}

function QualityContent({
  response,
  period,
  now,
}: {
  response: QualityResponse | undefined;
  period: Period;
  now: Date;
}): ReactElement {
  if (response === undefined) return <StatsPanelSkeleton tiles={3} />;
  if (response.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  const { quality } = response;
  const trend = trendTitle(QUALITY_TREND_BASE, quality.unit);
  return (
    <div className="fd-stats-quality">
      <QualityFiguresRow quality={quality} period={period} />
      <StatsSection title={trend}>
        <TrendBars
          label={trend}
          buckets={qualityBuckets(quality, now)}
          scale="share"
          color="var(--fd-stage-merged)"
          height={64}
          smallSampleNote={PALE_BARS_NOTE}
        />
      </StatsSection>
      <StatsSection title={HISTOGRAM_TITLE}>
        <ScoreHistogram
          label={HISTOGRAM_TITLE}
          reports={quality.firstReports}
        />
      </StatsSection>
    </div>
  );
}

export function StatsQualityPanel({
  response,
  period,
  now = new Date(),
}: {
  response: QualityResponse | undefined;
  period: Period;
  now?: Date | undefined;
}): ReactElement {
  return (
    <Panel heading="Quality">
      <SkeletonSwap
        ready={response !== undefined}
        skeleton={<StatsPanelSkeleton tiles={3} />}
      >
        <QualityContent response={response} period={period} now={now} />
      </SkeletonSwap>
    </Panel>
  );
}
