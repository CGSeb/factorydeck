import type { ReactElement, ReactNode } from 'react';
import type { FeatureList } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { BuildIssue } from './build-api.ts';
import { BuildControl, BuildMessage } from './BuildControl.tsx';
import {
  StageColumn,
  type StageColumnCard,
} from './components/StageColumn.tsx';
import type { IssueCardBadge } from './components/IssueCard.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { noKindText, shownKind } from './kind-filter.ts';
import { KindFilter } from './KindFilter.tsx';
import { renderRouterLink } from './Layout.tsx';
import { MilestoneFilter } from './MilestoneFilter.tsx';
import {
  NO_ISSUE_IN_MILESTONE_TEXT,
  showsMilestones,
} from './milestone-filter.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  type BoardCard,
  NO_ISSUE_TEXT,
  boardColumns,
  isBoardEmpty,
} from './overview-board.ts';
import type { SkillFilters } from './skills-api.ts';
import type { Block } from './TokensDialog.tsx';
import type { Period } from '../overview/types.ts';
import { type Builds, useBuilds } from './use-builds.ts';
import { WaitingBlockers } from './WaitingBlockers.tsx';
import './overview-page.css';

export interface OverviewBoardProps {
  features: Block<FeatureList>;
  filters: SkillFilters;
  kind: IssueKind | null;
  onKindChange: (kind: IssueKind | null) => void;
  milestone?: string | null;
  onMilestoneChange?: (milestone: string | null) => void;
  buildIssue?: BuildIssue | undefined;
  onBuilt?: () => void;
  reloading?: boolean;
  now: Date;
}

function emptyText(kind: IssueKind | null, milestone: string | null): string {
  if (milestone !== null) return NO_ISSUE_IN_MILESTONE_TEXT;
  return kind === null ? NO_ISSUE_TEXT : noKindText(kind);
}

function ignoreMilestone(_milestone: string | null): void {
  return undefined;
}

function noReload(): void {
  return undefined;
}

function withBlockers(
  badge: IssueCardBadge,
  blockers: ReactNode,
): IssueCardBadge {
  return badge.kind === 'waiting' ? { ...badge, blockers } : badge;
}

function withBuild(
  { build, blockers, ...card }: BoardCard,
  builds: Builds,
  period: Period,
): StageColumnCard {
  const list = (
    <WaitingBlockers
      project={build.issue.project}
      blockers={blockers}
      period={period}
      builds={builds}
    />
  );
  const { badge } = card;
  return {
    ...card,
    ...(badge === undefined
      ? {}
      : {
          badge:
            'kind' in badge
              ? withBlockers(badge, list)
              : badge.map((item) => withBlockers(item, list)),
        }),
    action: <BuildControl {...build} builds={builds} variant="card" />,
    note: <BuildMessage issue={build.issue} builds={builds} variant="card" />,
  };
}

function BoardColumns({
  features,
  filters,
  kind,
  milestone,
  builds,
  now,
}: {
  features: FeatureList;
  filters: SkillFilters;
  kind: IssueKind | null;
  milestone: string | null;
  builds: Builds;
  now: Date;
}): ReactElement {
  const columns = boardColumns(features, filters, now, { kind, milestone });
  if (isBoardEmpty(columns)) {
    return <StatusLine>{emptyText(kind, milestone)}</StatusLine>;
  }
  return (
    <div className="fd-overview-board">
      {columns.map((column) => (
        <StageColumn
          key={column.group}
          {...column}
          cards={column.cards.map((card) =>
            withBuild(card, builds, filters.period),
          )}
          renderLink={renderRouterLink}
        />
      ))}
    </div>
  );
}

function BoardFilters({
  features,
  kind,
  onKindChange,
  milestone,
  onMilestoneChange,
}: {
  features: FeatureList;
  kind: IssueKind | null;
  onKindChange: (kind: IssueKind | null) => void;
  milestone: string | null;
  onMilestoneChange: (milestone: string | null) => void;
}): ReactElement | null {
  const milestones = showsMilestones(features, milestone);
  if (!features.bugTickets && !milestones) return null;
  return (
    <div className="fd-overview-board-filters">
      {features.bugTickets && (
        <KindFilter
          kinds={features.kinds}
          value={kind}
          onChange={onKindChange}
        />
      )}
      {milestones && (
        <MilestoneFilter
          milestones={features.milestones}
          value={milestone}
          onChange={onMilestoneChange}
        />
      )}
    </div>
  );
}

const SKELETON_COLUMNS = ['1', '2', '3', '4', '5'];
const SKELETON_CARDS = ['1', '2'];

function BoardSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-overview-board">
        {SKELETON_COLUMNS.map((column) => (
          <div key={column} className="fd-stage-column">
            <Skeleton.Line width="45%" />
            {SKELETON_CARDS.map((card) => (
              <Skeleton.Card key={card} height="84px" />
            ))}
          </div>
        ))}
      </div>
    </Skeleton>
  );
}

export function OverviewBoard({
  features,
  filters,
  kind,
  onKindChange,
  milestone = null,
  onMilestoneChange = ignoreMilestone,
  buildIssue,
  onBuilt = noReload,
  reloading = false,
  now,
}: OverviewBoardProps): ReactElement {
  const builds = useBuilds(buildIssue, features, onBuilt);
  if (typeof features === 'string') {
    return (
      <section aria-label="Board" className="fd-overview-board-area">
        {features === 'loading' ? (
          <BoardSkeleton />
        ) : (
          <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
        )}
      </section>
    );
  }
  const shown = shownKind(features, kind);
  return (
    <section aria-label="Board" className="fd-overview-board-area">
      <BoardFilters
        features={features}
        kind={shown}
        onKindChange={onKindChange}
        milestone={milestone}
        onMilestoneChange={onMilestoneChange}
      />
      <ReloadVeil reloading={reloading}>
        <BoardColumns
          features={features}
          filters={filters}
          kind={shown}
          milestone={milestone}
          builds={builds}
          now={now}
        />
      </ReloadVeil>
    </section>
  );
}
