import type { ReactElement } from 'react';
import type { FeatureList } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { BuildIssue } from './build-api.ts';
import { BuildControl, BuildMessage } from './BuildControl.tsx';
import {
  StageColumn,
  type StageColumnCard,
} from './components/StageColumn.tsx';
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
import { type Builds, useBuilds } from './use-builds.ts';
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

function withBuild(
  { build, ...card }: BoardCard,
  builds: Builds,
): StageColumnCard {
  return {
    ...card,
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
          cards={column.cards.map((card) => withBuild(card, builds))}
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

export function OverviewBoard({
  features,
  filters,
  kind,
  onKindChange,
  milestone = null,
  onMilestoneChange = ignoreMilestone,
  buildIssue,
  onBuilt = noReload,
  now,
}: OverviewBoardProps): ReactElement {
  const builds = useBuilds(buildIssue, features, onBuilt);
  if (typeof features === 'string') {
    return (
      <section aria-label="Board" className="fd-overview-board-area">
        <StatusLine>
          {features === 'loading' ? 'Loading…' : UNREACHABLE_MESSAGE}
        </StatusLine>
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
      <BoardColumns
        features={features}
        filters={filters}
        kind={shown}
        milestone={milestone}
        builds={builds}
        now={now}
      />
    </section>
  );
}
