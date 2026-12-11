import { displayReference } from '../issues/reference.ts';
import type { ReactElement, ReactNode } from 'react';
import type { FeatureDetail } from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import type { IssueStage } from '../git-host/types.ts';
import type { Period } from '../overview/types.ts';
import { issueTitleText } from './components/IssueCard.tsx';
import {
  IssueSummary,
  type SummaryFrictions,
} from './components/IssueSummary.tsx';
import {
  IssueTimeline,
  type TimelineStep,
} from './components/IssueTimeline.tsx';
import { Panel } from './components/Panel.tsx';
import { serenityScore } from './components/SerenityBadge.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { FixBlock } from './FixBlock.tsx';
import { frictionsHref } from './frictions-api.ts';
import { NO_ACTIVITY_IN, NO_SESSION } from './issue-activity.ts';
import {
  issueMilestones,
  issuePullRequest,
  issueTotal,
  roleSegments,
  summaryAssignees,
  summaryPullRequest,
  summaryShare,
} from './issue-page.ts';
import { summaryBlockers } from './issue-blockers.ts';
import { summaryJobs } from './issue-jobs.ts';
import { renderRouterLink } from './Layout.tsx';
import { BuildControl, BuildMessage } from './BuildControl.tsx';
import { actionWaiting, issueAction } from './issue-build.ts';
import { type IssueActions, headerJob } from './use-issue-page.ts';
import { VersionBlock } from './VersionBlock.tsx';
import './feature-page.css';

export const NO_ACTIVITY: Record<IssueKind, string> = {
  feature: `${NO_ACTIVITY_IN.feature}.`,
  bug: `${NO_ACTIVITY_IN.bug}.`,
};

export const NO_SESSION_YET = `${NO_SESSION}.`;

const MERGED_STAGES: readonly IssueStage[] = [
  'merged',
  'merged-by-person',
  'merged-after-person',
];

export function IssueTitle({
  feature,
}: {
  feature: FeatureDetail;
}): ReactElement {
  if (feature.issue.status === 'found') {
    return (
      <>
        <a
          className="fd-issue-link"
          href={feature.issue.url}
          target="_blank"
          rel="noreferrer"
        >
          {feature.issue.title}
          <span className="fd-issue-link-icon" aria-hidden="true">
            ↗
          </span>
        </a>{' '}
        <span className="fd-issue-number">
          ({displayReference(feature.reference)})
        </span>
      </>
    );
  }
  const title = issueTitleText(feature.issue);
  return (
    <>
      <span className="fd-issue-number">
        {displayReference(feature.reference)}
      </span>
      {title === null ? null : ` ${title}`}
    </>
  );
}

function frictionsLink(
  feature: FeatureDetail,
  period: Period,
  bug: { now: Date } | null,
): string {
  return frictionsHref({
    period: bug === null ? period : 'all',
    project: feature.project,
    issue: feature.reference,
  });
}

function bugLead(
  feature: FeatureDetail,
  bug: { now: Date } | null,
  frictions: SummaryFrictions,
): ReactNode {
  if (bug === null) return null;
  return (
    <>
      <FixBlock fix={feature.fix} />
      <VersionBlock
        version={feature.version}
        now={bug.now}
        figures={{
          tokens: issueTotal(feature),
          frictions,
          renderLink: renderRouterLink,
        }}
      />
    </>
  );
}

export function IssueAside({
  feature,
  colors,
  period,
  bug,
  now,
}: {
  feature: FeatureDetail;
  colors: Map<string, string>;
  period: Period;
  bug: { now: Date } | null;
  now: Date;
}): ReactElement {
  const { detail } = feature;
  const report = detail?.outcome.report ?? null;
  const request = issuePullRequest(detail);
  const frictions = {
    count: feature.frictions,
    href: frictionsLink(feature, period, bug),
  };
  return (
    <IssueSummary
      total={issueTotal(feature)}
      orchestration={summaryShare(feature, colors)}
      roles={roleSegments(feature, colors)}
      serenity={report === null ? null : serenityScore(report)}
      rounds={report?.rounds ?? null}
      pullRequest={summaryPullRequest(request)}
      checks={request?.checks ?? null}
      labels={detail === null ? null : detail.labels.map(({ name }) => name)}
      ignoredLabels={feature.ignoredLabels}
      reworked={detail?.outcome.reworked ?? null}
      frictions={frictions}
      assignees={summaryAssignees(feature)}
      blockedBy={summaryBlockers(feature, period)}
      jobs={summaryJobs(feature, now)}
      lead={bugLead(feature, bug, frictions)}
      renderLink={renderRouterLink}
    />
  );
}

export function TimelinePanel({
  feature,
  kind,
  steps,
}: {
  feature: FeatureDetail;
  kind: IssueKind;
  steps: TimelineStep[];
}): ReactElement {
  const stage = feature.detail?.outcome.stage;
  const merged = stage !== undefined && MERGED_STAGES.includes(stage);
  const milestones = issueMilestones(feature);
  const timeline = (
    <IssueTimeline
      steps={steps}
      milestones={milestones}
      renderLink={renderRouterLink}
    />
  );
  const heading = merged ? 'How it got merged' : 'Where it stands';
  if (feature.allTime.sessions === 0) {
    return (
      <Panel heading={heading}>
        <StatusLine>{NO_SESSION_YET}</StatusLine>
        {steps.length === 0 && milestones.length === 0 ? null : timeline}
      </Panel>
    );
  }
  const empty =
    steps.length === 0 && (kind === 'feature' || milestones.length === 0);
  return (
    <Panel heading={heading}>
      {empty ? <StatusLine>{NO_ACTIVITY[kind]}</StatusLine> : null}
      {empty ? null : timeline}
    </Panel>
  );
}

export function BuildSlot({
  feature,
  actions,
}: {
  feature: FeatureDetail;
  actions: IssueActions;
}): ReactElement {
  const issue = { project: feature.project, reference: feature.reference };
  const { builds } = actions;
  return (
    <>
      <BuildControl
        issue={issue}
        job={headerJob(feature, actions)}
        action={issueAction(feature, feature.detail?.outcome.stage)}
        waiting={actionWaiting(feature, feature.detail?.outcome.stage)}
        builds={builds}
        variant="page"
      />
      <BuildMessage issue={issue} builds={builds} variant="page" />
    </>
  );
}
