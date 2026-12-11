import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';
import type { FeatureList } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { DEFAULT_PERIOD, type Period, isPeriod } from '../overview/types.ts';
import type { BuildIssue } from './build-api.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { SortSelect } from './components/SortSelect.tsx';
import type { StageGroup } from './components/StageDot.tsx';
import { GroupStrip } from './components/GroupStrip.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { type LoadFeatures, loadKindList } from './features-api.ts';
import {
  FEATURE_SORT_OPTIONS,
  type FeatureSortKey,
  featureSortOf,
  groupOf,
  hasNoActivity,
  stageItems,
  stageOf,
  summaryText,
  withListParams,
} from './features-list.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { kindOf, noKindText, shownKind, withKind } from './kind-filter.ts';
import { KindFilter } from './KindFilter.tsx';
import { MilestoneFilter } from './MilestoneFilter.tsx';
import {
  NO_ISSUE_IN_MILESTONE_TEXT,
  milestoneOf,
  showsMilestones,
  withMilestone,
} from './milestone-filter.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { projectOf } from './project-param.ts';
import { type SkillFilters, useRefreshingState } from './skills-api.ts';
import { type Builds, useBuilds, useReload } from './use-builds.ts';
import './features-page.css';

export interface FeaturesPageProps {
  loadFeatures: LoadFeatures;
  buildIssue?: BuildIssue | undefined;
}

interface ListView {
  filters: SkillFilters;
  sort: FeatureSortKey;
  stage: StageGroup | null;
  kind: IssueKind | null;
  milestone: string | null;
}

interface ListSetters {
  setSort: (sort: FeatureSortKey) => void;
  setStage: (stage: StageGroup | null) => void;
  setKind: (kind: IssueKind | null) => void;
  setMilestone: (milestone: string | null) => void;
}

function useListParams(): ListView &
  ListSetters & { setPeriod: (period: Period) => void } {
  const [params, setParams] = useSearchParams();
  const period = params.get('period');
  const view: ListView = {
    filters: {
      period: isPeriod(period) ? period : DEFAULT_PERIOD,
      project: projectOf(params),
    },
    sort: featureSortOf(params),
    stage: stageOf(params),
    kind: kindOf(params),
    milestone: milestoneOf(params),
  };
  return {
    ...view,
    setPeriod: (next) =>
      setParams((current) => {
        const updated = withListParams(current, view);
        updated.set('period', next);
        return updated;
      }),
    setSort: (sort) =>
      setParams((current) => withListParams(current, { ...view, sort })),
    setStage: (stage) =>
      setParams((current) => withListParams(current, { ...view, stage })),
    setKind: (kind) =>
      setParams((current) => withKind(withListParams(current, view), kind)),
    setMilestone: (milestone) =>
      setParams((current) =>
        withMilestone(withListParams(current, view), milestone),
      ),
  };
}

function IssuesBody({
  list,
  view,
  kind,
  builds,
  previous,
}: {
  list: FeatureList;
  view: ListView;
  kind: IssueKind | null;
  builds: Builds;
  previous: FeatureList | undefined;
}): ReactElement {
  if (view.milestone !== null && list.rows.length === 0) {
    return <StatusLine>{NO_ISSUE_IN_MILESTONE_TEXT}</StatusLine>;
  }
  if (
    view.stage !== null &&
    list.rows.every((row) => groupOf(row) !== view.stage)
  ) {
    return <StatusLine>No issue in this stage.</StatusLine>;
  }
  if (kind !== null && list.rows.length === 0) {
    return <StatusLine>{noKindText(kind)}</StatusLine>;
  }
  return (
    <IssueGroupsTable
      list={list}
      filters={view.filters}
      sort={view.sort}
      stage={view.stage}
      kind={kind}
      milestone={view.milestone}
      builds={builds}
      previous={previous}
    />
  );
}

function FeaturesFilters({
  list,
  view,
  kind,
  setStage,
  setKind,
  setMilestone,
}: {
  list: FeatureList;
  view: ListView;
  kind: IssueKind | null;
} & Omit<ListSetters, 'setSort'>): ReactElement {
  return (
    <div className="fd-features-filters">
      {list.bugTickets && (
        <KindFilter kinds={list.kinds} value={kind} onChange={setKind} />
      )}
      {showsMilestones(list, view.milestone) && (
        <MilestoneFilter
          milestones={list.milestones}
          value={view.milestone}
          onChange={setMilestone}
        />
      )}
      <GroupStrip
        label="Stages"
        items={stageItems(list.rows)}
        value={view.stage}
        onChange={setStage}
      />
    </div>
  );
}

function FeaturesContent({
  list,
  view,
  setSort,
  setStage,
  setKind,
  setMilestone,
  builds,
  reloading,
  previous,
}: {
  list: FeatureList;
  view: ListView;
  builds: Builds;
  reloading: boolean;
  previous: FeatureList | undefined;
} & ListSetters): ReactElement {
  if (view.milestone === null && hasNoActivity(list)) {
    return (
      <ReloadVeil reloading={reloading}>
        <StatusLine>No activity in this period.</StatusLine>
      </ReloadVeil>
    );
  }
  const kind = shownKind(list, view.kind);
  return (
    <>
      <FeaturesFilters
        list={list}
        view={view}
        kind={kind}
        setStage={setStage}
        setKind={setKind}
        setMilestone={setMilestone}
      />
      <div className="fd-features-issues">
        <div className="fd-features-issues-head">
          <h2 className="fd-features-issues-title">Issues</h2>
          <SortSelect
            options={FEATURE_SORT_OPTIONS}
            value={view.sort}
            onChange={setSort}
          />
        </div>
        <ReloadVeil reloading={reloading}>
          <IssuesBody
            list={list}
            view={view}
            kind={kind}
            builds={builds}
            previous={previous}
          />
        </ReloadVeil>
      </div>
    </>
  );
}

export function FeaturesPage({
  loadFeatures,
  buildIssue,
}: FeaturesPageProps): ReactElement {
  const { setPeriod, setSort, setStage, setKind, setMilestone, ...view } =
    useListParams();
  const [version, reload] = useReload();
  const { response, reloading, previous } = useRefreshingState(
    JSON.stringify({
      ...view.filters,
      kind: view.kind,
      milestone: view.milestone,
    }),
    () => loadKindList(loadFeatures, view.filters, view.kind, view.milestone),
    'features',
    { counter: version },
  );
  const list = response?.status === 'ok' ? response.list : undefined;
  const builds = useBuilds(buildIssue, list, reload);
  return (
    <div className="fd-features">
      <PageHeader
        title="Features"
        summary={
          list === undefined
            ? undefined
            : summaryText(list.rows.length, list.merged)
        }
        pending={response === undefined}
        reloading={reloading}
        slot={<PeriodPills value={view.filters.period} onChange={setPeriod} />}
      />
      {response === undefined ? (
        <StatusLine>Loading…</StatusLine>
      ) : list === undefined ? (
        <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
      ) : (
        <FeaturesContent
          list={list}
          view={view}
          setSort={setSort}
          setStage={setStage}
          setKind={setKind}
          setMilestone={setMilestone}
          builds={builds}
          reloading={reloading}
          previous={previous?.status === 'ok' ? previous.list : undefined}
        />
      )}
    </div>
  );
}
