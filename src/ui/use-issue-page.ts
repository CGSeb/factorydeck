import type { FeatureResponse } from '../features/types.ts';
import type { Period } from '../overview/types.ts';
import type { BuildIssue } from './build-api.ts';
import type { LoadFeature } from './features-api.ts';
import type { QuestionsSources } from './questions-api.ts';
import { useRefreshing } from './skills-api.ts';
import { type Builds, useBuilds, useReload } from './use-builds.ts';
import { type Questions, useIssueQuestions } from './use-questions.ts';

export interface IssueActions {
  builds: Builds;
  questions: Questions;
}

export interface IssuePageInput {
  loadFeature: LoadFeature;
  project: string;
  number: number;
  period: Period;
  requested: number | undefined;
  buildIssue: BuildIssue | undefined;
  questions: QuestionsSources | undefined;
}

export function useIssuePage({
  loadFeature,
  project,
  number,
  period,
  requested,
  buildIssue,
  questions: sources,
}: IssuePageInput): {
  response: FeatureResponse | undefined;
  actions: IssueActions;
} {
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
    buildIssue,
    response?.status === 'ok' ? response.feature : response,
    reload,
  );
  const questions = useIssueQuestions(sources, {
    issue: { project, number },
    response,
    requested,
    reload,
  });
  return { response, actions: { builds, questions } };
}
