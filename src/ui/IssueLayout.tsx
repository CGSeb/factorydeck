import type { ReactElement, ReactNode } from 'react';
import type { FeatureDetail } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { displayReference } from '../issues/reference.ts';
import type { Period } from '../overview/types.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { Panel } from './components/Panel.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import { SplitPage } from './components/SplitPage.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { StageStrip, StageStripSkeleton } from './components/StageStrip.tsx';
import { bugsPath, featuresPath } from './features-api.ts';
import { issueActivity } from './issue-activity.ts';
import { BuildSlot, IssueTitle } from './IssueParts.tsx';
import { renderRouterLink } from './Layout.tsx';
import { stripGroups } from './stage-strip.ts';
import type { IssueActions } from './use-issue-page.ts';
import './feature-page.css';

export const ISSUE_LISTS: Record<
  IssueKind,
  { label: string; back: string; path: typeof featuresPath }
> = {
  feature: { label: 'Features', back: 'features', path: featuresPath },
  bug: { label: 'Bugs', back: 'bugs', path: bugsPath },
};

const SKELETON_STEPS = ['1', '2', '3', '4'];
const SKELETON_DETAILS = ['1', '2', '3', '4'];
const SKELETON_FIX = ['1', '2', '3'];

export function PageMessage({
  kind,
  children,
}: {
  kind: IssueKind;
  children: ReactNode;
}): ReactElement {
  const line = <StatusLine>{children}</StatusLine>;
  return kind === 'bug' ? <div className="fd-issue-message">{line}</div> : line;
}

export interface IssueBackLinkProps {
  kind: IssueKind;
  period: Period;
  project: string;
  projectName: string | null;
}

export function IssueBackLink({
  kind,
  period,
  project,
  projectName,
}: IssueBackLinkProps): ReactElement {
  const list = ISSUE_LISTS[kind];
  return renderRouterLink({
    href: list.path({ period, project }),
    className: 'fd-back',
    children: `← ${projectName === null ? list.label : `${projectName} ${list.back}`}`,
  });
}

export function IssueStrip({
  feature,
  now,
}: {
  feature: FeatureDetail;
  now: Date;
}): ReactElement | null {
  const groups = stripGroups(
    feature.detail?.outcome.stage,
    feature.stagePeriods,
    now,
  );
  return groups === null ? null : <StageStrip groups={groups} />;
}

export interface IssueHeaderProps {
  feature: FeatureDetail;
  kind: IssueKind;
  period: Period;
  onPeriod: (period: Period) => void;
  now: Date;
  reloading: boolean;
  requested: number | undefined;
  actions: IssueActions;
  versionBar: ReactElement | null;
}

export function IssueHeader({
  feature,
  kind,
  period,
  onPeriod,
  now,
  reloading,
  requested,
  actions,
  versionBar,
}: IssueHeaderProps): ReactElement {
  const stage = feature.detail?.outcome.stage;
  return (
    <PageHeader
      title={<IssueTitle feature={feature} />}
      summary={
        <span className="fd-issue-meta">
          {stage === undefined ? null : <StageBadge stage={stage} />}
          {requested === undefined ? (
            <BuildSlot feature={feature} actions={actions} />
          ) : null}
          <span>{issueActivity(feature, { kind, now })}</span>
        </span>
      }
      slot={<PeriodPills value={period} onChange={onPeriod} />}
      controls={
        <>
          {versionBar}
          <IssueStrip feature={feature} now={now} />
        </>
      }
      reloading={reloading}
      renderLink={renderRouterLink}
    />
  );
}

function IssueTitleSkeleton({
  reference,
}: {
  reference: string;
}): ReactElement {
  return (
    <>
      <span
        aria-hidden="true"
        className="fd-skeleton-shape fd-issue-title-skeleton"
      />{' '}
      <span className="fd-issue-number">{displayReference(reference)}</span>
    </>
  );
}

function TimelineSkeleton({ steps }: { steps: number }): ReactElement {
  return (
    <Panel>
      <Skeleton>
        <Skeleton.Line width="40%" />
        {SKELETON_STEPS.slice(0, steps).map((key) => (
          <div key={key} className="fd-timeline-skeleton-step">
            <div className="fd-skeleton-shape fd-timeline-skeleton-marker" />
            <div className="fd-timeline-skeleton-body">
              <Skeleton.Line width="35%" />
              <Skeleton.Line width="60%" />
              <Skeleton.Line width="90%" />
            </div>
          </div>
        ))}
      </Skeleton>
    </Panel>
  );
}

function IssueAsideSkeleton(): ReactElement {
  return (
    <Skeleton>
      <div className="fd-summary-tiles">
        <Skeleton.Card height="64px" />
        <Skeleton.Card height="64px" />
        <Skeleton.Card height="64px" />
      </div>
      <Skeleton.Bar />
      {SKELETON_DETAILS.map((key) => (
        <Skeleton.Row key={key} columns={['30%', '50%']} />
      ))}
    </Skeleton>
  );
}

function BugAsideSkeleton(): ReactElement {
  return (
    <Skeleton>
      <Skeleton.Line width="30%" />
      {SKELETON_FIX.map((key) => (
        <Skeleton.Row key={key} columns={['30%', '60%']} />
      ))}
      <Skeleton.Card height="96px" />
    </Skeleton>
  );
}

const SKELETON_SHAPES: Record<
  IssueKind,
  { steps: number; summary: ReactNode; aside: () => ReactElement }
> = {
  feature: { steps: 3, summary: undefined, aside: IssueAsideSkeleton },
  bug: {
    steps: 4,
    summary: (
      <span
        aria-hidden="true"
        className="fd-skeleton-shape fd-issue-summary-skeleton"
      />
    ),
    aside: BugAsideSkeleton,
  },
};

export interface IssueFirstLoadProps {
  kind: IssueKind;
  period: Period;
  onPeriod: (period: Period) => void;
  project: string;
  reference: string;
}

export function IssueFirstLoad({
  kind,
  period,
  onPeriod,
  project,
  reference,
}: IssueFirstLoadProps): ReactElement {
  const shapes = SKELETON_SHAPES[kind];
  const Aside = shapes.aside;
  return (
    <div className="fd-issue-page">
      <IssueBackLink
        kind={kind}
        period={period}
        project={project}
        projectName={null}
      />
      <PageHeader
        title={<IssueTitleSkeleton reference={reference} />}
        summary={shapes.summary}
        pending
        slot={<PeriodPills value={period} onChange={onPeriod} />}
        controls={<StageStripSkeleton />}
        renderLink={renderRouterLink}
      />
      <SplitPage aside={<Aside />}>
        <TimelineSkeleton steps={shapes.steps} />
      </SplitPage>
    </div>
  );
}
