import type { FeatureDetail, FeatureResponse } from '../features/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import { shownJob } from './BuildControl.tsx';
import type { Period } from '../overview/types.ts';
import type { BuildIssue } from './build-api.ts';
import type { LoadFeature } from './features-api.ts';
import { issueRefresh } from './issue-jobs.ts';
import type { PullRequestSources } from './pull-request-api.ts';
import type { QuestionsSources } from './questions-api.ts';
import { useRefreshing } from './skills-api.ts';
import { type Builds, useBuilds, useReload } from './use-builds.ts';
import { type PullRequest, useIssuePullRequest } from './use-pull-request.ts';
import { type Questions, useIssueQuestions } from './use-questions.ts';

export interface IssueActions {
  builds: Builds;
  questions: Questions;
  pullRequest: PullRequest;
}

export interface IssuePageInput {
  loadFeature: LoadFeature;
  project: string;
  reference: string;
  period: Period;
  requested: number | undefined;
  buildIssue?: BuildIssue | undefined;
  questions?: QuestionsSources | undefined;
  pullRequests?: PullRequestSources | undefined;
}

export type IssueSources = Pick<
  IssuePageInput,
  'buildIssue' | 'questions' | 'pullRequests'
>;

export function headerJob(
  feature: FeatureDetail,
  { questions, pullRequest }: IssueActions,
): IssueJob | null {
  return questions.headerJob ?? pullRequest.headerJob ?? feature.job;
}

export function workingJob(
  feature: FeatureDetail,
  actions: IssueActions,
): IssueJob | null {
  return shownJob(
    actions.builds,
    { project: feature.project, reference: feature.reference },
    headerJob(feature, actions),
  );
}

export function useIssuePage({
  loadFeature,
  project,
  reference,
  period,
  requested,
  buildIssue,
  questions: sources,
  pullRequests,
}: IssuePageInput): {
  response: FeatureResponse | undefined;
  actions: IssueActions;
} {
  const [reloads, reload] = useReload();
  const response = useRefreshing(
    JSON.stringify({
      project,
      reference,
      period,
      version: requested ?? null,
      reloads,
    }),
    async () =>
      issueRefresh(
        await loadFeature(
          { project, reference },
          { period, project },
          requested,
        ),
      ),
    JSON.stringify({ project, reference }),
  );
  const builds = useBuilds(
    buildIssue,
    response?.status === 'ok' ? response.feature : response,
    reload,
  );
  const questions = useIssueQuestions(sources, {
    issue: { project, reference },
    response,
    requested,
    reload,
  });
  const pullRequest = useIssuePullRequest(pullRequests, {
    issue: { project, reference },
    response,
    requested,
    reload,
  });
  return { response, actions: { builds, questions, pullRequest } };
}
