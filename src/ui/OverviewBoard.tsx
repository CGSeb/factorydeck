import { type ReactElement, type ReactNode, useId } from 'react';
import type { FeatureList } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { Period } from '../overview/types.ts';
import type { BuildIssue } from './build-api.ts';
import { BuildControl, BuildMessage } from './BuildControl.tsx';
import { IssueCard, type IssueCardBadge } from './components/IssueCard.tsx';
import { ReloadVeil } from './components/ReloadVeil.tsx';
import { Skeleton, SkeletonSwap } from './components/Skeleton.tsx';
import { STAGE_GROUP_LABELS, type StageGroup } from './components/StageDot.tsx';
import { StagePicker, StagePickerSkeleton } from './components/StagePicker.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { KindFilter } from './KindFilter.tsx';
import { renderRouterLink } from './Layout.tsx';
import { MilestoneFilter } from './MilestoneFilter.tsx';
import { showsMilestones } from './milestone-filter.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import {
  type BoardCard,
  type BoardCardView,
  isBoardEmpty,
} from './overview-board.ts';
import {
  type LoadedBoard,
  allIssuesText,
  boardEmptyText,
  loadedBoard,
  noIssueInText,
  stageHint,
  useOverviewStage,
} from './overview-stage.ts';
import type { SkillFilters } from './skills-api.ts';
import type { Block } from './TokensDialog.tsx';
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
  running?: number | undefined;
  now: Date;
}

function ignore(): void {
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
): BoardCardView {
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

function StageRows({
  board: { columns, column, kind },
  milestone,
  builds,
  period,
}: {
  board: LoadedBoard;
  milestone: string | null;
  builds: Builds;
  period: Period;
}): ReactElement {
  if (isBoardEmpty(columns)) {
    return <StatusLine>{boardEmptyText(kind, milestone)}</StatusLine>;
  }
  if (column.count === 0) {
    return <StatusLine>{noIssueInText(column.group)}</StatusLine>;
  }
  return (
    <>
      <ul className="fd-overview-stage-rows">
        {column.cards.map((card) => (
          <li key={`${card.issue.project} ${card.issue.reference}`}>
            <IssueCard
              {...withBuild(card, builds, period)}
              renderLink={renderRouterLink}
            />
          </li>
        ))}
      </ul>
      {column.more.count > 0
        ? renderRouterLink({
            href: column.more.href,
            className: 'fd-overview-stage-all',
            children: allIssuesText(column.group, column.count),
          })
        : null}
    </>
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

const SKELETON_ROWS = ['1', '2', '3'];

function RowsSkeleton(): ReactElement {
  return (
    <Skeleton>
      <ul className="fd-overview-stage-rows" aria-hidden="true">
        {SKELETON_ROWS.map((row) => (
          <li key={row} className="fd-overview-stage-skeleton-row">
            <Skeleton.Line width="55%" />
          </li>
        ))}
      </ul>
    </Skeleton>
  );
}

function StageHint({
  stage,
  running,
  loading,
}: {
  stage: StageGroup;
  running: number | undefined;
  loading: boolean;
}): ReactElement {
  return (
    <p className="fd-overview-stage-hint">
      {loading && stage === 'working' ? (
        <Skeleton.Text width="9rem" />
      ) : (
        stageHint(stage, running)
      )}
    </p>
  );
}

interface StagePanelProps {
  board: LoadedBoard | undefined;
  stage: StageGroup;
  milestone: string | null;
  onKindChange: (kind: IssueKind | null) => void;
  onMilestoneChange: (milestone: string | null) => void;
  builds: Builds;
  period: Period;
  reloading: boolean;
  running: number | undefined;
}

function StagePanel({
  board,
  stage,
  milestone,
  onKindChange,
  onMilestoneChange,
  builds,
  period,
  reloading,
  running,
}: StagePanelProps): ReactElement {
  const headingId = useId();
  return (
    <section className="fd-overview-stage" aria-labelledby={headingId}>
      <div className="fd-overview-stage-head">
        <h2 id={headingId} className="fd-overview-stage-title">
          {STAGE_GROUP_LABELS[stage]}
        </h2>
        <StageHint
          stage={stage}
          running={running}
          loading={board === undefined}
        />
        {board && (
          <BoardFilters
            features={board.features}
            kind={board.kind}
            onKindChange={onKindChange}
            milestone={milestone}
            onMilestoneChange={onMilestoneChange}
          />
        )}
      </div>
      <SkeletonSwap ready={board !== undefined} skeleton={<RowsSkeleton />}>
        {board && (
          <ReloadVeil reloading={reloading}>
            <StageRows
              board={board}
              milestone={milestone}
              builds={builds}
              period={period}
            />
          </ReloadVeil>
        )}
      </SkeletonSwap>
    </section>
  );
}

export function OverviewBoard({
  features,
  filters,
  kind,
  onKindChange,
  milestone = null,
  onMilestoneChange = ignore,
  buildIssue,
  onBuilt = ignore,
  reloading = false,
  running,
  now,
}: OverviewBoardProps): ReactElement {
  const [stage, setStage] = useOverviewStage();
  const builds = useBuilds(buildIssue, features, onBuilt);
  if (features === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  const board = loadedBoard(features, filters, now, { kind, milestone, stage });
  return (
    <div className="fd-overview-stages">
      <SkeletonSwap
        ready={board !== undefined}
        skeleton={<StagePickerSkeleton />}
      >
        {board && (
          <StagePicker
            groups={board.columns}
            value={stage}
            onChange={setStage}
          />
        )}
      </SkeletonSwap>
      <StagePanel
        board={board}
        stage={stage}
        milestone={milestone}
        onKindChange={onKindChange}
        onMilestoneChange={onMilestoneChange}
        builds={builds}
        period={filters.period}
        reloading={reloading}
        running={running}
      />
    </div>
  );
}
