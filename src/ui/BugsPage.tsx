import { type ReactElement, useState } from 'react';
import { useSearchParams } from 'react-router';
import { BUG_GROUPS, type BugGroup, type BugList } from '../bugs/types.ts';
import { GroupStrip } from './components/GroupStrip.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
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
import { useGroupFolds } from './group-folds.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useRefreshing, useSkillFilters } from './skills-api.ts';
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

function BugsBody({
  list,
  view,
  onStage,
  builds,
}: {
  list: BugList;
  view: ListView;
  onStage: (stage: BugGroup | null) => void;
  builds: Builds;
}): ReactElement {
  if (!list.bugTickets) return <StatusLine>{NO_BUG_TICKETS_TEXT}</StatusLine>;
  return (
    <>
      <GroupStrip
        label="Stages"
        items={bugStageItems(list.groups)}
        value={view.stage}
        onChange={onStage}
      />
      <BugsList list={list} view={view} builds={builds} />
    </>
  );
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
  const scope = JSON.stringify(filters);
  const [version, reload] = useReload();
  const response = useRefreshing(
    JSON.stringify({ ...filters, version }),
    () => loadBugs(filters),
    'bugs',
  );
  const [shown, onMore] = useShownRows(scope, response);
  const foldOf = useGroupFolds(BUG_GROUP_FOLDS, stage);
  const list = response?.status === 'ok' ? response.list : undefined;
  const builds = useBuilds(buildIssue, list, reload);
  return (
    <div className="fd-features">
      <PageHeader
        title="Bugs"
        summary={
          list === undefined || !list.bugTickets
            ? undefined
            : bugSummary(list.counts)
        }
        pending={response === undefined || list?.bugTickets === false}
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
        <StatusLine>Loading…</StatusLine>
      ) : list === undefined ? (
        <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
      ) : (
        <BugsBody
          list={list}
          view={{ filters, stage, now, shown, onMore, foldOf }}
          builds={builds}
          onStage={(next) => {
            setParams((current) => withBugStage(current, next));
          }}
        />
      )}
    </div>
  );
}
