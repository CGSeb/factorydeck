import { type ReactElement, type ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  BUG_GROUPS,
  type BugGroup,
  type BugList,
  type BugListResponse,
} from '../bugs/types.ts';
import { GroupStrip } from './components/GroupStrip.tsx';
import { GroupedCard } from './components/GroupedTables.tsx';
import { PageHeader, type PageHeaderProps } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import type { BuildIssue } from './build-api.ts';
import type { LoadBugs } from './bugs-api.ts';
import { BugsTable, type ListView } from './BugsTable.tsx';
import {
  BUG_GROUP_FOLDS,
  BUG_PAGE_ROWS,
  BUG_STAGE_PARAM,
  FIRST_SHOWN_ROWS,
  NO_BUG_IN_STAGE_TEXT,
  NO_BUG_TEXT,
  NO_BUG_TICKETS_TEXT,
  type ShownRows,
  bugStageItems,
  bugStageOf,
  bugSummary,
  withBugStage,
} from './bugs-view.ts';
import {
  StripSkeleton,
  SummarySkeleton,
  TableSkeleton,
} from './FeaturesSkeleton.tsx';
import { useGroupFolds } from './group-folds.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useRefreshingState, useSkillFilters } from './skills-api.ts';
import { type Builds, useBuilds, useReload } from './use-builds.ts';
import { useNow } from './use-now.ts';
import './features-page.css';

export interface BugsPageProps {
  loadBugs: LoadBugs;
  buildIssue?: BuildIssue | undefined;
  now?: Date;
}

function BugsList({
  list,
  view,
  builds,
}: {
  list: BugList;
  view: ListView;
  builds: Builds;
}): ReactElement {
  const groups = BUG_GROUPS.filter(
    (group) =>
      (view.stage === null || group === view.stage) &&
      list.groups[group].length > 0,
  );
  if (groups.length === 0) {
    return (
      <StatusLine>
        {view.stage === null ? NO_BUG_TEXT : NO_BUG_IN_STAGE_TEXT}
      </StatusLine>
    );
  }
  return <BugsTable list={list} groups={groups} view={view} builds={builds} />;
}

function BugsCard({ children }: { children: ReactNode }): ReactElement {
  return (
    <GroupedCard label="Bugs" look="plain">
      {children}
    </GroupedCard>
  );
}

function BugsBody({
  list,
  view,
  builds,
  reloading,
  previous,
}: {
  list: BugList;
  view: ListView;
  previous: BugList | undefined;
  builds: Builds;
  reloading: boolean;
}): ReactElement {
  return (
    <BugsCard>
      <ReloadVeil reloading={reloading}>
        {list.bugTickets ? (
          <BugsList list={list} view={{ ...view, previous }} builds={builds} />
        ) : (
          <StatusLine>{NO_BUG_TICKETS_TEXT}</StatusLine>
        )}
      </ReloadVeil>
    </BugsCard>
  );
}

function headerParts(
  response: BugListResponse | undefined,
  stage: BugGroup | null,
  onStage: (stage: BugGroup | null) => void,
): Pick<PageHeaderProps, 'summary' | 'pending' | 'controls'> {
  if (response === undefined) {
    return {
      summary: <SummarySkeleton />,
      pending: true,
      controls: <StripSkeleton count={BUG_GROUPS.length} />,
    };
  }
  if (response.status !== 'ok') return {};
  const { list } = response;
  if (!list.bugTickets) return { pending: true };
  return {
    summary: bugSummary(list.counts),
    controls: (
      <GroupStrip
        label="Stages"
        items={bugStageItems(list.groups)}
        value={stage}
        onChange={onStage}
      />
    ),
  };
}

function useShownRows(
  scope: string,
  response: unknown,
): [ShownRows, (group: BugGroup) => void] {
  const [shown, setShown] = useState({
    scope,
    response,
    rows: FIRST_SHOWN_ROWS,
  });
  if (shown.response !== response) {
    setShown({
      scope,
      response,
      rows: shown.scope === scope ? shown.rows : FIRST_SHOWN_ROWS,
    });
  }
  return [
    shown.rows,
    (group) => {
      setShown({
        ...shown,
        rows: { ...shown.rows, [group]: shown.rows[group] + BUG_PAGE_ROWS },
      });
    },
  ];
}

export function BugsPage({
  loadBugs,
  buildIssue,
  now: fixedNow,
}: BugsPageProps): ReactElement {
  const [filters, setFilters] = useSkillFilters([BUG_STAGE_PARAM]);
  const [params, setParams] = useSearchParams();
  const stage = bugStageOf(params);
  const now = useNow(fixedNow);
  const [version, reload] = useReload();
  const { response, reloading, previous } = useRefreshingState(
    JSON.stringify(filters),
    () => loadBugs(filters),
    'bugs',
    { counter: version },
  );
  const [shown, onMore] = useShownRows(JSON.stringify(filters), response);
  const foldOf = useGroupFolds(BUG_GROUP_FOLDS, stage);
  const list = response?.status === 'ok' ? response.list : undefined;
  const builds = useBuilds(buildIssue, list, reload);
  return (
    <div className="fd-features">
      <PageHeader
        title="Bugs"
        {...headerParts(response, stage, (next) => {
          setParams((current) => withBugStage(current, next));
        })}
        reloading={reloading}
        slot={
          <PeriodPills
            value={filters.period}
            onChange={(period) => {
              setFilters({ ...filters, period });
            }}
          />
        }
      />
      {response === undefined ? (
        <TableSkeleton />
      ) : list === undefined ? (
        <BugsCard>
          <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
        </BugsCard>
      ) : (
        <BugsBody
          list={list}
          view={{ filters, stage, now, shown, onMore, foldOf }}
          previous={previous?.status === 'ok' ? previous.list : undefined}
          builds={builds}
          reloading={reloading}
        />
      )}
    </div>
  );
}
