import { type ReactElement, type ReactNode, useState } from 'react';
import type { OverviewData } from '../overview/types.ts';
import type { RoleList } from '../roles/types.ts';
import type { AutonomyResponse, FlowResponse } from '../stats/types.ts';
import type { BuildIssue } from './build-api.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { totalTokens } from './components/token-amount.ts';
import { type LoadFeatures, loadKindList } from './features-api.ts';
import { STAGE_PARAM } from './features-list.ts';
import { KIND_PARAM, useKindParam } from './kind-filter.ts';
import { renderRouterLink } from './Layout.tsx';
import { useRunningJobs } from './layout-outlet.ts';
import { MILESTONE_PARAM, useMilestoneParam } from './milestone-filter.ts';
import { NeedsPersonPanel } from './NeedsPersonPanel.tsx';
import { OverviewBoard } from './OverviewBoard.tsx';
import {
  headlineKinds,
  headlineSummary,
  listPath,
  openBugsText,
} from './overview-board.ts';
import { type LoadOverview, UNREACHABLE_MESSAGE } from './overview-api.ts';
import { OverviewHealth } from './OverviewHealth.tsx';
import type { LoadRoles } from './roles-api.ts';
import {
  type SkillFilters,
  anyReloading,
  useRefreshingState,
  useSkillFilters,
} from './skills-api.ts';
import type {
  LoadAutonomy,
  LoadFlow,
  LoadQuality,
  LoadWaiting,
} from './stats-api.ts';
import { flowFigures } from './stats-view.ts';
import { type Block, TOKENS_TITLE, TokensDialog } from './TokensDialog.tsx';
import { useReload } from './use-builds.ts';
import { useNow } from './use-now.ts';
import './overview-page.css';

export interface OverviewPageProps {
  loadOverview: LoadOverview;
  loadFeatures: LoadFeatures;
  loadRoles: LoadRoles;
  loadAutonomy: LoadAutonomy;
  loadQuality: LoadQuality;
  loadFlow: LoadFlow;
  loadWaiting: LoadWaiting;
  buildIssue?: BuildIssue | undefined;
  now?: Date | undefined;
}

function blockOf<T>(
  response: { status: string } | undefined,
  value: T | undefined,
): Block<T> {
  if (value !== undefined) return value;
  return response === undefined ? 'loading' : 'unreachable';
}

function Headline({
  overview,
  onOpenTokens,
}: {
  overview: OverviewData;
  onOpenTokens: () => void;
}): ReactElement {
  const { totals } = overview;
  const spent = totalTokens(totals.tokens) > 0;
  return (
    <>
      {headlineKinds(overview.merged, overview.bugTickets)}
      <TokenAmount
        counts={totals.tokens}
        costUsd={totals.costUsd}
        unknownPriceCalls={totals.unknownPriceCalls}
        placement="below"
        action={
          spent ? { label: TOKENS_TITLE, onClick: onOpenTokens } : undefined
        }
      />{' '}
      tokens
    </>
  );
}

function tokensPerIssue(flow: FlowResponse | undefined) {
  return flow?.status === 'ok'
    ? flowFigures(flow.flow.current.issues).tokens
    : undefined;
}

function Summary({
  overview,
  flow,
  filters,
}: {
  overview: OverviewData;
  flow: FlowResponse | undefined;
  filters: SkillFilters;
}): ReactElement {
  const text = headlineSummary(tokensPerIssue(flow), overview.totals.sessions);
  if (!overview.bugTickets || overview.openBugs === 0) return <>{text}</>;
  return (
    <>
      {text} ·{' '}
      {renderRouterLink({
        href: listPath('/bugs', filters),
        className: 'fd-overview-open-bugs',
        children: openBugsText(overview.openBugs),
      })}
    </>
  );
}

function Header({
  overview,
  autonomy,
  flow,
  filters,
  setFilters,
  onOpenTokens,
  reloading,
  children,
}: {
  reloading: boolean;
  children: ReactNode;
  overview: Block<OverviewData>;
  autonomy: AutonomyResponse | undefined;
  flow: FlowResponse | undefined;
  filters: SkillFilters;
  setFilters: (next: SkillFilters) => void;
  onOpenTokens: () => void;
}): ReactElement {
  const pills = (
    <PeriodPills
      value={filters.period}
      onChange={(period) => setFilters({ ...filters, period })}
    />
  );
  if (typeof overview === 'string' || autonomy?.status !== 'ok') {
    const unreachable =
      overview === 'unreachable' || autonomy?.status === 'unreachable';
    return (
      <PageHeader
        variant="headline"
        title="Overview"
        summary={unreachable ? UNREACHABLE_MESSAGE : undefined}
        pending={!unreachable}
        reloading={reloading}
        slot={pills}
      >
        {children}
      </PageHeader>
    );
  }
  return (
    <PageHeader
      variant="headline"
      title={<Headline overview={overview} onOpenTokens={onOpenTokens} />}
      summary={<Summary overview={overview} flow={flow} filters={filters} />}
      reloading={reloading}
      slot={pills}
    >
      {children}
    </PageHeader>
  );
}

const SCOPE = 'overview';

function useHealthData(
  { loadAutonomy, loadQuality, loadFlow, loadWaiting }: OverviewPageProps,
  filters: SkillFilters,
) {
  const key = JSON.stringify(filters);
  return {
    autonomy: useRefreshingState(key, () => loadAutonomy(filters), SCOPE),
    quality: useRefreshingState(key, () => loadQuality(filters), SCOPE),
    flow: useRefreshingState(key, () => loadFlow(filters), SCOPE),
    waiting: useRefreshingState(
      filters.project ?? '',
      () => loadWaiting(filters.project),
      SCOPE,
    ),
  };
}

function useOverviewData(props: OverviewPageProps, filters: SkillFilters) {
  const { loadOverview, loadFeatures, loadRoles } = props;
  const [kind, setKind] = useKindParam();
  const [milestone, setMilestone] = useMilestoneParam();
  const [version, reloadFeatures] = useReload();
  const key = JSON.stringify(filters);
  const scope = SCOPE;
  const overview = useRefreshingState(
    key,
    () => loadOverview(filters.period, filters.project),
    scope,
  );
  const features = useRefreshingState(
    JSON.stringify({ ...filters, kind, milestone }),
    () => loadKindList(loadFeatures, filters, kind, milestone),
    scope,
    { counter: version },
  );
  const roles = useRefreshingState(key, () => loadRoles(filters), scope);
  const health = useHealthData(props, filters);
  const { autonomy, quality, flow, waiting } = health;
  return {
    kind,
    setKind,
    milestone,
    setMilestone,
    reloadFeatures,
    overview: blockOf(
      overview.response,
      overview.response?.status === 'ok'
        ? overview.response.overview
        : undefined,
    ),
    features: blockOf(
      features.response,
      features.response?.status === 'ok' ? features.response.list : undefined,
    ),
    roles: blockOf<RoleList>(
      roles.response,
      roles.response?.status === 'ok' ? roles.response.list : undefined,
    ),
    autonomy: autonomy.response,
    quality: quality.response,
    flow: flow.response,
    waiting: waiting.response,
    reloading: anyReloading(
      overview,
      features,
      roles,
      ...Object.values(health),
    ),
  };
}

const KEPT_PARAMS = [KIND_PARAM, MILESTONE_PARAM, STAGE_PARAM];

export function OverviewPage(props: OverviewPageProps): ReactElement {
  const [filters, setFilters] = useSkillFilters(KEPT_PARAMS);
  const running = useRunningJobs(filters.project);
  const [tokensOpen, setTokensOpen] = useState(false);
  const now = useNow(props.now);
  const data = useOverviewData(props, filters);
  const { overview, features, roles, autonomy, quality, flow, waiting } = data;
  return (
    <div className="fd-overview">
      <Header
        overview={overview}
        autonomy={autonomy}
        flow={flow}
        filters={filters}
        setFilters={setFilters}
        onOpenTokens={() => setTokensOpen(true)}
        reloading={data.reloading}
      >
        <OverviewBoard
          features={features}
          filters={filters}
          kind={data.kind}
          onKindChange={data.setKind}
          milestone={data.milestone}
          onMilestoneChange={data.setMilestone}
          buildIssue={props.buildIssue}
          onBuilt={data.reloadFeatures}
          reloading={data.reloading}
          running={running}
          now={now}
        />
      </Header>
      <ReloadVeil reloading={data.reloading} stack>
        <OverviewHealth
          autonomy={autonomy}
          quality={quality}
          flow={flow}
          period={filters.period}
          statsHref={listPath('/stats', filters)}
          now={now}
          renderLink={renderRouterLink}
        />
        <NeedsPersonPanel
          response={waiting}
          filters={filters}
          now={now}
          renderLink={renderRouterLink}
        />
      </ReloadVeil>
      {tokensOpen && (
        <TokensDialog
          overview={overview}
          roles={roles}
          onClose={() => setTokensOpen(false)}
        />
      )}
    </div>
  );
}
