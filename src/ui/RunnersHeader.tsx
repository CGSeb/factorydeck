import type { ReactElement, ReactNode } from 'react';
import { PageHeader } from './components/PageHeader.tsx';
import { Skeleton, SkeletonSwap } from './components/Skeleton.tsx';
import { renderRouterLink } from './Layout.tsx';
import type { RunnerItem, RunnersView } from './runners-api.ts';
import {
  RUNNERS_TITLE,
  capacityText,
  runnersCapacity,
  runnersSummary,
} from './runners-view.ts';
import {
  type EditRunnerProjects,
  RunnerCards,
  RunnersSkeleton,
} from './RunnerCards.tsx';
import './runners.css';

export function shownInHeader(view: RunnersView | undefined): boolean {
  return (
    view === undefined || (view.status === 'ok' && view.runners.length > 0)
  );
}

export function RunnersCards({
  view,
  now,
  manager,
  leaving,
  onRemove,
  onEditProjects,
}: {
  view: RunnersView | undefined;
  now: Date;
  manager: boolean;
  leaving: ReadonlySet<number>;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects: EditRunnerProjects | undefined;
}): ReactElement {
  return (
    <SkeletonSwap ready={view !== undefined} skeleton={<RunnersSkeleton />}>
      {view?.status === 'ok' && (
        <RunnerCards
          runners={view.runners}
          now={now}
          manager={manager}
          leaving={leaving}
          onRemove={onRemove}
          onEditProjects={onEditProjects}
          renderLink={renderRouterLink}
        />
      )}
    </SkeletonSwap>
  );
}

function Capacity({
  view,
}: {
  view: RunnersView | undefined;
}): ReactElement | null {
  if (view === undefined) {
    return (
      <div className="fd-runner-capacity" aria-hidden="true">
        <span className="fd-skeleton-shape fd-runner-capacity-label" />
        <span className="fd-skeleton-shape fd-runner-capacity-bar" />
      </div>
    );
  }
  if (view.status !== 'ok') return null;
  const capacity = runnersCapacity(view.runners);
  if (capacity.slots === 0) return null;
  return (
    <div className="fd-runner-capacity fd-fade">
      <span className="fd-runner-capacity-text">{capacityText(capacity)}</span>
      <span aria-hidden="true" className="fd-runner-capacity-segments">
        {Array.from({ length: capacity.slots }, (_, segment) => (
          <span key={segment} data-busy={segment < capacity.busy} />
        ))}
      </span>
    </div>
  );
}

export function RunnersHeading({
  view,
  children,
}: {
  view: RunnersView | undefined;
  children: ReactNode;
}): ReactElement {
  const inside = shownInHeader(view);
  return (
    <PageHeader
      title={RUNNERS_TITLE}
      {...(view?.status === 'ok'
        ? { summary: runnersSummary(view.runners) }
        : view === undefined
          ? { summary: <Skeleton.Text width="11rem" /> }
          : {})}
      pending={view === undefined}
      {...(inside ? { slot: <Capacity view={view} /> } : {})}
    >
      {inside ? children : undefined}
    </PageHeader>
  );
}
