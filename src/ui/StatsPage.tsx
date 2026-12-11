import type { ReactElement } from 'react';
import type { Period } from '../overview/types.ts';
import type { AutonomyResponse, AutonomyStats } from '../stats/types.ts';
import { CountBars } from './components/CountBars.tsx';
import { Panel } from './components/Panel.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { StatFigure } from './components/StatFigure.tsx';
import { FIGURE_HELP, MERGED_NOUN, PALE_BARS_NOTE } from './stats-help.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { StatsMergesBar } from './StatsMergesBar.tsx';
import { StatsPanelSkeleton } from './StatsPanelSkeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { TrendBars } from './components/TrendBars.tsx';
import { formatElapsed } from './format.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { KIND_PARAM, useKindParam } from './kind-filter.ts';
import { KindFilterSlot } from './KindFilterSlot.tsx';
import { useSkillFilters } from './skills-api.ts';
import { useStatsHeader } from './stats-header.ts';
import {
  type StatsData,
  type StatsLoaders,
  showsBugsPanel,
  useStatsData,
} from './stats-loading.ts';
import {
  autonomyFigures,
  autonomySummary,
  comparer,
  autonomyBuckets,
  reasonRows,
  roundsLine,
  trendTitle,
  waitingNote,
  wholePercent,
} from './stats-view.ts';
import { StatsBugsPanel } from './StatsBugsPanel.tsx';
import { StatsFlowPanel } from './StatsFlowPanel.tsx';
import { StatsQualityPanel } from './StatsQualityPanel.tsx';
import type { IssueKind } from '../git-host/kind.ts';
import { StatsSection } from './StatsSection.tsx';
import './stats-page.css';

export interface StatsPageProps extends StatsLoaders {
  now?: Date | undefined;
}

const TREND_BASE = 'Merged without a person';
const REASONS_TITLE = 'Why a person stepped in';
const ANSWERED_NOUN = { one: 'answered stop', other: 'answered stops' };
const HELPED_NOUN = {
  one: 'merged issue helped by a person',
  other: 'merged issues helped by a person',
};

function Figures({
  autonomy,
  period,
}: {
  autonomy: AutonomyStats;
  period: Period;
}): ReactElement {
  const { current, previous } = autonomy;
  const now = autonomyFigures(current);
  const before = previous === undefined ? undefined : autonomyFigures(previous);
  const compare = comparer(period);
  const note = waitingNote(autonomy.waitingNow);
  return (
    <div className="fd-stats-figures">
      <StatFigure
        label="Merged without a person"
        help={FIGURE_HELP['Merged without a person']}
        value={now.withoutPerson}
        format={wholePercent}
        kind="share"
        n={current.merged}
        noun={MERGED_NOUN}
        better="higher"
        {...compare(before?.withoutPerson, previous?.merged)}
      />
      <StatFigure
        label="Spec questions"
        help={FIGURE_HELP['Spec questions']}
        value={now.specQuestions}
        format={wholePercent}
        kind="share"
        n={current.merged}
        noun={MERGED_NOUN}
        better="lower"
        {...compare(before?.specQuestions, previous?.merged)}
      />
      <StatFigure
        label="Waiting for a person"
        help={FIGURE_HELP['Waiting for a person']}
        value={now.waiting}
        format={formatElapsed}
        kind="amount"
        n={current.stopWaitsMs.length}
        noun={ANSWERED_NOUN}
        better="lower"
        {...compare(before?.waiting, previous?.stopWaitsMs.length)}
        sampleNote={note}
      />
    </div>
  );
}

function AutonomyContent({
  response,
  period,
  now,
}: {
  response: AutonomyResponse | undefined;
  period: Period;
  now: Date;
}): ReactElement {
  if (response === undefined) return <StatsPanelSkeleton tiles={3} />;
  if (response.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  const { autonomy } = response;
  const trend = trendTitle(TREND_BASE, autonomy.unit);
  return (
    <div className="fd-stats-autonomy">
      <Figures autonomy={autonomy} period={period} />
      <StatsSection title={trend}>
        <TrendBars
          label={trend}
          buckets={autonomyBuckets(autonomy, now)}
          scale="share"
          color="var(--fd-stage-merged)"
          height={64}
          smallSampleNote={PALE_BARS_NOTE}
        />
      </StatsSection>
      <StatsSection title={REASONS_TITLE}>
        {autonomy.reasons.total === 0 ? (
          <p className="fd-stats-note">No person had to step in.</p>
        ) : (
          <>
            <CountBars
              rows={reasonRows(autonomy.reasons)}
              total={autonomy.reasons.total}
              noun={HELPED_NOUN}
            />
            <p className="fd-stats-rounds">{roundsLine(autonomy.reasons)}</p>
          </>
        )}
      </StatsSection>
    </div>
  );
}
function useDeliveryHeader(
  data: StatsData,
  setKind: (kind: IssueKind | null) => void,
): void {
  const { autonomy: response, bugs, kind } = data;
  const counts = response?.status === 'ok' ? response.autonomy.current : null;
  const filtered =
    bugs === undefined || (bugs.status === 'ok' && bugs.bugs.bugTickets);
  useStatsHeader({
    summary: counts === null ? undefined : autonomySummary(counts),
    pending: response === undefined,
    reloading: data.reloading,
    controls: filtered ? (
      <KindFilterSlot
        kinds={bugs?.status === 'ok' ? bugs.bugs.kinds : undefined}
        value={kind}
        onChange={setKind}
      />
    ) : undefined,
    below:
      counts === null && response !== undefined ? undefined : (
        <StatsMergesBar counts={counts ?? undefined} />
      ),
  });
}

export function StatsPage({
  now = new Date(),
  ...loaders
}: StatsPageProps): ReactElement {
  const [filters] = useSkillFilters([KIND_PARAM]);
  const [wanted, setKind] = useKindParam();
  const data = useStatsData(loaders, filters, wanted);
  const { autonomy: response, quality, flow, bugs, kind } = data;
  useDeliveryHeader(data, setKind);
  return (
    <ReloadVeil reloading={data.reloading}>
      <div className="fd-stats-delivery">
        <div className="fd-stats-pair">
          <Panel heading="Autonomy">
            <SkeletonSwap
              ready={response !== undefined}
              skeleton={<StatsPanelSkeleton tiles={3} />}
            >
              <AutonomyContent
                response={response}
                period={filters.period}
                now={now}
              />
            </SkeletonSwap>
          </Panel>
          <StatsQualityPanel
            response={quality}
            period={filters.period}
            now={now}
          />
        </div>
        <StatsFlowPanel
          response={flow}
          period={filters.period}
          now={now}
          kind={kind}
        />
        {showsBugsPanel(data) && (
          <StatsBugsPanel response={bugs} period={filters.period} now={now} />
        )}
      </div>
    </ReloadVeil>
  );
}
