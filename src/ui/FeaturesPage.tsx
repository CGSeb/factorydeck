import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';
import type { FeatureList } from '../features/types.ts';
import { NOT_BUG } from '../git-host/kind.ts';
import { DEFAULT_PERIOD, type Period, isPeriod } from '../overview/types.ts';
import type { BuildIssue } from './build-api.ts';
import { GroupedCard } from './components/GroupedTables.tsx';
import { PageHeader, type PageHeaderProps } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { RoleLegend } from './components/RoleLegend.tsx';
import {
  ControlsSkeleton,
  SummarySkeleton,
  TableSkeleton,
} from './FeaturesSkeleton.tsx';
import { SortSelect } from './components/SortSelect.tsx';
import type { StageGroup } from './components/StageDot.tsx';
import { GroupStrip } from './components/GroupStrip.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import type { LoadFeatures } from './features-api.ts';
import {
  FEATURE_SORT_OPTIONS,
  type FeatureSortKey,
  featureSortOf,
  groupOf,
  hasNoActivity,
  legendRoles,
  stageItems,
  stageOf,
  summaryText,
  withListParams,
} from './features-list.ts';
import { IssueGroupsTable } from './IssueGroupsTable.tsx';
import { useKindParamDropped } from './kind-filter.ts';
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
  milestone: string | null;
}

interface ListSetters {
  setSort: (sort: FeatureSortKey) => void;
  setStage: (stage: StageGroup | null) => void;
  setMilestone: (milestone: string | null) => void;
}

function useListParams(): ListView &
  ListSetters & { setPeriod: (period: Period) => void } {
  useKindParamDropped();
  const [params, setParams] = useSearchParams();
  const period = params.get('period');
  const view: ListView = {
    filters: {
      period: isPeriod(period) ? period : DEFAULT_PERIOD,
      project: projectOf(params),
    },
    sort: featureSortOf(params),
    stage: stageOf(params),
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
    setMilestone: (milestone) =>
      setParams((current) =>
        withMilestone(withListParams(current, view), milestone),
      ),
  };
}

function IssuesBody({
  list,
  view,
  builds,
  previous,
}: {
  list: FeatureList;
  view: ListView;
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
  return (
    <IssueGroupsTable
      list={list}
      filters={view.filters}
      sort={view.sort}
      stage={view.stage}
      milestone={view.milestone}
      builds={builds}
      previous={previous}
    />
  );
}

function FeaturesControls({
  list,
  view,
  setSort,
  setStage,
  setMilestone,
}: {
  list: FeatureList;
  view: ListView;
} & ListSetters): ReactElement {
  return (
    <>
      <GroupStrip
        label="Stages"
        items={stageItems(list.rows)}
        value={view.stage}
        onChange={setStage}
      />
      <div className="fd-features-filters">
        {showsMilestones(list, view.milestone) && (
          <MilestoneFilter
            milestones={list.milestones}
            value={view.milestone}
            onChange={setMilestone}
          />
        )}
        <div className="fd-features-sort">
          <SortSelect
            options={FEATURE_SORT_OPTIONS}
            value={view.sort}
            onChange={setSort}
          />
        </div>
      </div>
    </>
  );
}

function FeaturesBody({
  list,
  view,
  builds,
  reloading,
  previous,
}: {
  list: FeatureList;
  view: ListView;
  builds: Builds;
  reloading: boolean;
  previous: FeatureList | undefined;
}): ReactElement {
  const idle = view.milestone === null && hasNoActivity(list);
  const roles = legendRoles(list.rows);
  return (
    <GroupedCard label="Issues" look="band">
      <ReloadVeil reloading={reloading}>
        {idle && <StatusLine>No activity in this period.</StatusLine>}
        {!idle && roles.length > 0 && (
          <div className="fd-features-legend">
            <RoleLegend title="Split by role" roles={roles} />
          </div>
        )}
        {!idle && (
          <IssuesBody
            list={list}
            view={view}
            builds={builds}
            previous={previous}
          />
        )}
      </ReloadVeil>
    </GroupedCard>
  );
}

function headerParts(
  loaded: boolean,
  list: FeatureList | undefined,
  view: ListView,
  setters: ListSetters,
): Pick<PageHeaderProps, 'summary' | 'pending' | 'controls'> {
  if (!loaded) {
    return {
      summary: <SummarySkeleton />,
      pending: true,
      controls: <ControlsSkeleton />,
    };
  }
  if (list === undefined) return {};
  const summary = summaryText(list.rows.length, list.merged);
  if (view.milestone === null && hasNoActivity(list)) return { summary };
  return {
    summary,
    controls: <FeaturesControls list={list} view={view} {...setters} />,
  };
}

export function FeaturesPage({
  loadFeatures,
  buildIssue,
}: FeaturesPageProps): ReactElement {
  const { setPeriod, setSort, setStage, setMilestone, ...view } =
    useListParams();
  const [version, reload] = useReload();
  const { response, reloading, previous } = useRefreshingState(
    JSON.stringify({ ...view.filters, milestone: view.milestone }),
    () => loadFeatures(view.filters, NOT_BUG, view.milestone),
    'features',
    { counter: version },
  );
  const list = response?.status === 'ok' ? response.list : undefined;
  const builds = useBuilds(buildIssue, list, reload);
  return (
    <div className="fd-features">
      <PageHeader
        title="Features"
        {...headerParts(response !== undefined, list, view, {
          setSort,
          setStage,
          setMilestone,
        })}
        reloading={reloading}
        slot={<PeriodPills value={view.filters.period} onChange={setPeriod} />}
      />
      {response === undefined ? (
        <TableSkeleton />
      ) : list === undefined ? (
        <GroupedCard label="Issues" look="band">
          <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
        </GroupedCard>
      ) : (
        <FeaturesBody
          list={list}
          view={view}
          builds={builds}
          reloading={reloading}
          previous={previous?.status === 'ok' ? previous.list : undefined}
        />
      )}
    </div>
  );
}
