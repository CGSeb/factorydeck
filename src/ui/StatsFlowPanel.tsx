import { type ReactElement, type ReactNode, useId } from 'react';
import type { IssueKind } from '../git-host/kind.ts';
import type { Period } from '../overview/types.ts';
import type { FlowResponse, FlowStats } from '../stats/types.ts';
import { Meter } from './components/Meter.tsx';
import { Panel } from './components/Panel.tsx';
import { RangeStrip } from './components/RangeStrip.tsx';
import { SkeletonSwap } from './components/Skeleton.tsx';
import {
  ChangeLine,
  FigureHelp,
  StatFigure,
} from './components/StatFigure.tsx';
import { changeText, countText, isEnough } from './components/stats-math.ts';
import { FIGURE_HELP, MERGED_NOUN, PALE_BARS_NOTE } from './stats-help.ts';
import { StatusLine } from './components/StatusLine.tsx';
import { TrendBars } from './components/TrendBars.tsx';
import { MISSING, formatElapsed, formatTokens } from './format.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { StatsPanelSkeleton } from './StatsPanelSkeleton.tsx';
import { StatsSection } from './StatsSection.tsx';
import {
  type Compared,
  type TokenShares,
  comparer,
  flowFigures,
  mergedBuckets,
  mergedTitle,
  stripItems,
  tokenShares,
  wholePercent,
} from './stats-view.ts';

const NOT_ENOUGH = 'Not enough data';
const WORKED_NOUN = {
  one: 'merged issue with agent work',
  other: 'merged issues with agent work',
};
const CALL_NOUN = { one: 'API call', other: 'API calls' };
const LEAD_TITLE = 'Lead time';
const TOKENS_TITLE = 'Tokens per merged issue';
const WENT_TITLE = 'Where the tokens went';

function FlowFigures({
  flow,
  period,
  children,
}: {
  flow: FlowStats;
  period: Period;
  children: ReactNode;
}): ReactElement {
  const now = flowFigures(flow.current.issues);
  const before =
    flow.previous === undefined ? undefined : flowFigures(flow.previous.issues);
  const compare = comparer(period);
  return (
    <div className="fd-stats-figures fd-stats-figures-four">
      <StatFigure
        label="Lead time"
        help={FIGURE_HELP['Lead time']}
        value={now.lead.value}
        format={formatElapsed}
        kind="amount"
        n={now.lead.n}
        noun={MERGED_NOUN}
        better="lower"
        {...compare(before?.lead.value, before?.lead.n)}
      />
      <StatFigure
        label="Cycle time"
        help={FIGURE_HELP['Cycle time']}
        value={now.cycle.value}
        format={formatElapsed}
        kind="amount"
        n={now.cycle.n}
        noun={WORKED_NOUN}
        better="lower"
        {...compare(before?.cycle.value, before?.cycle.n)}
      />
      <StatFigure
        label="Tokens per merged issue"
        help={FIGURE_HELP['Tokens per merged issue']}
        value={now.tokens.value}
        format={formatTokens}
        kind="amount"
        n={now.tokens.n}
        noun={WORKED_NOUN}
        better="lower"
        {...compare(before?.tokens.value, before?.tokens.n)}
      />
      {children}
    </div>
  );
}

type ShareKey = keyof TokenShares;

const TOKEN_ROWS: readonly {
  key: ShareKey;
  label: keyof typeof FIGURE_HELP;
}[] = [
  { key: 'droppedWork', label: 'Tokens on dropped work' },
  { key: 'noWorkItem', label: 'No work item' },
  { key: 'rework', label: 'Tokens on rework' },
];

function TokenMeter({
  label,
  value,
  previous,
  n,
  row,
}: {
  label: keyof typeof FIGURE_HELP;
  value: number | null;
  previous: Compared;
  n: number;
  row: number;
}): ReactElement {
  const shown = value !== null && isEnough(n) ? value : null;
  const change =
    shown === null
      ? null
      : changeText({
          kind: 'share',
          value: shown,
          n,
          comparison: '',
          better: 'lower',
          ...previous,
        });
  return (
    <li className="fd-stats-meter-row">
      <span className="fd-stats-meter-label">
        {label}
        <FigureHelp label={label} text={FIGURE_HELP[label]} />
      </span>
      <Meter
        value={shown ?? 0}
        max={1}
        color="var(--fd-stage-review)"
        row={row}
      >
        <span data-value="">
          {shown === null ? MISSING : wholePercent(shown)}
        </span>
      </Meter>
      {change === null ? null : (
        <span className="fd-stats-meter-change">
          <ChangeLine change={change} />
        </span>
      )}
    </li>
  );
}

function TokenMeters({
  flow,
  period,
  kind,
}: {
  flow: FlowStats;
  period: Period;
  kind: IssueKind | null;
}): ReactElement {
  const { tokens } = flow.current;
  const now = tokenShares(tokens);
  const previous = flow.previous?.tokens;
  const before = previous === undefined ? undefined : tokenShares(previous);
  const compare = comparer(period);
  const rows = TOKEN_ROWS.filter(
    ({ key }) => kind === null || key !== 'noWorkItem',
  );
  return (
    <div className="fd-stats-meters">
      <ul>
        {rows.map(({ key, label }, index) => (
          <TokenMeter
            key={key}
            label={label}
            value={now[key]}
            previous={compare(before?.[key], previous?.apiCalls)}
            n={tokens.apiCalls}
            row={index}
          />
        ))}
      </ul>
      <span data-sample="" className="fd-stats-rounds">
        {isEnough(tokens.apiCalls)
          ? `n = ${countText(tokens.apiCalls, CALL_NOUN)}`
          : NOT_ENOUGH}
      </span>
    </div>
  );
}

function MergedTile({
  flow,
  now,
}: {
  flow: FlowStats;
  now: Date;
}): ReactElement {
  const merged = mergedTitle(flow.unit);
  const id = useId();
  return (
    <section
      className="fd-stats-trend-tile"
      data-trend-tile=""
      aria-labelledby={id}
    >
      <h3 id={id} className="fd-stats-trend-tile-title">
        {merged}
      </h3>
      <TrendBars
        label={merged}
        buckets={mergedBuckets(flow, now)}
        scale="count"
        color="var(--fd-stage-merged)"
        height={44}
        smallSampleNote={PALE_BARS_NOTE}
      />
    </section>
  );
}

function FlowContent({
  response,
  period,
  now,
  kind,
}: {
  response: FlowResponse | undefined;
  period: Period;
  now: Date;
  kind: IssueKind | null;
}): ReactElement {
  if (response === undefined) return <StatsPanelSkeleton tiles={4} />;
  if (response.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  const { flow } = response;
  const { issues } = flow.current;
  return (
    <div className="fd-stats-flow">
      <FlowFigures flow={flow} period={period}>
        <MergedTile flow={flow} now={now} />
      </FlowFigures>
      <div className="fd-stats-strips">
        <StatsSection title={LEAD_TITLE}>
          <RangeStrip
            label={LEAD_TITLE}
            items={stripItems(issues, (issue) => issue.leadMs, period)}
            format={formatElapsed}
          />
        </StatsSection>
        <StatsSection title={TOKENS_TITLE}>
          <RangeStrip
            label={TOKENS_TITLE}
            items={stripItems(issues, (issue) => issue.tokens, period)}
            format={formatTokens}
          />
        </StatsSection>
        <StatsSection title={WENT_TITLE}>
          <TokenMeters flow={flow} period={period} kind={kind} />
        </StatsSection>
      </div>
    </div>
  );
}

export function StatsFlowPanel({
  response,
  period,
  now = new Date(),
  kind = null,
}: {
  response: FlowResponse | undefined;
  period: Period;
  now?: Date | undefined;
  kind?: IssueKind | null;
}): ReactElement {
  return (
    <Panel heading="Flow and cost">
      <SkeletonSwap
        ready={response !== undefined}
        skeleton={<StatsPanelSkeleton tiles={4} />}
      >
        <FlowContent
          response={response}
          period={period}
          now={now}
          kind={kind}
        />
      </SkeletonSwap>
    </Panel>
  );
}
