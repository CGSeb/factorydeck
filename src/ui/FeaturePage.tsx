import type { ReactElement } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';
import type { FeatureDetail, FeatureResponse } from '../features/types.ts';
import { parseReference } from '../issues/reference.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { DEFAULT_PERIOD, type Period, isPeriod } from '../overview/types.ts';
import { SplitPage } from './components/SplitPage.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { type LoadFeature, issuePageBase } from './features-api.ts';
import {
  ISSUE_LISTS,
  IssueBackLink,
  IssueFirstLoad,
  IssueHeader,
} from './IssueLayout.tsx';
import { IssueAside, TimelinePanel } from './IssueParts.tsx';
import { issueColors, issueSteps } from './issue-page.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useProject, withProject } from './project-param.ts';
import { PullRequestSlot } from './PullRequestBlock.tsx';
import { QuestionsSlot } from './QuestionsBlock.tsx';
import {
  type IssueActions,
  type IssueSources,
  useIssuePage,
  workingJob,
} from './use-issue-page.ts';
import { useNow } from './use-now.ts';
import { useIssueTabItem } from './tab-title.ts';
import { VersionBar } from './VersionBar.tsx';
import {
  NO_STEP,
  type VersionStep,
  dropsVersion,
  requestedVersion,
  steppedParams,
  versionView,
  withoutVersion,
} from './version-param.ts';
import './feature-page.css';

export interface FeaturePageProps extends IssueSources {
  loadFeature: LoadFeature;
  kind?: IssueKind;
  now?: Date | undefined;
}

interface PageContext {
  reloading: boolean;
  kind: IssueKind;
  period: Period;
  onPeriod: (period: Period) => void;
  step: VersionStep;
  now: Date;
  sources: IssueSources;
}

function NotFound({ kind }: { kind: IssueKind }): ReactElement {
  const project = useProject();
  return (
    <div className="fd-issue-page">
      <Link className="fd-back" to={withProject(issuePageBase(kind), project)}>
        ← {ISSUE_LISTS[kind].label}
      </Link>
      <StatusLine>Issue not found.</StatusLine>
    </div>
  );
}

function Header({
  feature,
  page,
  actions,
}: {
  feature: FeatureDetail;
  page: PageContext;
  actions: IssueActions;
}): ReactElement {
  const { kind, step } = page;
  const { bar } = versionView(feature, kind, step);
  return (
    <IssueHeader
      feature={feature}
      kind={kind}
      period={page.period}
      onPeriod={page.onPeriod}
      now={page.now}
      reloading={page.reloading}
      requested={step.requested}
      actions={actions}
      versionBar={
        bar === null ? null : (
          <VersionBar
            shown={bar.shown}
            count={bar.count}
            onChange={(next) => {
              step.onChange(next, bar.count);
            }}
          />
        )
      }
    />
  );
}

function Body({
  feature,
  page,
}: {
  feature: FeatureDetail;
  page: PageContext;
}): ReactElement {
  const { kind, reloading } = page;
  const colors = issueColors(feature);
  const { busy } = versionView(feature, kind, page.step);
  return (
    <SplitPage
      reloading={reloading}
      aside={
        <IssueAside
          feature={feature}
          colors={colors}
          period={page.period}
          bug={kind === 'bug' ? { now: page.now } : null}
          now={page.now}
        />
      }
    >
      <div className="fd-issue-content" aria-busy={busy || reloading}>
        <TimelinePanel
          feature={feature}
          kind={kind}
          steps={issueSteps(feature, colors)}
        />
      </div>
    </SplitPage>
  );
}

function FeatureContent({
  feature,
  page,
  actions,
}: {
  feature: FeatureDetail;
  page: PageContext;
  actions: IssueActions;
}): ReactElement {
  const { kind } = page;
  useIssueTabItem(feature.reference, feature.issue);
  return (
    <div className="fd-issue-page">
      <IssueBackLink
        kind={kind}
        period={page.period}
        project={feature.project}
        projectName={feature.projectName}
      />
      <Header feature={feature} page={page} actions={actions} />
      <QuestionsSlot
        feature={feature}
        questions={actions.questions}
        kind={kind}
        now={page.now}
      />
      <PullRequestSlot
        pullRequest={actions.pullRequest}
        job={workingJob(feature, actions)}
      />
      <Body feature={feature} page={page} />
    </div>
  );
}

function Loaded({
  response,
  page,
  actions,
  issue,
}: {
  response: FeatureResponse | undefined;
  page: PageContext;
  actions: IssueActions;
  issue: { project: string; reference: string };
}): ReactElement {
  const { pathname, search } = useLocation();
  const { kind } = page;
  if (response === undefined) {
    return (
      <IssueFirstLoad
        kind={kind}
        period={page.period}
        onPeriod={page.onPeriod}
        project={issue.project}
        reference={issue.reference}
      />
    );
  }
  if (dropsVersion(response, { step: page.step, kind, search })) {
    return <Navigate replace to={withoutVersion(pathname, search)} />;
  }
  if (response.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (response.status === 'invalid-version') {
    return <StatusLine>Loading…</StatusLine>;
  }
  if (response.status === 'not-found') return <NotFound kind={kind} />;
  const { feature } = response;
  if (feature.kind !== null && feature.kind !== kind) {
    return (
      <Navigate
        replace
        to={`${issuePageBase(feature.kind)}/${encodeURIComponent(feature.reference)}${search}`}
      />
    );
  }
  if (feature.kind === null && kind === 'bug') return <NotFound kind={kind} />;
  return <FeatureContent feature={feature} page={page} actions={actions} />;
}

function FeatureLoader({
  loadFeature,
  project,
  reference,
  page,
}: {
  loadFeature: LoadFeature;
  project: string;
  reference: string;
  page: Omit<PageContext, 'reloading'>;
}): ReactElement {
  const { response, reloading, actions } = useIssuePage({
    loadFeature,
    project,
    reference,
    period: page.period,
    requested: page.step.requested,
    ...page.sources,
  });
  const shown = { ...page, reloading };
  return (
    <Loaded
      response={response}
      page={shown}
      actions={actions}
      issue={{ project, reference }}
    />
  );
}

export function FeaturePage({
  loadFeature,
  kind = 'feature',
  now: fixedNow,
  ...sources
}: FeaturePageProps): ReactElement {
  const params = useParams();
  const { pathname, search } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow(fixedNow);
  const reference = parseReference(params['reference'] ?? '');
  const project = searchParams.get('project') ?? '';
  const value = searchParams.get('period');
  const period = isPeriod(value) ? value : DEFAULT_PERIOD;
  const { requested, invalid } = requestedVersion(kind, searchParams);
  if (invalid) {
    return <Navigate replace to={withoutVersion(pathname, search)} />;
  }
  const step: VersionStep =
    kind === 'bug'
      ? {
          requested,
          onChange: (next, count) => {
            setSearchParams(steppedParams(searchParams, next, count), {
              replace: true,
            });
          },
        }
      : NO_STEP;
  const onPeriod = (next: Period): void => {
    const found = new URLSearchParams({ project, period: next });
    if (requested !== undefined) found.set('version', String(requested));
    setSearchParams(found);
  };
  return reference === null || project === '' ? (
    <NotFound kind={kind} />
  ) : (
    <FeatureLoader
      loadFeature={loadFeature}
      project={project}
      reference={reference}
      page={{ kind, period, onPeriod, step, now, sources }}
    />
  );
}
