import { useCallback } from 'react';
import type { FeatureResponse } from '../features/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildKey } from './build-api.ts';
import { useLatest, useOnce } from './hooks.ts';
import type {
  PullRequestOutcome,
  PullRequestSources,
} from './pull-request-api.ts';
import {
  type ChangesPosted,
  type ChangesRefusal,
  type IssueState,
  LOADING,
  type MergeRefusal,
  type PullRequestRead,
  type Update,
  asked,
  collectedRequest,
  fresh,
  isShown,
  settled,
  viewOf,
} from './pull-request-state.ts';

import {
  type BlockRead,
  headerJobOf,
  keyOf,
  useIssueState,
  useRead,
} from './use-issue-block.ts';

export type { ChangesRefusal } from './pull-request-state.ts';

export interface PullRequestBlockState {
  shown: boolean;
  view: PullRequestRead;
  confirming: boolean;
  merging: boolean;
  merged: boolean;
  mergeRefusal: MergeRefusal | null;
  asking: boolean;
  text: string;
  sending: boolean;
  refusal: ChangesRefusal | null;
  posted: ChangesPosted | null;
  headerJob: IssueJob | null | undefined;
}

export interface PullRequestActions {
  openMerge: () => void;
  cancelMerge: () => void;
  confirmMerge: () => void;
  openAsk: () => void;
  closeAsk: () => void;
  setText: (text: string) => void;
  send: () => void;
  reread: () => void;
  scrollOnce: () => boolean;
}

export type PullRequest = PullRequestBlockState & PullRequestActions;

export interface PullRequestInput {
  sources: PullRequestSources | undefined;
  issue: BuildKey;
  collected: number | null | undefined;
  data: unknown;
  olderVersion: boolean;
  reload: () => void;
}

function readOf(
  sources: PullRequestSources | undefined,
  { wanted, posted }: IssueState,
): BlockRead<PullRequestOutcome, PullRequestRead> {
  return {
    read: sources?.readPullRequest,
    wants: wanted !== null || posted !== null,
    viewOf,
  };
}

function useMerge(
  { sources, issue }: PullRequestInput,
  state: IssueState,
  update: Update,
): () => void {
  const merge = sources?.mergePullRequest;
  const { project, reference } = issue;
  const { issue: id, view, merging, sending } = state;
  const headSha =
    view.state === 'ok' && view.pullRequest !== null
      ? view.pullRequest.headSha
      : undefined;
  return useCallback(() => {
    if (merge === undefined || headSha === undefined || merging || sending) {
      return;
    }
    update(id, (previous) => ({
      ...previous,
      merging: true,
      mergeRefusal: null,
      refusal: null,
    }));
    void merge({ project, reference }, headSha).then((outcome) => {
      update(id, (previous) => ({
        ...previous,
        confirming: false,
        merging: false,
        merged: outcome.status === 'merged',
        mergeRefusal: outcome.status === 'merged' ? null : outcome,
      }));
    });
  }, [merge, headSha, merging, sending, update, id, project, reference]);
}

function useSend(
  { sources, issue, data, reload }: PullRequestInput,
  state: IssueState,
  update: Update,
): () => void {
  const latest = useLatest(data);
  const ask = sources?.askForChanges;
  const { project, reference } = issue;
  const { issue: id, text, sending, merging } = state;
  return useCallback(() => {
    if (ask === undefined || text.trim() === '' || sending || merging) return;
    update(id, (previous) => ({
      ...previous,
      sending: true,
      refusal: null,
      mergeRefusal: null,
      posted: null,
    }));
    void ask({ project, reference }, text).then((outcome) => {
      update(id, (previous) => asked(previous, outcome, latest.current));
      if (outcome.status === 'posted') reload();
    });
  }, [
    ask,
    text,
    sending,
    merging,
    update,
    id,
    project,
    reference,
    latest,
    reload,
  ]);
}

export function usePullRequest(input: PullRequestInput): PullRequest {
  const { sources, collected, data } = input;
  const id = keyOf(input.issue);
  const [state, update] = useIssueState(id, collected, fresh, settled);
  useRead(readOf(sources, state), input.issue, state, update);
  const confirmMerge = useMerge(input, state, update);
  const send = useSend(input, state, update);
  const scrollOnce = useOnce(id);
  const { posted } = state;
  const change = (patch: (previous: IssueState) => Partial<IssueState>) => {
    update(id, (previous) => ({ ...previous, ...patch(previous) }));
  };
  return {
    shown: !input.olderVersion && isShown(sources, state),
    view: state.view,
    confirming: state.confirming,
    merging: state.merging,
    merged: state.merged,
    mergeRefusal: state.mergeRefusal,
    asking: state.asking,
    text: state.text,
    sending: state.sending,
    refusal: state.refusal,
    posted: posted === null ? null : { jobId: posted.jobId, job: posted.job },
    headerJob: headerJobOf(posted, data),
    openMerge: () => {
      change(() => ({ confirming: true }));
    },
    cancelMerge: () => {
      change((previous) => ({ confirming: previous.merging }));
    },
    confirmMerge,
    openAsk: () => {
      change(() => ({ asking: true }));
    },
    closeAsk: () => {
      change((previous) => ({ asking: previous.sending }));
    },
    setText: (text) => {
      change(() => ({ text }));
    },
    send,
    reread: () => {
      change((previous) => ({
        round: previous.round + 1,
        view: LOADING,
        mergeRefusal: null,
      }));
    },
    scrollOnce,
  };
}

export function useIssuePullRequest(
  sources: PullRequestSources | undefined,
  {
    issue,
    response,
    requested,
    reload,
  }: {
    issue: BuildKey;
    response: FeatureResponse | undefined;
    requested: number | undefined;
    reload: () => void;
  },
): PullRequest {
  return usePullRequest({
    sources,
    issue,
    collected: collectedRequest(response, issue, requested),
    data: response,
    olderVersion: requested !== undefined,
    reload,
  });
}
