import type { FeatureResponse } from '../features/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildKey } from './build-api.ts';
import type {
  ChangesOutcome,
  LivePullRequestView,
  MergeOutcome,
  PullRequestOutcome,
  PullRequestSources,
} from './pull-request-api.ts';
import { openRequestNumber } from './pull-request-view.ts';

export type PullRequestRead =
  | { state: 'loading' }
  | { state: 'ok'; pullRequest: LivePullRequestView | null }
  | { state: 'missing' }
  | { state: 'failed'; message: string };

export type MergeRefusal = Extract<MergeOutcome, { status: 'refused' }>;
export type ChangesRefusal = Extract<ChangesOutcome, { status: 'refused' }>;

export interface ChangesPosted {
  jobId: number;
  job: IssueJob | null;
}

export interface IssueState {
  issue: string;
  wanted: number | null;
  round: number;
  view: PullRequestRead;
  confirming: boolean;
  merging: boolean;
  merged: boolean;
  mergeRefusal: MergeRefusal | null;
  asking: boolean;
  text: string;
  sending: boolean;
  refusal: ChangesRefusal | null;
  posted: (ChangesPosted & { data: unknown }) | null;
}

export const LOADING: PullRequestRead = { state: 'loading' };

export function keyOf({ project, reference }: BuildKey): string {
  return `${reference} ${project}`;
}

export function fresh(issue: string, round: number): IssueState {
  return {
    issue,
    wanted: null,
    round,
    view: LOADING,
    confirming: false,
    merging: false,
    merged: false,
    mergeRefusal: null,
    asking: false,
    text: '',
    sending: false,
    refusal: null,
    posted: null,
  };
}

export function settled(
  state: IssueState,
  issue: string,
  collected: number | null | undefined,
): IssueState {
  const current = state.issue === issue ? state : fresh(issue, state.round + 1);
  if (
    collected === undefined ||
    collected === current.wanted ||
    current.merged
  ) {
    return current;
  }
  return collected === null
    ? { ...current, wanted: null }
    : {
        ...current,
        wanted: collected,
        round: current.round + 1,
        view: LOADING,
        mergeRefusal: null,
      };
}

export type Update = (
  issueId: string,
  change: (previous: IssueState) => IssueState,
) => void;

export function viewOf(outcome: PullRequestOutcome): PullRequestRead {
  if (outcome.status === 'ok') {
    return { state: 'ok', pullRequest: outcome.pullRequest };
  }
  return outcome.status === 'missing'
    ? { state: 'missing' }
    : { state: 'failed', message: outcome.message };
}

export function asked(
  previous: IssueState,
  outcome: ChangesOutcome,
  data: unknown,
): IssueState {
  if (outcome.status === 'posted') {
    return {
      ...previous,
      sending: false,
      asking: false,
      text: '',
      refusal: null,
      posted: { jobId: outcome.jobId, job: outcome.job, data },
      round: previous.round + 1,
    };
  }
  return {
    ...previous,
    sending: false,
    refusal: outcome,
    text: outcome.commentUrl === undefined ? previous.text : '',
  };
}

export function isShown(
  sources: PullRequestSources | undefined,
  state: IssueState,
): boolean {
  return (
    sources !== undefined &&
    state.view.state !== 'missing' &&
    (state.merged || state.posted !== null || state.wanted !== null)
  );
}

export function collectedRequest(
  response: FeatureResponse | undefined,
  { project, reference }: BuildKey,
  requested: number | undefined,
): number | null | undefined {
  if (response?.status !== 'ok' || requested !== undefined) return undefined;
  const { feature } = response;
  if (feature.project !== project || feature.reference !== reference) {
    return undefined;
  }
  return openRequestNumber(feature);
}
