import type { ReactElement } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';
import {
  type FeatureDetail,
  type FeatureResponse,
  issueNumber,
} from '../features/types.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { DEFAULT_PERIOD, type Period, isPeriod } from '../overview/types.ts';
import type { BuildIssue } from './build-api.ts';
import { BuildControl, BuildMessage } from './BuildControl.tsx';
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
import { IssueAside, IssueTitle, TimelinePanel } from './IssueParts.tsx';
import { issueActivity } from './issue-activity.ts';
import { issueAction } from './issue-build.ts';
import { issueColors, issueSteps } from './issue-page.ts';
import { renderRouterLink } from './Layout.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useProject, withProject } from './project-param.ts';
import { useRefreshing } from './skills-api.ts';
import { type Builds, useBuilds, useReload } from './use-builds.ts';
import { useNow } from './use-now.ts';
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

export interface FeaturePageProps {
  loadFeature: LoadFeature;
  kind?: IssueKind;
  buildIssue?: BuildIssue | undefined;
  now?: Date | undefined;
}

interface PageContext {
  kind: IssueKind;
  period: Period;
  onPeriod: (period: Period) => void;
  step: VersionStep;
  now: Date;
  buildIssue: BuildIssue | undefined;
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

function BuildSlot({
  feature,
  builds,
}: {
  feature: FeatureDetail;
  builds: Builds;
}): ReactElement {
  const issue = { project: feature.project, number: feature.number };
  return (
    <>
      <BuildControl
        issue={issue}
        job={feature.job}
        action={issueAction(feature, feature.detail?.outcome.stage)}
        builds={builds}
        variant="page"
      />
      <BuildMessage issue={issue} builds={builds} variant="page" />
    </>
  );
}

function IssueHeader({
  feature,
  page,
  builds,
}: {
  feature: FeatureDetail;
  page: PageContext;
  builds: Builds;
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
            <BuildSlot feature={feature} builds={builds} />
          ) : null}
          <span>{issueActivity(feature, { kind, now: page.now })}</span>
        </span>
      }
      slot={<PeriodPills value={period} onChange={page.onPeriod} />}
      renderLink={renderRouterLink}
    />
  );
}

function FeatureContent({
  feature,
  page,
  builds,
}: {
  feature: FeatureDetail;
  page: PageContext;
  builds: Builds;
}): ReactElement {
  const { kind, period, step } = page;
  const colors = issueColors(feature);
  const { bar, busy } = versionView(feature, kind, step);
  return (
    <SplitPage
      aside={
        <IssueAside
          feature={feature}
          colors={colors}
          period={period}
          bug={kind === 'bug' ? { now: page.now } : null}
        />
      }
    >
      <div className="fd-issue-page">
        <IssueHeader feature={feature} page={page} builds={builds} />
        {bar === null ? null : (
          <VersionBar
            shown={bar.shown}
            count={bar.count}
            onChange={(next) => {
              step.onChange(next, bar.count);
            }}
          />
        )}
        <div className="fd-issue-content" aria-busy={busy}>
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
  builds,
}: {
  response: FeatureResponse | undefined;
  page: PageContext;
  builds: Builds;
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
        to={`${issuePageBase(feature.kind)}/${String(feature.number)}${search}`}
      />
    );
  }
  if (feature.kind === null && kind === 'bug') return <NotFound kind={kind} />;
  return <FeatureContent feature={feature} page={page} builds={builds} />;
}

function FeatureLoader({
  loadFeature,
  project,
  number,
  page,
}: {
  loadFeature: LoadFeature;
  project: string;
  number: number;
  page: PageContext;
}): ReactElement {
  const { period } = page;
  const { requested } = page.step;
  const [reloads, reload] = useReload();
  const response = useRefreshing(
    JSON.stringify({
      project,
      number,
      period,
      version: requested ?? null,
      reloads,
    }),
    () => loadFeature({ project, number }, { period, project }, requested),
    JSON.stringify({ project, number }),
  );
  const builds = useBuilds(
    page.buildIssue,
    response?.status === 'ok' ? response.feature : response,
    reload,
  );
  return <Loaded response={response} page={page} builds={builds} />;
}

export function FeaturePage({
  loadFeature,
  kind = 'feature',
  buildIssue,
  now: fixedNow,
}: FeaturePageProps): ReactElement {
  const params = useParams();
  const { pathname, search } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow(fixedNow);
  const number = issueNumber(params['number'] ?? '');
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
  return number === undefined || project === '' ? (
    <NotFound kind={kind} />
  ) : (
    <FeatureLoader
      loadFeature={loadFeature}
      project={project}
      number={number}
      page={{ kind, period, onPeriod, step, now, buildIssue }}
    />
  );
}
