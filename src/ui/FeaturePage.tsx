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
import { PageHeader } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { SplitPage } from './components/SplitPage.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import {
  type LoadFeature,
  bugsPath,
  featuresPath,
  issuePageBase,
} from './features-api.ts';
import {
  BuildSlot,
  IssueAside,
  IssueTitle,
  TimelinePanel,
} from './IssueParts.tsx';
import { issueActivity } from './issue-activity.ts';
import { issueColors, issueSteps } from './issue-page.ts';
import { renderRouterLink } from './Layout.tsx';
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

const LISTS: Record<
  IssueKind,
  { label: string; back: string; path: typeof featuresPath }
> = {
  feature: { label: 'Features', back: 'features', path: featuresPath },
  bug: { label: 'Bugs', back: 'bugs', path: bugsPath },
};

function NotFound({ kind }: { kind: IssueKind }): ReactElement {
  const project = useProject();
  return (
    <div className="fd-issue-page">
      <Link className="fd-back" to={withProject(issuePageBase(kind), project)}>
        ← {LISTS[kind].label}
      </Link>
      <StatusLine>Issue not found.</StatusLine>
    </div>
  );
}

function IssueHeader({
  feature,
  page,
  actions,
}: {
  feature: FeatureDetail;
  page: PageContext;
  actions: IssueActions;
}): ReactElement {
  const { kind, period } = page;
  const stage = feature.detail?.outcome.stage;
  return (
    <PageHeader
      back={{
        label: `${feature.projectName} ${LISTS[kind].back}`,
        href: LISTS[kind].path({ period, project: feature.project }),
      }}
      title={<IssueTitle feature={feature} />}
      summary={
        <span className="fd-issue-meta">
          {stage === undefined ? null : <StageBadge stage={stage} />}
          {page.step.requested === undefined ? (
            <BuildSlot feature={feature} actions={actions} />
          ) : null}
          <span>{issueActivity(feature, { kind, now: page.now })}</span>
        </span>
      }
      slot={<PeriodPills value={period} onChange={page.onPeriod} />}
      reloading={page.reloading}
      renderLink={renderRouterLink}
    />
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
  const { kind, period, step, reloading } = page;
  useIssueTabItem(feature.reference, feature.issue);
  const colors = issueColors(feature);
  const { bar, busy } = versionView(feature, kind, step);
  return (
    <SplitPage
      reloading={reloading}
      aside={
        <IssueAside
          feature={feature}
          colors={colors}
          period={period}
          bug={kind === 'bug' ? { now: page.now } : null}
          now={page.now}
        />
      }
    >
      <div className="fd-issue-page">
        <IssueHeader feature={feature} page={page} actions={actions} />
        {bar === null ? null : (
          <VersionBar
            shown={bar.shown}
            count={bar.count}
            onChange={(next) => {
              step.onChange(next, bar.count);
            }}
          />
        )}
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
        <div className="fd-issue-content" aria-busy={busy || reloading}>
          <TimelinePanel
            feature={feature}
            kind={kind}
            steps={issueSteps(feature, colors)}
          />
        </div>
      </div>
    </SplitPage>
  );
}

function Loaded({
  response,
  page,
  actions,
}: {
  response: FeatureResponse | undefined;
  page: PageContext;
  actions: IssueActions;
}): ReactElement {
  const { pathname, search } = useLocation();
  const { kind } = page;
  if (response === undefined) return <StatusLine>Loading…</StatusLine>;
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
  return <Loaded response={response} page={shown} actions={actions} />;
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
